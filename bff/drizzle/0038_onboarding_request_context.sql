CREATE TABLE "onboarding_request_context" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid,
	"session_id" uuid,
	"challenge_id" uuid,
	"request_id" text NOT NULL,
	"route" text NOT NULL,
	"method" text NOT NULL,
	"android_id" text,
	"install_id" uuid,
	"app" text,
	"device" jsonb,
	"os" text,
	"network_type" text,
	"carrier" text,
	"latitude" double precision,
	"longitude" double precision,
	"accuracy_m" bigint,
	"precise" boolean,
	"mock" boolean,
	"fix_at" timestamp with time zone,
	"geocode" jsonb,
	"server_ip" "inet" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "onboarding_request_context_application_created_idx" ON "onboarding_request_context" USING btree ("application_id","created_at");