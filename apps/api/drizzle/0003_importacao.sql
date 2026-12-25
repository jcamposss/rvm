ALTER TABLE "escopos" ADD COLUMN "importacao_hash" text;--> statement-breakpoint
ALTER TABLE "escopos" ADD COLUMN "importacao_versao" integer;--> statement-breakpoint
ALTER TABLE "importacao_unificacoes" ADD COLUMN "grafias_sugeridas" jsonb NOT NULL;