-- Gatilhos de imutabilidade e a visão escopos_calculados. Escrito à mão: o drizzle-kit não gera gatilhos.
CREATE FUNCTION impedir_alteracao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A tabela % só aceita inclusão (% recusado)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER auditoria_imutavel BEFORE UPDATE OR DELETE ON auditoria FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER auditoria_sem_truncate BEFORE TRUNCATE ON auditoria FOR EACH STATEMENT EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER retratos_imutavel BEFORE UPDATE OR DELETE ON retratos FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER retratos_sem_truncate BEFORE TRUNCATE ON retratos FOR EACH STATEMENT EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER proposta_revisoes_imutavel BEFORE UPDATE OR DELETE ON proposta_revisoes FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER escopo_historico_imutavel BEFORE UPDATE OR DELETE ON escopo_historico FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER indicador_correcoes_imutavel BEFORE UPDATE OR DELETE ON indicador_correcoes FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER textos_aceite_imutavel BEFORE UPDATE OR DELETE ON textos_aceite FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
-- Sem exclusão física (decisão 10 do briefing).
CREATE TRIGGER ordens_servico_sem_exclusao BEFORE DELETE ON ordens_servico FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER escopos_sem_exclusao BEFORE DELETE ON escopos FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER atendimentos_sem_exclusao BEFORE DELETE ON atendimentos FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER documentos_sem_exclusao BEFORE DELETE ON documentos FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
CREATE TRIGGER notas_sem_exclusao BEFORE DELETE ON notas FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
--> statement-breakpoint
-- Versão de documento: nunca apagada; depois de liberada, nada muda.
CREATE FUNCTION proteger_revisao_documento() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.liberada_em IS NOT NULL THEN
    RAISE EXCEPTION 'Versão de documento não pode ser alterada nem apagada depois de liberada' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER documento_revisoes_protegida BEFORE UPDATE OR DELETE ON documento_revisoes FOR EACH ROW EXECUTE FUNCTION proteger_revisao_documento();
--> statement-breakpoint
-- Assinatura: só dá para marcar como substituída, uma vez.
CREATE FUNCTION proteger_assinatura() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.substituida_em IS NOT NULL OR to_jsonb(NEW) - 'substituida_em' IS DISTINCT FROM to_jsonb(OLD) - 'substituida_em' THEN
    RAISE EXCEPTION 'Assinatura não pode ser alterada nem apagada' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER assinaturas_protegida BEFORE UPDATE OR DELETE ON assinaturas FOR EACH ROW EXECUTE FUNCTION proteger_assinatura();
--> statement-breakpoint
CREATE FUNCTION conferir_os_do_atendimento() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT os_id FROM atendimentos WHERE id = NEW.atendimento_id) IS DISTINCT FROM (SELECT os_id FROM escopos WHERE id = NEW.escopo_id) THEN
    RAISE EXCEPTION 'O escopo não é da mesma OS do atendimento' USING ERRCODE = 'check_violation', CONSTRAINT = 'atendimento_escopos_mesma_os';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER atendimento_escopos_mesma_os BEFORE INSERT OR UPDATE OF atendimento_id, escopo_id ON atendimento_escopos FOR EACH ROW EXECUTE FUNCTION conferir_os_do_atendimento();
--> statement-breakpoint
CREATE FUNCTION hoje_sp() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('rrvm.hoje', true), '')::date, (now() AT TIME ZONE 'America/Sao_Paulo')::date)
$$;
--> statement-breakpoint
-- Espelho de calcularStatus, calcularStatusEscopo, calcularStatusSuporte, derivarDatas, escopoFuturo e faturamento (packages/shared).
-- Mudou a regra lá, mude aqui: apps/api/test/db.test.ts compara as duas.
CREATE VIEW escopos_calculados AS
WITH atend AS (
  SELECT ae.escopo_id, bool_and(a.estado = 'concluido') AS todos,
    min((a.inicio_real AT TIME ZONE 'America/Sao_Paulo')::date) AS inicio_real,
    max((a.termino_real AT TIME ZONE 'America/Sao_Paulo')::date) AS termino_real,
    min(a.data_inicio) FILTER (WHERE a.estado <> 'concluido') AS planejada_aberta, min(a.data_inicio) AS planejada,
    sum(coalesce(ae.executado_relatorio, 0) + coalesce(ae.executado_certificado, 0) + coalesce(ae.executado_laudo, 0))
      FILTER (WHERE num_nonnulls(ae.executado_relatorio, ae.executado_certificado, ae.executado_laudo) > 0) AS executado
  FROM atendimento_escopos ae JOIN atendimentos a ON a.id = ae.atendimento_id
  WHERE a.estado NOT IN ('cancelado', 'nao_realizado') GROUP BY ae.escopo_id
), docs AS (
  SELECT escopo_id, coalesce(sum(quantidade) FILTER (WHERE tipo <> 'art' AND estado IN ('liberado', 'enviado')), 0) AS liberado,
    coalesce(sum(quantidade) FILTER (WHERE tipo <> 'art' AND estado = 'enviado'), 0) AS enviado,
    max(enviado_cliente_em) FILTER (WHERE tipo <> 'art' AND estado = 'enviado') AS ultimo_envio,
    min(liberacao_tecnica_em) FILTER (WHERE estado NOT IN ('cancelado', 'em_elaboracao')) AS primeira_liberacao
  FROM documentos GROUP BY escopo_id
), fat AS (
  SELECT ne.escopo_id, coalesce(sum(ne.valor_centavos), 0) AS faturado, bool_or(ne.valor_centavos IS NULL) AS sem_valor
  FROM nota_escopos ne JOIN notas n ON n.id = ne.nota_id WHERE n.status = 'valida' GROUP BY ne.escopo_id
), base AS (
  SELECT e.id, e.cancelado_em IS NOT NULL AS cancelado, e.material, e.data_liberacao, e.valor_centavos, e.encerramento_faturamento_em IS NOT NULL AS encerrado, e.mes_referencia,
    CASE WHEN num_nonnulls(e.previsto_relatorio, e.previsto_certificado, e.previsto_laudo) > 0
      THEN coalesce(e.previsto_relatorio, 0) + coalesce(e.previsto_certificado, 0) + coalesce(e.previsto_laudo, 0) END AS previsto,
    CASE WHEN e.conclusao_administrativa IS NOT NULL THEN 0 WHEN a.todos THEN a.executado END AS executado,
    coalesce(e.conclusao_administrativa, a.inicio_real, CASE WHEN a.planejada_aberta >= hoje_sp() THEN a.planejada_aberta END) AS inicio,
    coalesce(e.conclusao_administrativa, CASE WHEN a.todos THEN a.termino_real END) AS termino,
    a.planejada, coalesce(e.conclusao_administrativa IS NULL AND a.inicio_real IS NULL AND a.planejada_aberta < hoje_sp(), false) AS atrasado,
    coalesce(d.liberado, 0) AS liberado, coalesce(d.enviado, 0) AS enviado, d.ultimo_envio,
    least(e.data_liberacao, d.primeira_liberacao) AS primeira_liberacao,
    coalesce(f.faturado, 0) AS faturado, coalesce(f.sem_valor, false) AS nota_sem_valor
  FROM escopos e LEFT JOIN atend a ON a.escopo_id = e.id LEFT JOIN docs d ON d.escopo_id = e.id LEFT JOIN fat f ON f.escopo_id = e.id
), calc AS (
  SELECT *, CASE WHEN previsto IS NULL OR executado IS NULL THEN NULL WHEN previsto = executado THEN 'finalizado' WHEN executado > previsto THEN 'pendencia_revisar_escopo' ELSE 'pendencia' END AS status_escopo
  FROM base
)
SELECT id AS escopo_id, previsto::int, executado::int, liberado::int, inicio, termino, planejada AS data_planejada, atrasado, (termino - inicio)::int AS dias_trabalhados,
  CASE WHEN previsto > 0 AND enviado >= previsto THEN ultimo_envio END AS envio_cliente, primeira_liberacao, status_escopo,
  CASE WHEN primeira_liberacao IS NULL OR previsto IS NULL THEN NULL WHEN previsto = liberado THEN 'finalizado' ELSE 'pendencia' END AS status_suporte,
  CASE
    WHEN cancelado THEN 'cancelado'
    WHEN material = 'aguardando_material' THEN 'aguardando_suprimentos'
    WHEN status_escopo = 'pendencia' THEN 'reagendar'
    WHEN data_liberacao IS NOT NULL THEN 'finalizado'
    WHEN status_escopo = 'finalizado' THEN 'relatorio'
    WHEN status_escopo = 'pendencia_revisar_escopo' THEN 'executado_revisar_escopo'
    WHEN material = 'devolvido' THEN 'devolvido'
    WHEN material = 'aguardando_cliente' THEN 'aguardando_cliente'
    WHEN inicio IS NULL THEN 'agendar'
    WHEN termino IS NULL THEN CASE WHEN inicio > hoje_sp() THEN 'agendado' ELSE 'em_atendimento' END
    ELSE 'executado'
  END AS status,
  faturado::bigint AS faturado_centavos,
  CASE
    WHEN valor_centavos IS NULL OR nota_sem_valor THEN 'valor_nao_informado'
    WHEN valor_centavos = 0 THEN 'sem_valor'
    WHEN faturado >= valor_centavos THEN 'faturado'
    WHEN encerrado THEN 'encerrado'
    WHEN faturado = 0 THEN 'a_faturar'
    ELSE 'parcial'
  END AS situacao_faturamento,
  coalesce(((mes_referencia || '-01')::date - 30) > hoje_sp(), false) AS futuro
FROM calc;
