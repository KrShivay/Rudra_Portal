CREATE TABLE "onboarding_applications" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"mobile" text NOT NULL,
	"source_review_id" text,
	"state" jsonb NOT NULL,
	CONSTRAINT "onboarding_applications_source_review_id_unique" UNIQUE("source_review_id")
);
--> statement-breakpoint
CREATE TABLE "onboarding_attempts" (
	"attempt_id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ready_at" timestamp with time zone NOT NULL,
	"scenario" text NOT NULL,
	"result" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "onboarding_files" (
	"document_id" text PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"file" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "onboarding_writes" (
	"client_ref" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"receipt" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "onboarding_attempts" ADD CONSTRAINT "onboarding_attempts_application_id_onboarding_applications_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."onboarding_applications"("application_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_files" ADD CONSTRAINT "onboarding_files_application_id_onboarding_applications_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."onboarding_applications"("application_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_writes" ADD CONSTRAINT "onboarding_writes_application_id_onboarding_applications_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."onboarding_applications"("application_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "onboarding_applications_agent_idx" ON "onboarding_applications" USING btree ("agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "onboarding_applications_new_mobile_idx" ON "onboarding_applications" USING btree ("mobile") WHERE "onboarding_applications"."source_review_id" is null;--> statement-breakpoint
CREATE INDEX "onboarding_attempts_application_idx" ON "onboarding_attempts" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "onboarding_files_application_idx" ON "onboarding_files" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "onboarding_writes_application_idx" ON "onboarding_writes" USING btree ("application_id");