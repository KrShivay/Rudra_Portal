CREATE TABLE "agent_2fa" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"method" text NOT NULL,
	"totp_secret_enc" text,
	"key_version" text,
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_2fa_method_check" CHECK ("agent_2fa"."method" in ('otp','pin','totp'))
);
--> statement-breakpoint
CREATE TABLE "agent_credentials" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"pin_hash" text,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credentials_failed_check" CHECK ("agent_credentials"."failed_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mobile" text NOT NULL,
	"name" text NOT NULL,
	"role" text DEFAULT 'agent' NOT NULL,
	"status" text DEFAULT 'applied' NOT NULL,
	"parent_id" uuid,
	"two_factor_required" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agents_mobile_unique" UNIQUE("mobile"),
	CONSTRAINT "agents_mobile_check" CHECK ("agents"."mobile" ~ '^[6-9][0-9]{9}$'),
	CONSTRAINT "agents_status_check" CHECK ("agents"."status" in ('applied','under_review','approved','active','suspended','closed'))
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"label" text NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"trusted" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlements" (
	"agent_id" uuid NOT NULL,
	"service_code" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	CONSTRAINT "entitlements_agent_id_service_code_pk" PRIMARY KEY("agent_id","service_code")
);
--> statement-breakpoint
ALTER TABLE "agent_2fa" ADD CONSTRAINT "agent_2fa_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "agent_credentials_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "devices_agent_idx" ON "devices" USING btree ("agent_id");