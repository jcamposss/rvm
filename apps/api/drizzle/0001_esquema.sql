CREATE TABLE "anexos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"finalidade" text NOT NULL,
	"nome" text NOT NULL,
	"tipo" text NOT NULL,
	"tamanho" integer NOT NULL,
	"sha256" text NOT NULL,
	"caminho" text NOT NULL,
	"legenda" text,
	"tirada_em" timestamp (3) with time zone,
	"checklist_id" uuid,
	"atendimento_id" uuid,
	"documento_id" uuid,
	"nota_id" uuid,
	"enviado_por" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"removido_em" timestamp (3) with time zone,
	CONSTRAINT "anexos_caminho_unique" UNIQUE("caminho"),
	CONSTRAINT "anexos_finalidade" CHECK ("anexos"."finalidade" in ('foto', 'checklist', 'avaria', 'comprovante', 'documento', 'nota', 'via_assinada', 'outro', 'assinatura')),
	CONSTRAINT "anexos_dono" CHECK (num_nonnulls("anexos"."atendimento_id", "anexos"."documento_id", "anexos"."nota_id") = 1),
	CONSTRAINT "anexos_tamanho" CHECK ("anexos"."tamanho" > 0)
);
--> statement-breakpoint
CREATE TABLE "apontamento_horas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"inicio" timestamp (3) with time zone NOT NULL,
	"fim" timestamp (3) with time zone NOT NULL,
	"tarifa_centavos" bigint,
	CONSTRAINT "apontamento_horas_ordem" CHECK ("apontamento_horas"."fim" > "apontamento_horas"."inicio"),
	CONSTRAINT "apontamento_horas_tarifa" CHECK (coalesce("apontamento_horas"."tarifa_centavos", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "apontamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atendimento_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "apontamentos_unico" UNIQUE("atendimento_id","profissional_id")
);
--> statement-breakpoint
CREATE TABLE "arts" (
	"documento_id" uuid PRIMARY KEY NOT NULL,
	"numero" text NOT NULL,
	"uf" text NOT NULL,
	"tipo" text NOT NULL,
	"profissional" text NOT NULL,
	"registro_profissional" text,
	"data_registro" date,
	"data_inicio" date,
	"data_termino" date,
	"data_baixa" date,
	"situacao" text NOT NULL,
	CONSTRAINT "arts_uf" CHECK ("arts"."uf" in ('AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO')),
	CONSTRAINT "arts_tipo" CHECK ("arts"."tipo" in ('obra_servico', 'multipla', 'cargo_funcao')),
	CONSTRAINT "arts_situacao" CHECK ("arts"."situacao" in ('registrada', 'baixada', 'cancelada', 'nula'))
);
--> statement-breakpoint
CREATE TABLE "assinaturas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atendimento_id" uuid NOT NULL,
	"revisao" integer NOT NULL,
	"papel" text NOT NULL,
	"nome" text NOT NULL,
	"cargo" text,
	"documento" text,
	"anexo_id" uuid NOT NULL,
	"colhida_por" uuid NOT NULL,
	"em_aparelho" timestamp (3) with time zone NOT NULL,
	"em_servidor" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"offline" boolean NOT NULL,
	"texto_aceite_versao" integer NOT NULL,
	"conteudo_sha256" text NOT NULL,
	"ip" text,
	"navegador" text,
	"substituida_em" timestamp (3) with time zone,
	CONSTRAINT "assinaturas_papel" CHECK ("assinaturas"."papel" in ('tecnico', 'cliente'))
);
--> statement-breakpoint
CREATE TABLE "atendimento_checklist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atendimento_id" uuid NOT NULL,
	"escopo_id" uuid NOT NULL,
	"ordem" integer NOT NULL,
	"texto" text NOT NULL,
	"obrigatoria" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "atendimento_equipe" (
	"atendimento_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"papel" text NOT NULL,
	CONSTRAINT "atendimento_equipe_atendimento_id_profissional_id_pk" PRIMARY KEY("atendimento_id","profissional_id"),
	CONSTRAINT "atendimento_equipe_papel" CHECK ("atendimento_equipe"."papel" in ('responsavel', 'auxiliar'))
);
--> statement-breakpoint
CREATE TABLE "atendimento_escopos" (
	"atendimento_id" uuid NOT NULL,
	"escopo_id" uuid NOT NULL,
	"executado_relatorio" integer,
	"executado_certificado" integer,
	"executado_laudo" integer,
	"executado_art" integer,
	"parte_bp" integer,
	CONSTRAINT "atendimento_escopos_atendimento_id_escopo_id_pk" PRIMARY KEY("atendimento_id","escopo_id"),
	CONSTRAINT "atendimento_escopos_executado" CHECK (coalesce("atendimento_escopos"."executado_relatorio", 0) >= 0 and coalesce("atendimento_escopos"."executado_certificado", 0) >= 0 and coalesce("atendimento_escopos"."executado_laudo", 0) >= 0 and coalesce("atendimento_escopos"."executado_art", 0) >= 0),
	CONSTRAINT "atendimento_escopos_parte" CHECK ("atendimento_escopos"."parte_bp" between 0 and 10000)
);
--> statement-breakpoint
CREATE TABLE "atendimento_pausas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atendimento_id" uuid NOT NULL,
	"inicio" timestamp (3) with time zone NOT NULL,
	"fim" timestamp (3) with time zone,
	"motivo" text NOT NULL,
	CONSTRAINT "atendimento_pausas_ordem" CHECK ("atendimento_pausas"."fim" is null or "atendimento_pausas"."fim" >= "atendimento_pausas"."inicio")
);
--> statement-breakpoint
CREATE TABLE "atendimentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"os_id" uuid NOT NULL,
	"estado" text DEFAULT 'agendado' NOT NULL,
	"veiculo_id" uuid,
	"data_inicio" date NOT NULL,
	"data_fim" date NOT NULL,
	"hora_inicio" text,
	"hora_fim" text,
	"observacao" text,
	"motivo" text,
	"inicio_real" timestamp (3) with time zone,
	"termino_real" timestamp (3) with time zone,
	"revisao" integer DEFAULT 1 NOT NULL,
	"motivo_reabertura" text,
	"dispensa_tipo" text,
	"dispensa_observacao" text,
	"dispensa_em" timestamp (3) with time zone,
	"dispensa_por" uuid,
	"rateio_manual" boolean DEFAULT false NOT NULL,
	"rateio_versao" integer DEFAULT 1 NOT NULL,
	"importado" boolean DEFAULT false NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "atendimentos_estado" CHECK ("atendimentos"."estado" in ('agendado', 'encaminhado', 'em_andamento', 'pausado', 'concluido', 'nao_realizado', 'cancelado')),
	CONSTRAINT "atendimentos_dispensa_tipo" CHECK ("atendimentos"."dispensa_tipo" in ('ausente', 'recusou', 'remoto')),
	CONSTRAINT "atendimentos_datas" CHECK ("atendimentos"."data_fim" >= "atendimentos"."data_inicio" and ("atendimentos"."termino_real" is null or "atendimentos"."termino_real" >= "atendimentos"."inicio_real")),
	CONSTRAINT "atendimentos_horas" CHECK (coalesce("atendimentos"."hora_inicio", '00:00') ~ '^([01]\d|2[0-3]):[0-5]\d$' and coalesce("atendimentos"."hora_fim", '00:00') ~ '^([01]\d|2[0-3]):[0-5]\d$'),
	CONSTRAINT "atendimentos_estado_datas" CHECK (("atendimentos"."estado" not in ('em_andamento', 'pausado', 'concluido') or "atendimentos"."inicio_real" is not null) and ("atendimentos"."estado" <> 'concluido' or "atendimentos"."termino_real" is not null) and ("atendimentos"."estado" not in ('nao_realizado', 'cancelado') or "atendimentos"."motivo" is not null)),
	CONSTRAINT "atendimentos_dispensa" CHECK (num_nonnulls("atendimentos"."dispensa_tipo", "atendimentos"."dispensa_observacao", "atendimentos"."dispensa_em") in (0, 3))
);
--> statement-breakpoint
CREATE TABLE "auditoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"usuario_id" uuid,
	"usuario_nome" text,
	"acao" text NOT NULL,
	"entidade" text NOT NULL,
	"entidade_id" text,
	"resumo" text NOT NULL,
	"motivo" text,
	"antes" jsonb,
	"depois" jsonb,
	"ip" text,
	CONSTRAINT "auditoria_acao" CHECK ("auditoria"."acao" in ('criar', 'alterar', 'excluir', 'transicao', 'entrar', 'entrar_falhou', 'sair', 'exportar', 'acessar_sensivel')),
	CONSTRAINT "auditoria_entidade" CHECK ("auditoria"."entidade" in ('cliente', 'equipamento', 'servico', 'proposta', 'os', 'escopo', 'atendimento', 'documento', 'nota', 'despesa', 'custo', 'tarifa', 'indicador', 'meta_vendas', 'profissional', 'veiculo', 'usuario', 'configuracao', 'importacao', 'sessao'))
);
--> statement-breakpoint
CREATE TABLE "cliente_contatos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"cargo" text,
	"telefone" text,
	"email" text,
	"principal" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cliente_enderecos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"rotulo" text,
	"logradouro" text NOT NULL,
	"numero" text,
	"complemento" text,
	"bairro" text,
	"cidade" text NOT NULL,
	"uf" text NOT NULL,
	"cep" text,
	"principal" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cliente_enderecos_uf" CHECK ("cliente_enderecos"."uf" in ('AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'))
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"razao_social" text NOT NULL,
	"nome_fantasia" text,
	"cpf_cnpj" text,
	"observacao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"importado" boolean DEFAULT false NOT NULL,
	"razao_busca" text GENERATED ALWAYS AS (sem_acento(razao_social)) STORED NOT NULL,
	"busca" text GENERATED ALWAYS AS (sem_acento(razao_social || ' ' || coalesce(nome_fantasia, '') || ' ' || coalesce(cpf_cnpj, ''))) STORED NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "clientes_cpf_cnpj_unique" UNIQUE("cpf_cnpj"),
	CONSTRAINT "clientes_cpf_cnpj" CHECK ("clientes"."cpf_cnpj" ~ '^(\d{11}|[0-9A-Z]{12}\d{2})$')
);
--> statement-breakpoint
CREATE TABLE "configuracoes" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"proximo_numero_proposta" integer DEFAULT 1 NOT NULL,
	"proximo_numero_os" integer DEFAULT 1 NOT NULL,
	"razao_social" text NOT NULL,
	"cnpj" text,
	"endereco" text,
	"telefone" text,
	"email" text,
	"texto_aceite_versao" integer NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "configuracoes_unica" CHECK ("configuracoes"."id" = 1),
	CONSTRAINT "configuracoes_numeros" CHECK ("configuracoes"."proximo_numero_proposta" > 0 and "configuracoes"."proximo_numero_os" > 0)
);
--> statement-breakpoint
CREATE TABLE "deslocamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"data" date NOT NULL,
	"veiculo_id" uuid,
	"km_inicial_metros" bigint NOT NULL,
	"km_final_metros" bigint NOT NULL,
	"observacao" text,
	"tarifa_centavos" bigint,
	CONSTRAINT "deslocamentos_km" CHECK ("deslocamentos"."km_inicial_metros" >= 0 and "deslocamentos"."km_final_metros" >= "deslocamentos"."km_inicial_metros"),
	CONSTRAINT "deslocamentos_tarifa" CHECK (coalesce("deslocamentos"."tarifa_centavos", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "despesas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"data" date NOT NULL,
	"categoria" text NOT NULL,
	"valor_centavos" bigint NOT NULL,
	"descricao" text,
	"fornecedor" text,
	"fornecedor_cnpj" text,
	"documento_numero" text,
	"forma_pagamento" text NOT NULL,
	"comprovante_id" uuid,
	"justificativa_sem_comprovante" text,
	"situacao" text DEFAULT 'pendente' NOT NULL,
	"motivo_recusa" text,
	"decidida_por" uuid,
	"decidida_em" timestamp (3) with time zone,
	CONSTRAINT "despesas_categoria" CHECK ("despesas"."categoria" in ('hospedagem', 'alimentacao', 'pedagio', 'combustivel', 'transporte', 'outros')),
	CONSTRAINT "despesas_forma" CHECK ("despesas"."forma_pagamento" in ('colaborador', 'empresa')),
	CONSTRAINT "despesas_situacao" CHECK ("despesas"."situacao" in ('pendente', 'aprovada', 'recusada')),
	CONSTRAINT "despesas_valor" CHECK ("despesas"."valor_centavos" > 0),
	CONSTRAINT "despesas_comprovante" CHECK (num_nonnulls("despesas"."comprovante_id", "despesas"."justificativa_sem_comprovante") >= 1),
	CONSTRAINT "despesas_recusa" CHECK (("despesas"."situacao" = 'recusada') = ("despesas"."motivo_recusa" is not null))
);
--> statement-breakpoint
CREATE TABLE "documento_pendencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documento_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"destino" text NOT NULL,
	"aberta_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"autor_id" uuid NOT NULL,
	"resolvida_em" timestamp (3) with time zone,
	"resolvida_por" uuid,
	CONSTRAINT "documento_pendencias_destino" CHECK ("documento_pendencias"."destino" in ('planejamento', 'tecnico', 'cliente'))
);
--> statement-breakpoint
CREATE TABLE "documento_revisoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documento_id" uuid NOT NULL,
	"revisao" integer NOT NULL,
	"anexo_id" uuid NOT NULL,
	"motivo" text,
	"autor_id" uuid NOT NULL,
	"criada_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"liberada_em" timestamp (3) with time zone,
	CONSTRAINT "documento_revisoes_anexo_id_unique" UNIQUE("anexo_id"),
	CONSTRAINT "documento_revisoes_unica" UNIQUE("documento_id","revisao")
);
--> statement-breakpoint
CREATE TABLE "documentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escopo_id" uuid NOT NULL,
	"atendimento_id" uuid,
	"tipo" text NOT NULL,
	"numero" text,
	"titulo" text,
	"quantidade" integer NOT NULL,
	"estado" text DEFAULT 'em_elaboracao' NOT NULL,
	"sensivel" boolean DEFAULT false NOT NULL,
	"revisao_atual" integer DEFAULT 0 NOT NULL,
	"responsavel_revisao_id" uuid,
	"inicio_revisao" date,
	"termino_revisao" date,
	"liberacao_tecnica_em" date,
	"liberado_em" date,
	"enviado_cliente_em" date,
	"motivo_cancelamento" text,
	"importado" boolean DEFAULT false NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "documentos_tipo" CHECK ("documentos"."tipo" in ('relatorio', 'certificado', 'laudo', 'art')),
	CONSTRAINT "documentos_estado" CHECK ("documentos"."estado" in ('em_elaboracao', 'aguardando_revisao', 'em_revisao', 'pendente', 'liberado', 'enviado', 'cancelado')),
	CONSTRAINT "documentos_quantidade" CHECK ("documentos"."quantidade" > 0),
	CONSTRAINT "documentos_revisao_datas" CHECK ("documentos"."termino_revisao" is null or "documentos"."inicio_revisao" is null or "documentos"."termino_revisao" >= "documentos"."inicio_revisao"),
	CONSTRAINT "documentos_datas_estado" CHECK (("documentos"."estado" not in ('aguardando_revisao', 'em_revisao', 'pendente', 'liberado', 'enviado') or "documentos"."liberacao_tecnica_em" is not null) and ("documentos"."estado" not in ('liberado', 'enviado') or "documentos"."liberado_em" is not null) and ("documentos"."estado" <> 'enviado' or "documentos"."enviado_cliente_em" is not null) and ("documentos"."estado" <> 'cancelado' or "documentos"."motivo_cancelamento" is not null))
);
--> statement-breakpoint
CREATE TABLE "equipamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"serie" text,
	"marca" text,
	"modelo" text,
	"patrimonio" text,
	"acessorios" text,
	"nr13_tipo" text,
	"nr13_categoria" text,
	"nr13_pmta" text,
	"nr13_ano" integer,
	"nr13_fluido_classe" text,
	"nr13_proxima_externa" date,
	"nr13_proxima_interna" date,
	"busca" text GENERATED ALWAYS AS (sem_acento(nome || ' ' || coalesce(serie, '') || ' ' || coalesce(marca, '') || ' ' || coalesce(modelo, '') || ' ' || coalesce(patrimonio, ''))) STORED NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "equipamentos_nr13_tipo" CHECK ("equipamentos"."nr13_tipo" in ('caldeira', 'vaso', 'tubulacao', 'tanque')),
	CONSTRAINT "equipamentos_nr13" CHECK ("equipamentos"."nr13_tipo" is not null or num_nonnulls("equipamentos"."nr13_categoria", "equipamentos"."nr13_pmta", "equipamentos"."nr13_ano", "equipamentos"."nr13_fluido_classe", "equipamentos"."nr13_proxima_externa", "equipamentos"."nr13_proxima_interna") = 0)
);
--> statement-breakpoint
CREATE TABLE "escopo_historico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escopo_id" uuid NOT NULL,
	"em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"autor_id" uuid,
	"motivo" text,
	"alteracoes" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escopo_os_papel" (
	"escopo_id" uuid NOT NULL,
	"numero" text NOT NULL,
	CONSTRAINT "escopo_os_papel_escopo_id_numero_pk" PRIMARY KEY("escopo_id","numero")
);
--> statement-breakpoint
CREATE TABLE "escopos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"os_id" uuid NOT NULL,
	"proposta_item_id" uuid,
	"codigo" text NOT NULL,
	"ano" integer NOT NULL,
	"indice" integer DEFAULT 0 NOT NULL,
	"servico_id" uuid NOT NULL,
	"grupo" text NOT NULL,
	"natureza" text DEFAULT 'servico' NOT NULL,
	"exige_campo" boolean NOT NULL,
	"exige_art" boolean DEFAULT false NOT NULL,
	"descricao" text,
	"municipio_execucao" text,
	"mes_referencia" text,
	"data_envio_escopo" date,
	"dias_planejados" integer,
	"previsto_relatorio" integer,
	"previsto_certificado" integer,
	"previsto_laudo" integer,
	"previsto_art" integer,
	"atividades" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"materiais" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ferramentas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"epis" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"instrumentos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"profissionais" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"valor_centavos" bigint,
	"observacao" text,
	"observacao_planejamento" text,
	"motivo_avulso" text,
	"material" text DEFAULT 'nao_aplicavel' NOT NULL,
	"data_liberacao" date,
	"conclusao_administrativa" date,
	"envio_controladoria" date,
	"devolucao_suporte" date,
	"encerramento_faturamento_em" timestamp (3) with time zone,
	"encerramento_faturamento_motivo" text,
	"encerramento_faturamento_por" uuid,
	"cancelado_em" timestamp (3) with time zone,
	"cancelado_motivo" text,
	"cancelado_por" uuid,
	"importado" boolean DEFAULT false NOT NULL,
	"custos_versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "escopos_codigo_ano" UNIQUE("codigo","ano"),
	CONSTRAINT "escopos_grupo" CHECK ("escopos"."grupo" in ('eletrica', 'inspecao', 'instrumentacao', 'outros')),
	CONSTRAINT "escopos_natureza" CHECK ("escopos"."natureza" in ('servico', 'mercadoria')),
	CONSTRAINT "escopos_material" CHECK ("escopos"."material" in ('nao_aplicavel', 'aguardando_material', 'aguardando_cliente', 'entregue', 'devolvido')),
	CONSTRAINT "escopos_mes" CHECK ("escopos"."mes_referencia" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "escopos_quantidades" CHECK (coalesce("escopos"."previsto_relatorio", 0) >= 0 and coalesce("escopos"."previsto_certificado", 0) >= 0 and coalesce("escopos"."previsto_laudo", 0) >= 0 and coalesce("escopos"."previsto_art", 0) >= 0 and coalesce("escopos"."valor_centavos", 0) >= 0 and coalesce("escopos"."dias_planejados", 0) >= 0),
	CONSTRAINT "escopos_cancelamento" CHECK (("escopos"."cancelado_em" is null) = ("escopos"."cancelado_motivo" is null)),
	CONSTRAINT "escopos_encerramento" CHECK (("escopos"."encerramento_faturamento_em" is null) = ("escopos"."encerramento_faturamento_motivo" is null)),
	CONSTRAINT "escopos_administrativo" CHECK ("escopos"."conclusao_administrativa" is null or not "escopos"."exige_campo")
);
--> statement-breakpoint
CREATE TABLE "importacao_apelidos" (
	"tipo" text NOT NULL,
	"grafia" text NOT NULL,
	"destino_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "importacao_apelidos_tipo_grafia_pk" PRIMARY KEY("tipo","grafia"),
	CONSTRAINT "importacao_apelidos_tipo" CHECK ("importacao_apelidos"."tipo" in ('cliente', 'profissional', 'responsavel_suporte'))
);
--> statement-breakpoint
CREATE TABLE "importacao_linhas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"importacao_id" uuid NOT NULL,
	"mapa" text NOT NULL,
	"linha" integer NOT NULL,
	"codigo" text,
	"situacao" text NOT NULL,
	"problemas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dados" jsonb NOT NULL,
	CONSTRAINT "importacao_linhas_unica" UNIQUE("importacao_id","mapa","linha"),
	CONSTRAINT "importacao_linhas_mapa" CHECK ("importacao_linhas"."mapa" in ('comercial', 'planejamento', 'suporte', 'controladoria')),
	CONSTRAINT "importacao_linhas_situacao" CHECK ("importacao_linhas"."situacao" in ('criado', 'atualizado', 'ignorado', 'revisar'))
);
--> statement-breakpoint
CREATE TABLE "importacao_unificacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"importacao_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"grafias" jsonb NOT NULL,
	"nome_sugerido" text NOT NULL,
	"destino_id" uuid,
	"aceito" boolean,
	CONSTRAINT "importacao_unificacoes_tipo" CHECK ("importacao_unificacoes"."tipo" in ('cliente', 'profissional', 'responsavel_suporte'))
);
--> statement-breakpoint
CREATE TABLE "importacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ano" integer NOT NULL,
	"estado" text DEFAULT 'simulando' NOT NULL,
	"erro" text,
	"arquivos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"resumo" jsonb DEFAULT '{"criados":0,"atualizados":0,"ignorados":0,"revisar":0,"problemas":0}'::jsonb NOT NULL,
	"autor_id" uuid NOT NULL,
	"criada_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"confirmada_em" timestamp (3) with time zone,
	CONSTRAINT "importacoes_estado" CHECK ("importacoes"."estado" in ('simulando', 'simulada', 'gravando', 'confirmada', 'descartada', 'falhou'))
);
--> statement-breakpoint
CREATE TABLE "indicador_correcoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lancamento_id" uuid NOT NULL,
	"em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"autor_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"alteracoes" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "indicador_faixas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" text NOT NULL,
	"vigencia_inicio" text NOT NULL,
	"faixas" jsonb NOT NULL,
	"a_confirmar" boolean NOT NULL,
	"motivo" text,
	"autor_id" uuid,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "indicador_faixas_vigencia" UNIQUE("codigo","vigencia_inicio"),
	CONSTRAINT "indicador_faixas_codigo" CHECK ("indicador_faixas"."codigo" in ('prazo_documentos', 'prazo_eletrica', 'prazo_inspecao', 'prazo_instrumentacao', 'prazo_suporte', 'certificados_emitidos', 'relatorios_emitidos', 'clientes_finalizados', 'laudos_finalizados', 'vendas_meta', 'nao_conformidades', 'absenteismo', 'precisao_estoque', 'saving_compras', 'satisfacao_clientes', 'avaliacao_fornecedores', 'satisfacao_colaborador', 'hoteis_reprovados', 'programa_5s', 'treinamentos', 'acidentes')),
	CONSTRAINT "indicador_faixas_mes" CHECK ("indicador_faixas"."vigencia_inicio" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "indicador_lancamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" text NOT NULL,
	"periodo" text NOT NULL,
	"valor" numeric(9, 1) NOT NULL,
	"observacao" text,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "indicador_lancamentos_periodo" UNIQUE("codigo","periodo"),
	CONSTRAINT "indicador_lancamentos_codigo" CHECK ("indicador_lancamentos"."codigo" in ('prazo_documentos', 'prazo_eletrica', 'prazo_inspecao', 'prazo_instrumentacao', 'prazo_suporte', 'certificados_emitidos', 'relatorios_emitidos', 'clientes_finalizados', 'laudos_finalizados', 'vendas_meta', 'nao_conformidades', 'absenteismo', 'precisao_estoque', 'saving_compras', 'satisfacao_clientes', 'avaliacao_fornecedores', 'satisfacao_colaborador', 'hoteis_reprovados', 'programa_5s', 'treinamentos', 'acidentes')),
	CONSTRAINT "indicador_lancamentos_valor" CHECK (coalesce("indicador_lancamentos"."valor", 0) >= 0),
	CONSTRAINT "indicador_lancamentos_periodo_valido" CHECK ("indicador_lancamentos"."periodo" ~ '^\d{4}(-(0[1-9]|1[0-2])|-T[1-4]|-S[12])?$')
);
--> statement-breakpoint
CREATE TABLE "lancamentos_custo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escopo_id" uuid NOT NULL,
	"fase" text NOT NULL,
	"tipo" text NOT NULL,
	"descricao" text NOT NULL,
	"quantidade" bigint NOT NULL,
	"tarifa_centavos" bigint,
	"data" date,
	"atendimento_id" uuid,
	"ordem" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lancamentos_custo_fase" CHECK ("lancamentos_custo"."fase" in ('previsto', 'realizado')),
	CONSTRAINT "lancamentos_custo_tipo" CHECK ("lancamentos_custo"."tipo" in ('hora', 'km', 'material', 'despesa')),
	CONSTRAINT "lancamentos_custo_quantidade" CHECK ("lancamentos_custo"."quantidade" > 0),
	CONSTRAINT "lancamentos_custo_realizado" CHECK ("lancamentos_custo"."fase" = 'previsto' or "lancamentos_custo"."tipo" = 'material'),
	CONSTRAINT "lancamentos_custo_tarifa" CHECK (coalesce("lancamentos_custo"."tarifa_centavos", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "metas_vendas" (
	"mes" text PRIMARY KEY NOT NULL,
	"valor_centavos" bigint NOT NULL,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "metas_vendas_mes" CHECK ("metas_vendas"."mes" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "metas_vendas_valor" CHECK ("metas_vendas"."valor_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "nota_escopos" (
	"nota_id" uuid NOT NULL,
	"escopo_id" uuid NOT NULL,
	"valor_centavos" bigint,
	CONSTRAINT "nota_escopos_nota_id_escopo_id_pk" PRIMARY KEY("nota_id","escopo_id"),
	CONSTRAINT "nota_escopos_valor" CHECK (coalesce("nota_escopos"."valor_centavos", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "nota_retencoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nota_id" uuid NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"tributo" text NOT NULL,
	"descricao" text,
	"base_centavos" bigint,
	"aliquota_bp" integer,
	"valor_centavos" bigint NOT NULL,
	CONSTRAINT "nota_retencoes_tributo" CHECK ("nota_retencoes"."tributo" in ('iss', 'inss', 'irrf', 'pis', 'cofins', 'csll', 'outro')),
	CONSTRAINT "nota_retencoes_valores" CHECK (coalesce("nota_retencoes"."base_centavos", 0) >= 0 and coalesce("nota_retencoes"."aliquota_bp", 0) >= 0 and coalesce("nota_retencoes"."valor_centavos", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "notas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"emitente_cnpj" text,
	"tipo" text NOT NULL,
	"serie" text DEFAULT '' NOT NULL,
	"numero" text NOT NULL,
	"data_emissao" date NOT NULL,
	"cliente_id" uuid NOT NULL,
	"municipio_emissor" text,
	"chave_acesso" text,
	"valor_bruto_centavos" bigint,
	"valor_ibs_centavos" bigint,
	"valor_cbs_centavos" bigint,
	"observacao" text,
	"status" text DEFAULT 'valida' NOT NULL,
	"cancelada_em" date,
	"cancelada_motivo" text,
	"cancelada_por" uuid,
	"nota_substituta_id" uuid,
	"importada" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "notas_numero_unico" UNIQUE NULLS NOT DISTINCT("emitente_cnpj","tipo","serie","numero"),
	CONSTRAINT "notas_tipo" CHECK ("notas"."tipo" in ('servico', 'produto')),
	CONSTRAINT "notas_status" CHECK ("notas"."status" in ('valida', 'cancelada')),
	CONSTRAINT "notas_importada" CHECK ("notas"."importada" or ("notas"."emitente_cnpj" is not null and "notas"."valor_bruto_centavos" is not null)),
	CONSTRAINT "notas_valor" CHECK (coalesce("notas"."valor_bruto_centavos", 1) > 0),
	CONSTRAINT "notas_cancelamento" CHECK (("notas"."status" = 'cancelada') = ("notas"."cancelada_em" is not null) and ("notas"."cancelada_em" is null) = ("notas"."cancelada_motivo" is null))
);
--> statement-breakpoint
CREATE TABLE "notificacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"titulo" text NOT NULL,
	"texto" text,
	"link" text,
	"lida_em" timestamp (3) with time zone,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notificacoes_tipo" CHECK ("notificacoes"."tipo" in ('atendimento_encaminhado', 'atendimento_alterado', 'atendimento_nao_realizado', 'atendimento_concluido', 'ocorrencia', 'documentos_para_revisao', 'documento_pendente', 'escopo_para_faturar', 'escopo_devolvido', 'proposta_aprovada'))
);
--> statement-breakpoint
CREATE TABLE "ocorrencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atendimento_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"texto" text NOT NULL,
	"em" timestamp (3) with time zone NOT NULL,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ocorrencias_tipo" CHECK ("ocorrencias"."tipo" in ('atraso', 'acesso', 'seguranca', 'equipamento', 'material', 'cliente', 'outros'))
);
--> statement-breakpoint
CREATE TABLE "ordens_servico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" integer NOT NULL,
	"codigo_base" text NOT NULL,
	"cliente_id" uuid NOT NULL,
	"proposta_id" uuid,
	"contato_id" uuid,
	"endereco_id" uuid,
	"tipo" text NOT NULL,
	"observacao" text,
	"importada" boolean DEFAULT false NOT NULL,
	"ano_mapa" integer,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "ordens_servico_numero_unique" UNIQUE("numero"),
	CONSTRAINT "ordens_servico_proposta_id_unique" UNIQUE("proposta_id"),
	CONSTRAINT "ordens_servico_tipo" CHECK ("ordens_servico"."tipo" in ('SPOT', 'CONTRATO')),
	CONSTRAINT "ordens_servico_importada" CHECK ("ordens_servico"."importada" = ("ordens_servico"."ano_mapa" is not null))
);
--> statement-breakpoint
CREATE TABLE "profissionais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"nome_busca" text GENERATED ALWAYS AS (sem_acento(nome)) STORED NOT NULL,
	"funcao" text,
	"registro" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"importado" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "profissionais_nome_busca_unique" UNIQUE("nome_busca")
);
--> statement-breakpoint
CREATE TABLE "proposta_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proposta_id" uuid NOT NULL,
	"ordem" integer NOT NULL,
	"servico_id" uuid NOT NULL,
	"descricao" text,
	"quantidade_milesimos" bigint NOT NULL,
	"unitario_centavos" bigint NOT NULL,
	"desconto_tipo" text,
	"desconto_valor" bigint,
	"natureza" text DEFAULT 'servico' NOT NULL,
	"municipio_execucao" text,
	"previsto" jsonb,
	"dias_planejados" integer,
	"subtotal_centavos" bigint NOT NULL,
	"desconto_item_centavos" bigint NOT NULL,
	"desconto_rateado_centavos" bigint NOT NULL,
	"liquido_centavos" bigint NOT NULL,
	CONSTRAINT "proposta_itens_natureza" CHECK ("proposta_itens"."natureza" in ('servico', 'mercadoria')),
	CONSTRAINT "proposta_itens_desconto" CHECK (num_nonnulls("proposta_itens"."desconto_tipo", "proposta_itens"."desconto_valor") in (0, 2) and coalesce("proposta_itens"."desconto_valor", 0) >= 0 and ("proposta_itens"."desconto_tipo" is null or "proposta_itens"."desconto_tipo" = 'valor' or ("proposta_itens"."desconto_tipo" = 'percentual' and "proposta_itens"."desconto_valor" <= 10000))),
	CONSTRAINT "proposta_itens_valores" CHECK ("proposta_itens"."quantidade_milesimos" > 0 and "proposta_itens"."unitario_centavos" >= 0 and "proposta_itens"."desconto_item_centavos" >= 0 and "proposta_itens"."desconto_rateado_centavos" >= 0 and "proposta_itens"."liquido_centavos" >= 0 and "proposta_itens"."liquido_centavos" = "proposta_itens"."subtotal_centavos" - "proposta_itens"."desconto_item_centavos" - "proposta_itens"."desconto_rateado_centavos")
);
--> statement-breakpoint
CREATE TABLE "proposta_revisoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proposta_id" uuid NOT NULL,
	"revisao" integer NOT NULL,
	"estado" text NOT NULL,
	"total_centavos" bigint NOT NULL,
	"conteudo" jsonb NOT NULL,
	"autor_id" uuid,
	"criada_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposta_revisoes_unica" UNIQUE("proposta_id","revisao"),
	CONSTRAINT "proposta_revisoes_estado" CHECK ("proposta_revisoes"."estado" in ('rascunho', 'enviada', 'aprovada', 'recusada', 'cancelada'))
);
--> statement-breakpoint
CREATE TABLE "propostas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" integer NOT NULL,
	"revisao" integer DEFAULT 1 NOT NULL,
	"cliente_id" uuid NOT NULL,
	"contato_id" uuid,
	"endereco_id" uuid,
	"tipo" text NOT NULL,
	"estado" text DEFAULT 'rascunho' NOT NULL,
	"validade" date,
	"contrato_mes_inicial" text,
	"contrato_meses" integer,
	"desconto_tipo" text,
	"desconto_valor" bigint,
	"subtotal_centavos" bigint DEFAULT 0 NOT NULL,
	"desconto_centavos" bigint DEFAULT 0 NOT NULL,
	"total_mensal_centavos" bigint DEFAULT 0 NOT NULL,
	"total_centavos" bigint DEFAULT 0 NOT NULL,
	"observacao" text,
	"condicoes" text,
	"motivo" text,
	"enviada_em" date,
	"decidida_em" timestamp (3) with time zone,
	"cancelada_em" timestamp (3) with time zone,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "propostas_numero_unique" UNIQUE("numero"),
	CONSTRAINT "propostas_tipo" CHECK ("propostas"."tipo" in ('SPOT', 'CONTRATO')),
	CONSTRAINT "propostas_estado" CHECK ("propostas"."estado" in ('rascunho', 'enviada', 'aprovada', 'recusada', 'cancelada')),
	CONSTRAINT "propostas_desconto" CHECK (num_nonnulls("propostas"."desconto_tipo", "propostas"."desconto_valor") in (0, 2) and coalesce("propostas"."desconto_valor", 0) >= 0 and ("propostas"."desconto_tipo" is null or "propostas"."desconto_tipo" = 'valor' or ("propostas"."desconto_tipo" = 'percentual' and "propostas"."desconto_valor" <= 10000))),
	CONSTRAINT "propostas_contrato" CHECK (("propostas"."tipo" = 'CONTRATO' and num_nonnulls("propostas"."contrato_mes_inicial", "propostas"."contrato_meses") = 2 and "propostas"."contrato_meses" between 1 and 60) or ("propostas"."tipo" = 'SPOT' and num_nonnulls("propostas"."contrato_mes_inicial", "propostas"."contrato_meses") = 0)),
	CONSTRAINT "propostas_mes" CHECK ("propostas"."contrato_mes_inicial" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "propostas_totais" CHECK ("propostas"."desconto_centavos" >= 0 and "propostas"."total_mensal_centavos" = "propostas"."subtotal_centavos" - "propostas"."desconto_centavos" and "propostas"."total_mensal_centavos" >= 0 and "propostas"."total_centavos" = "propostas"."total_mensal_centavos" * coalesce("propostas"."contrato_meses", 1)),
	CONSTRAINT "propostas_datas_estado" CHECK (("propostas"."estado" not in ('enviada', 'aprovada', 'recusada') or "propostas"."enviada_em" is not null) and ("propostas"."estado" not in ('aprovada', 'recusada') or "propostas"."decidida_em" is not null) and ("propostas"."estado" <> 'cancelada' or "propostas"."cancelada_em" is not null) and ("propostas"."estado" not in ('recusada', 'cancelada') or "propostas"."motivo" is not null))
);
--> statement-breakpoint
CREATE TABLE "registros_campo" (
	"atendimento_id" uuid PRIMARY KEY NOT NULL,
	"registro" jsonb NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid
);
--> statement-breakpoint
CREATE TABLE "requisicoes_idempotentes" (
	"usuario_id" uuid NOT NULL,
	"client_request_id" uuid NOT NULL,
	"rota" text NOT NULL,
	"resposta" jsonb NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requisicoes_idempotentes_usuario_id_client_request_id_pk" PRIMARY KEY("usuario_id","client_request_id")
);
--> statement-breakpoint
CREATE TABLE "retratos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atendimento_id" uuid NOT NULL,
	"revisao" integer NOT NULL,
	"conteudo" text NOT NULL,
	"sha256" text NOT NULL,
	"motivo_reabertura" text,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retratos_unico" UNIQUE("atendimento_id","revisao"),
	CONSTRAINT "retratos_sha256" CHECK ("retratos"."sha256" = encode(sha256(convert_to("retratos"."conteudo", 'UTF8')), 'hex'))
);
--> statement-breakpoint
CREATE TABLE "servicos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"nome_busca" text GENERATED ALWAYS AS (sem_acento(nome)) STORED NOT NULL,
	"nome_mapa" text,
	"grupo" text NOT NULL,
	"natureza" text DEFAULT 'servico' NOT NULL,
	"exige_campo" boolean NOT NULL,
	"exige_art" boolean DEFAULT false NOT NULL,
	"preco_padrao_centavos" bigint,
	"modelo" jsonb NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "servicos_nome_busca_unique" UNIQUE("nome_busca"),
	CONSTRAINT "servicos_nome_mapa_unique" UNIQUE("nome_mapa"),
	CONSTRAINT "servicos_grupo" CHECK ("servicos"."grupo" in ('eletrica', 'inspecao', 'instrumentacao', 'outros')),
	CONSTRAINT "servicos_natureza" CHECK ("servicos"."natureza" in ('servico', 'mercadoria')),
	CONSTRAINT "servicos_preco" CHECK (coalesce("servicos"."preco_padrao_centavos", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "sessoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"usuario_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"ultimo_uso_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"expira_em" timestamp (3) with time zone NOT NULL,
	"ip" text,
	"navegador" text,
	CONSTRAINT "sessoes_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "tarifas_custo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" text NOT NULL,
	"profissional_id" uuid,
	"valor_centavos" bigint NOT NULL,
	"vigencia_inicio" date NOT NULL,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tarifas_custo_vigencia" UNIQUE NULLS NOT DISTINCT("tipo","profissional_id","vigencia_inicio"),
	CONSTRAINT "tarifas_custo_tipo" CHECK ("tarifas_custo"."tipo" in ('hora', 'km')),
	CONSTRAINT "tarifas_custo_valor" CHECK ("tarifas_custo"."valor_centavos" > 0),
	CONSTRAINT "tarifas_custo_km" CHECK ("tarifas_custo"."tipo" = 'hora' or "tarifas_custo"."profissional_id" is null)
);
--> statement-breakpoint
CREATE TABLE "tentativas_login" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"ip" text,
	"sucesso" boolean NOT NULL,
	"em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "textos_aceite" (
	"versao" integer PRIMARY KEY NOT NULL,
	"texto" text NOT NULL,
	"autor_id" uuid,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuario_perfis" (
	"usuario_id" uuid NOT NULL,
	"perfil" text NOT NULL,
	CONSTRAINT "usuario_perfis_usuario_id_perfil_pk" PRIMARY KEY("usuario_id","perfil"),
	CONSTRAINT "usuario_perfis_perfil" CHECK ("usuario_perfis"."perfil" in ('admin', 'comercial', 'planejamento', 'tecnico', 'suporte', 'controladoria', 'qualidade', 'diretoria'))
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"senha_hash" text NOT NULL,
	"trocar_senha" boolean DEFAULT true NOT NULL,
	"profissional_id" uuid,
	"ativo" boolean DEFAULT true NOT NULL,
	"ultimo_acesso" timestamp (3) with time zone,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email"),
	CONSTRAINT "usuarios_profissional_id_unique" UNIQUE("profissional_id"),
	CONSTRAINT "usuarios_email_minusculo" CHECK ("usuarios"."email" = lower("usuarios"."email"))
);
--> statement-breakpoint
CREATE TABLE "veiculos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"descricao" text NOT NULL,
	"placa" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "veiculos_placa_unique" UNIQUE("placa")
);
--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_checklist_id_atendimento_checklist_id_fk" FOREIGN KEY ("checklist_id") REFERENCES "public"."atendimento_checklist"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_nota_id_notas_id_fk" FOREIGN KEY ("nota_id") REFERENCES "public"."notas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_enviado_por_usuarios_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamento_horas" ADD CONSTRAINT "apontamento_horas_apontamento_id_apontamentos_id_fk" FOREIGN KEY ("apontamento_id") REFERENCES "public"."apontamentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamentos" ADD CONSTRAINT "apontamentos_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamentos" ADD CONSTRAINT "apontamentos_profissional_id_profissionais_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."profissionais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arts" ADD CONSTRAINT "arts_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_anexo_id_anexos_id_fk" FOREIGN KEY ("anexo_id") REFERENCES "public"."anexos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_colhida_por_usuarios_id_fk" FOREIGN KEY ("colhida_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_texto_aceite_versao_textos_aceite_versao_fk" FOREIGN KEY ("texto_aceite_versao") REFERENCES "public"."textos_aceite"("versao") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimento_checklist" ADD CONSTRAINT "atendimento_checklist_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimento_checklist" ADD CONSTRAINT "atendimento_checklist_escopo_id_escopos_id_fk" FOREIGN KEY ("escopo_id") REFERENCES "public"."escopos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimento_equipe" ADD CONSTRAINT "atendimento_equipe_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimento_equipe" ADD CONSTRAINT "atendimento_equipe_profissional_id_profissionais_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."profissionais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimento_escopos" ADD CONSTRAINT "atendimento_escopos_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimento_escopos" ADD CONSTRAINT "atendimento_escopos_escopo_id_escopos_id_fk" FOREIGN KEY ("escopo_id") REFERENCES "public"."escopos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimento_pausas" ADD CONSTRAINT "atendimento_pausas_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimentos" ADD CONSTRAINT "atendimentos_os_id_ordens_servico_id_fk" FOREIGN KEY ("os_id") REFERENCES "public"."ordens_servico"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimentos" ADD CONSTRAINT "atendimentos_veiculo_id_veiculos_id_fk" FOREIGN KEY ("veiculo_id") REFERENCES "public"."veiculos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimentos" ADD CONSTRAINT "atendimentos_dispensa_por_usuarios_id_fk" FOREIGN KEY ("dispensa_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimentos" ADD CONSTRAINT "atendimentos_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente_contatos" ADD CONSTRAINT "cliente_contatos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente_enderecos" ADD CONSTRAINT "cliente_enderecos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD CONSTRAINT "configuracoes_texto_aceite_versao_textos_aceite_versao_fk" FOREIGN KEY ("texto_aceite_versao") REFERENCES "public"."textos_aceite"("versao") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deslocamentos" ADD CONSTRAINT "deslocamentos_apontamento_id_apontamentos_id_fk" FOREIGN KEY ("apontamento_id") REFERENCES "public"."apontamentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deslocamentos" ADD CONSTRAINT "deslocamentos_veiculo_id_veiculos_id_fk" FOREIGN KEY ("veiculo_id") REFERENCES "public"."veiculos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_apontamento_id_apontamentos_id_fk" FOREIGN KEY ("apontamento_id") REFERENCES "public"."apontamentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_comprovante_id_anexos_id_fk" FOREIGN KEY ("comprovante_id") REFERENCES "public"."anexos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_decidida_por_usuarios_id_fk" FOREIGN KEY ("decidida_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_pendencias" ADD CONSTRAINT "documento_pendencias_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_pendencias" ADD CONSTRAINT "documento_pendencias_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_pendencias" ADD CONSTRAINT "documento_pendencias_resolvida_por_usuarios_id_fk" FOREIGN KEY ("resolvida_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_revisoes" ADD CONSTRAINT "documento_revisoes_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_revisoes" ADD CONSTRAINT "documento_revisoes_anexo_id_anexos_id_fk" FOREIGN KEY ("anexo_id") REFERENCES "public"."anexos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_revisoes" ADD CONSTRAINT "documento_revisoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_escopo_id_escopos_id_fk" FOREIGN KEY ("escopo_id") REFERENCES "public"."escopos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_responsavel_revisao_id_usuarios_id_fk" FOREIGN KEY ("responsavel_revisao_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopo_historico" ADD CONSTRAINT "escopo_historico_escopo_id_escopos_id_fk" FOREIGN KEY ("escopo_id") REFERENCES "public"."escopos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopo_historico" ADD CONSTRAINT "escopo_historico_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopo_os_papel" ADD CONSTRAINT "escopo_os_papel_escopo_id_escopos_id_fk" FOREIGN KEY ("escopo_id") REFERENCES "public"."escopos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopos" ADD CONSTRAINT "escopos_os_id_ordens_servico_id_fk" FOREIGN KEY ("os_id") REFERENCES "public"."ordens_servico"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopos" ADD CONSTRAINT "escopos_proposta_item_id_proposta_itens_id_fk" FOREIGN KEY ("proposta_item_id") REFERENCES "public"."proposta_itens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopos" ADD CONSTRAINT "escopos_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopos" ADD CONSTRAINT "escopos_encerramento_faturamento_por_usuarios_id_fk" FOREIGN KEY ("encerramento_faturamento_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escopos" ADD CONSTRAINT "escopos_cancelado_por_usuarios_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "importacao_linhas" ADD CONSTRAINT "importacao_linhas_importacao_id_importacoes_id_fk" FOREIGN KEY ("importacao_id") REFERENCES "public"."importacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "importacao_unificacoes" ADD CONSTRAINT "importacao_unificacoes_importacao_id_importacoes_id_fk" FOREIGN KEY ("importacao_id") REFERENCES "public"."importacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "importacoes" ADD CONSTRAINT "importacoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indicador_correcoes" ADD CONSTRAINT "indicador_correcoes_lancamento_id_indicador_lancamentos_id_fk" FOREIGN KEY ("lancamento_id") REFERENCES "public"."indicador_lancamentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indicador_correcoes" ADD CONSTRAINT "indicador_correcoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indicador_faixas" ADD CONSTRAINT "indicador_faixas_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indicador_lancamentos" ADD CONSTRAINT "indicador_lancamentos_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos_custo" ADD CONSTRAINT "lancamentos_custo_escopo_id_escopos_id_fk" FOREIGN KEY ("escopo_id") REFERENCES "public"."escopos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos_custo" ADD CONSTRAINT "lancamentos_custo_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "metas_vendas" ADD CONSTRAINT "metas_vendas_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nota_escopos" ADD CONSTRAINT "nota_escopos_nota_id_notas_id_fk" FOREIGN KEY ("nota_id") REFERENCES "public"."notas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nota_escopos" ADD CONSTRAINT "nota_escopos_escopo_id_escopos_id_fk" FOREIGN KEY ("escopo_id") REFERENCES "public"."escopos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nota_retencoes" ADD CONSTRAINT "nota_retencoes_nota_id_notas_id_fk" FOREIGN KEY ("nota_id") REFERENCES "public"."notas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_cancelada_por_usuarios_id_fk" FOREIGN KEY ("cancelada_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_nota_substituta_id_notas_id_fk" FOREIGN KEY ("nota_substituta_id") REFERENCES "public"."notas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_proposta_id_propostas_id_fk" FOREIGN KEY ("proposta_id") REFERENCES "public"."propostas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_contato_id_cliente_contatos_id_fk" FOREIGN KEY ("contato_id") REFERENCES "public"."cliente_contatos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_endereco_id_cliente_enderecos_id_fk" FOREIGN KEY ("endereco_id") REFERENCES "public"."cliente_enderecos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposta_itens" ADD CONSTRAINT "proposta_itens_proposta_id_propostas_id_fk" FOREIGN KEY ("proposta_id") REFERENCES "public"."propostas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposta_itens" ADD CONSTRAINT "proposta_itens_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposta_revisoes" ADD CONSTRAINT "proposta_revisoes_proposta_id_propostas_id_fk" FOREIGN KEY ("proposta_id") REFERENCES "public"."propostas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposta_revisoes" ADD CONSTRAINT "proposta_revisoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_contato_id_cliente_contatos_id_fk" FOREIGN KEY ("contato_id") REFERENCES "public"."cliente_contatos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_endereco_id_cliente_enderecos_id_fk" FOREIGN KEY ("endereco_id") REFERENCES "public"."cliente_enderecos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registros_campo" ADD CONSTRAINT "registros_campo_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registros_campo" ADD CONSTRAINT "registros_campo_atualizado_por_usuarios_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requisicoes_idempotentes" ADD CONSTRAINT "requisicoes_idempotentes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retratos" ADD CONSTRAINT "retratos_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retratos" ADD CONSTRAINT "retratos_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarifas_custo" ADD CONSTRAINT "tarifas_custo_profissional_id_profissionais_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."profissionais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarifas_custo" ADD CONSTRAINT "tarifas_custo_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "textos_aceite" ADD CONSTRAINT "textos_aceite_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario_perfis" ADD CONSTRAINT "usuario_perfis_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_profissional_id_profissionais_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."profissionais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "anexos_atendimento" ON "anexos" USING btree ("atendimento_id");--> statement-breakpoint
CREATE INDEX "anexos_documento" ON "anexos" USING btree ("documento_id");--> statement-breakpoint
CREATE INDEX "anexos_nota" ON "anexos" USING btree ("nota_id");--> statement-breakpoint
CREATE INDEX "apontamento_horas_apontamento" ON "apontamento_horas" USING btree ("apontamento_id");--> statement-breakpoint
CREATE INDEX "apontamentos_profissional" ON "apontamentos" USING btree ("profissional_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assinaturas_atual" ON "assinaturas" USING btree ("atendimento_id","revisao","papel") WHERE substituida_em is null;--> statement-breakpoint
CREATE INDEX "atendimento_checklist_atendimento" ON "atendimento_checklist" USING btree ("atendimento_id","ordem");--> statement-breakpoint
CREATE UNIQUE INDEX "atendimento_equipe_responsavel" ON "atendimento_equipe" USING btree ("atendimento_id") WHERE papel = 'responsavel';--> statement-breakpoint
CREATE INDEX "atendimento_equipe_profissional" ON "atendimento_equipe" USING btree ("profissional_id");--> statement-breakpoint
CREATE INDEX "atendimento_escopos_escopo" ON "atendimento_escopos" USING btree ("escopo_id");--> statement-breakpoint
CREATE INDEX "atendimento_pausas_atendimento" ON "atendimento_pausas" USING btree ("atendimento_id");--> statement-breakpoint
CREATE UNIQUE INDEX "atendimento_pausas_aberta" ON "atendimento_pausas" USING btree ("atendimento_id") WHERE fim is null;--> statement-breakpoint
CREATE INDEX "atendimentos_os" ON "atendimentos" USING btree ("os_id");--> statement-breakpoint
CREATE INDEX "atendimentos_periodo" ON "atendimentos" USING btree ("data_inicio","data_fim");--> statement-breakpoint
CREATE INDEX "atendimentos_estado_idx" ON "atendimentos" USING btree ("estado");--> statement-breakpoint
CREATE INDEX "atendimentos_veiculo" ON "atendimentos" USING btree ("veiculo_id","data_inicio");--> statement-breakpoint
CREATE INDEX "auditoria_em" ON "auditoria" USING btree ("em" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "auditoria_entidade_id" ON "auditoria" USING btree ("entidade","entidade_id","em");--> statement-breakpoint
CREATE INDEX "auditoria_usuario" ON "auditoria" USING btree ("usuario_id","em");--> statement-breakpoint
CREATE INDEX "cliente_contatos_cliente" ON "cliente_contatos" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "cliente_enderecos_cliente" ON "cliente_enderecos" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "clientes_razao" ON "clientes" USING btree ("razao_busca");--> statement-breakpoint
CREATE INDEX "deslocamentos_apontamento" ON "deslocamentos" USING btree ("apontamento_id");--> statement-breakpoint
CREATE INDEX "despesas_apontamento" ON "despesas" USING btree ("apontamento_id");--> statement-breakpoint
CREATE INDEX "despesas_situacao_data" ON "despesas" USING btree ("situacao","data");--> statement-breakpoint
CREATE INDEX "documento_pendencias_documento" ON "documento_pendencias" USING btree ("documento_id");--> statement-breakpoint
CREATE UNIQUE INDEX "documento_pendencias_aberta" ON "documento_pendencias" USING btree ("documento_id") WHERE resolvida_em is null;--> statement-breakpoint
CREATE INDEX "documentos_escopo" ON "documentos" USING btree ("escopo_id");--> statement-breakpoint
CREATE INDEX "documentos_estado_idx" ON "documentos" USING btree ("estado");--> statement-breakpoint
CREATE INDEX "documentos_atendimento" ON "documentos" USING btree ("atendimento_id");--> statement-breakpoint
CREATE INDEX "documentos_tecnica" ON "documentos" USING btree ("liberacao_tecnica_em");--> statement-breakpoint
CREATE INDEX "documentos_liberado" ON "documentos" USING btree ("liberado_em");--> statement-breakpoint
CREATE INDEX "equipamentos_cliente" ON "equipamentos" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "escopo_historico_escopo" ON "escopo_historico" USING btree ("escopo_id","em");--> statement-breakpoint
CREATE INDEX "escopo_os_papel_numero" ON "escopo_os_papel" USING btree ("numero");--> statement-breakpoint
CREATE INDEX "escopos_os" ON "escopos" USING btree ("os_id");--> statement-breakpoint
CREATE INDEX "escopos_servico" ON "escopos" USING btree ("servico_id");--> statement-breakpoint
CREATE INDEX "escopos_item" ON "escopos" USING btree ("proposta_item_id");--> statement-breakpoint
CREATE INDEX "escopos_envio" ON "escopos" USING btree ("data_envio_escopo");--> statement-breakpoint
CREATE INDEX "escopos_liberacao" ON "escopos" USING btree ("data_liberacao");--> statement-breakpoint
CREATE INDEX "escopos_controladoria" ON "escopos" USING btree ("envio_controladoria");--> statement-breakpoint
CREATE INDEX "importacao_linhas_codigo" ON "importacao_linhas" USING btree ("importacao_id","codigo");--> statement-breakpoint
CREATE INDEX "importacao_unificacoes_importacao" ON "importacao_unificacoes" USING btree ("importacao_id");--> statement-breakpoint
CREATE INDEX "indicador_correcoes_lancamento" ON "indicador_correcoes" USING btree ("lancamento_id");--> statement-breakpoint
CREATE INDEX "lancamentos_custo_escopo" ON "lancamentos_custo" USING btree ("escopo_id","fase");--> statement-breakpoint
CREATE INDEX "nota_escopos_escopo" ON "nota_escopos" USING btree ("escopo_id");--> statement-breakpoint
CREATE INDEX "nota_retencoes_nota" ON "nota_retencoes" USING btree ("nota_id");--> statement-breakpoint
CREATE INDEX "notas_cliente" ON "notas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "notas_emissao" ON "notas" USING btree ("data_emissao");--> statement-breakpoint
CREATE INDEX "notas_numero" ON "notas" USING btree ("numero");--> statement-breakpoint
CREATE INDEX "notificacoes_usuario" ON "notificacoes" USING btree ("usuario_id","criado_em" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ocorrencias_atendimento" ON "ocorrencias" USING btree ("atendimento_id");--> statement-breakpoint
CREATE INDEX "ocorrencias_em" ON "ocorrencias" USING btree ("em");--> statement-breakpoint
CREATE INDEX "ordens_servico_cliente" ON "ordens_servico" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "ordens_servico_base" ON "ordens_servico" USING btree ("codigo_base");--> statement-breakpoint
CREATE INDEX "proposta_itens_proposta" ON "proposta_itens" USING btree ("proposta_id","ordem");--> statement-breakpoint
CREATE INDEX "proposta_itens_servico" ON "proposta_itens" USING btree ("servico_id");--> statement-breakpoint
CREATE INDEX "propostas_cliente" ON "propostas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "propostas_estado_criado" ON "propostas" USING btree ("estado","criado_em");--> statement-breakpoint
CREATE INDEX "propostas_decidida" ON "propostas" USING btree ("decidida_em");--> statement-breakpoint
CREATE INDEX "requisicoes_idempotentes_criado" ON "requisicoes_idempotentes" USING btree ("criado_em");--> statement-breakpoint
CREATE INDEX "sessoes_usuario" ON "sessoes" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "sessoes_expira" ON "sessoes" USING btree ("expira_em");--> statement-breakpoint
CREATE INDEX "tentativas_login_email" ON "tentativas_login" USING btree ("email","em");