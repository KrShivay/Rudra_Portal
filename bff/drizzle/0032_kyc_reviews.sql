CREATE TABLE "admin"."kyc_assignments" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin"."kyc_assignments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"review_id" text NOT NULL,
	"previous_officer_id" uuid,
	"officer_id" uuid NOT NULL,
	"actor_id" uuid,
	"reason" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin"."kyc_reviews" (
	"review_id" text PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"agent_mobile" text NOT NULL,
	"agent_name" text NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"decided_at" timestamp with time zone,
	"version" integer NOT NULL,
	"document_count" integer NOT NULL,
	"reason_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"officer_id" uuid,
	CONSTRAINT "kyc_reviews_status_check" CHECK ("admin"."kyc_reviews"."status" in ('pending','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "admin"."kyc_sync" (
	"id" integer PRIMARY KEY NOT NULL,
	"cursor" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"last_officer_id" uuid,
	CONSTRAINT "kyc_sync_singleton_check" CHECK ("admin"."kyc_sync"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "admin"."backoffice_users" DROP CONSTRAINT "backoffice_users_role_check";--> statement-breakpoint
ALTER TABLE "admin"."backoffice_users" ADD COLUMN "grants" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "admin"."kyc_assignments" ADD CONSTRAINT "kyc_assignments_review_id_kyc_reviews_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "admin"."kyc_reviews"("review_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin"."kyc_assignments" ADD CONSTRAINT "kyc_assignments_previous_officer_id_backoffice_users_id_fk" FOREIGN KEY ("previous_officer_id") REFERENCES "admin"."backoffice_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin"."kyc_assignments" ADD CONSTRAINT "kyc_assignments_officer_id_backoffice_users_id_fk" FOREIGN KEY ("officer_id") REFERENCES "admin"."backoffice_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin"."kyc_assignments" ADD CONSTRAINT "kyc_assignments_actor_id_backoffice_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "admin"."backoffice_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin"."kyc_reviews" ADD CONSTRAINT "kyc_reviews_officer_id_backoffice_users_id_fk" FOREIGN KEY ("officer_id") REFERENCES "admin"."backoffice_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kyc_assignments_review_idx" ON "admin"."kyc_assignments" USING btree ("review_id","id");--> statement-breakpoint
CREATE INDEX "kyc_reviews_submitted_idx" ON "admin"."kyc_reviews" USING btree ("submitted_at" DESC NULLS LAST,"review_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "kyc_reviews_officer_submitted_idx" ON "admin"."kyc_reviews" USING btree ("officer_id","submitted_at" DESC NULLS LAST,"review_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "kyc_reviews_mobile_submitted_idx" ON "admin"."kyc_reviews" USING btree ("agent_mobile","submitted_at" DESC NULLS LAST,"review_id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "admin"."backoffice_users" ADD CONSTRAINT "backoffice_users_kyc_grants_check" CHECK (array_position("admin"."backoffice_users"."grants", null) is null and "admin"."backoffice_users"."grants" <@ ARRAY['kyc_crm_agent','kyc_crm_merchant','kyc_profile_edit','kyc_document_verification']::text[]);--> statement-breakpoint
ALTER TABLE "admin"."backoffice_users" ADD CONSTRAINT "backoffice_users_role_check" CHECK ("admin"."backoffice_users"."role" in ('admin','manager','officer','support','kyc_officer','kyc_manager'));--> statement-breakpoint
INSERT INTO "admin"."kyc_sync" ("id") VALUES (1);
