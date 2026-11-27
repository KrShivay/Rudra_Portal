CREATE TABLE "onboarding_bindings" (
	"scope" text PRIMARY KEY NOT NULL,
	"client_ref" uuid DEFAULT gen_random_uuid() NOT NULL,
	"pending_enc" text,
	"application_id" uuid,
	"verified_email_enc" text,
	CONSTRAINT "onboarding_bindings_application_id_unique" UNIQUE("application_id")
);
--> statement-breakpoint
CREATE TABLE "onboarding_documents" (
	"application_id" uuid NOT NULL,
	"type" text NOT NULL,
	"sha256" text NOT NULL,
	"data_enc" text NOT NULL,
	CONSTRAINT "onboarding_documents_application_id_type_sha256_pk" PRIMARY KEY("application_id","type","sha256")
);
--> statement-breakpoint
ALTER TABLE "onboarding_documents" ADD CONSTRAINT "onboarding_documents_application_id_onboarding_bindings_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."onboarding_bindings"("application_id") ON DELETE cascade ON UPDATE no action;