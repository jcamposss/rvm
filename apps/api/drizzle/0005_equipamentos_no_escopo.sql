ALTER TABLE "equipamentos" ADD COLUMN "origem_registro_id" uuid;--> statement-breakpoint
ALTER TABLE "escopos" ADD COLUMN "equipamento_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "proposta_itens" ADD COLUMN "equipamento_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
CREATE INDEX "escopos_equipamentos" ON "escopos" USING gin ("equipamento_ids");