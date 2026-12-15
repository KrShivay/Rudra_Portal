CREATE TABLE "app_auth_settings" (
	"id" smallint PRIMARY KEY NOT NULL,
	"sim_binding" text DEFAULT 'off' NOT NULL,
	"unlock_idle_seconds" integer DEFAULT 300 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_auth_settings_single_row_check" CHECK ("app_auth_settings"."id" = 1),
	CONSTRAINT "app_auth_settings_sim_binding_check" CHECK ("app_auth_settings"."sim_binding" in ('off', 'required'))
);
--> statement-breakpoint
CREATE TABLE "app_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"install_id" text NOT NULL,
	"model" text NOT NULL,
	"app_version" text NOT NULL,
	"public_key" text NOT NULL,
	"biometric_public_key" text,
	"status" text DEFAULT 'active' NOT NULL,
	"revoked_reason" text,
	"bound_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_devices_status_check" CHECK ("app_devices"."status" in ('active', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "app_pins" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"pin_hash" text NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"failed_day" date,
	"locked_at" timestamp with time zone,
	"generation" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "app_pins_status_check" CHECK ("app_pins"."status" in ('active', 'reset'))
);
--> statement-breakpoint
CREATE TABLE "app_refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"rotated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text,
	CONSTRAINT "app_refresh_tokens_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "app_refresh_tokens_status_check" CHECK ("app_refresh_tokens"."status" in ('active', 'rotated', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "app_devices" ADD CONSTRAINT "app_devices_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_pins" ADD CONSTRAINT "app_pins_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_refresh_tokens" ADD CONSTRAINT "app_refresh_tokens_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_refresh_tokens" ADD CONSTRAINT "app_refresh_tokens_device_id_app_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."app_devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "app_devices_one_active_idx" ON "app_devices" USING btree ("agent_id") WHERE "app_devices"."status" = 'active';--> statement-breakpoint
CREATE INDEX "app_refresh_tokens_device_idx" ON "app_refresh_tokens" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "app_refresh_tokens_family_history_idx" ON "app_refresh_tokens" USING btree ("family_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "app_refresh_tokens_active_family_idx" ON "app_refresh_tokens" USING btree ("family_id") WHERE "app_refresh_tokens"."status" = 'active';
--> statement-breakpoint
INSERT INTO "app_auth_settings" ("id") VALUES (1);
