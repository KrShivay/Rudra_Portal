CREATE TABLE "network_consents" (
	"agent_id" uuid NOT NULL,
	"manager_id" uuid NOT NULL,
	"terms_version" text NOT NULL,
	"accepted" boolean NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "network_quotes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sender_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "network_transfers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_ref" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"recipient_name" text NOT NULL,
	"recipient_mobile" text NOT NULL,
	"sender_name" text,
	"sender_mobile" text,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"remarks" text,
	"status" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"resolves_at" timestamp with time zone,
	CONSTRAINT "network_transfers_status_check" CHECK ("network_transfers"."status" in ('pending','success','failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "network_consents_scope_idx" ON "network_consents" USING btree ("agent_id","manager_id","terms_version");--> statement-breakpoint
CREATE INDEX "network_quotes_sender_expiry_idx" ON "network_quotes" USING btree ("sender_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "network_transfers_ref_idx" ON "network_transfers" USING btree ("client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "network_transfers_quote_idx" ON "network_transfers" USING btree ("quote_id");--> statement-breakpoint
CREATE INDEX "network_transfers_sender_idx" ON "network_transfers" USING btree ("sender_id","created_at","id");--> statement-breakpoint
CREATE INDEX "network_transfers_recipient_idx" ON "network_transfers" USING btree ("recipient_id","created_at","id");--> statement-breakpoint
CREATE INDEX "network_transfers_due_idx" ON "network_transfers" USING btree ("resolves_at") WHERE "network_transfers"."status" = 'pending';