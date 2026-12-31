ALTER TABLE "proposta_itens" ADD COLUMN "escopo" jsonb;--> statement-breakpoint
ALTER TABLE "proposta_itens" ADD COLUMN "motivo_escopo" text;--> statement-breakpoint
-- Calibração: 1 certificado e 1 jogo de etiqueta por peça cotada. Só nos serviços do catálogo inicial que ninguém editou.
UPDATE servicos SET modelo = modelo || jsonb_build_object('previstoPorUnidade', jsonb_build_array('certificado'), 'materiais',
  (SELECT coalesce(jsonb_agg(CASE WHEN m.v->>'descricao' = 'Etiqueta de identificação' THEN m.v || '{"porUnidade": true}'::jsonb ELSE m.v END ORDER BY m.n), '[]'::jsonb) FROM jsonb_array_elements(modelo->'materiais') WITH ORDINALITY AS m(v, n)))
WHERE nome_mapa IN ('Calib.PSV', 'Calib.PI', 'Calib.') AND versao = 1 AND modelo->'previsto'->>'certificado' = '1';
