CREATE TABLE "attendance_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"event_type" text NOT NULL,
	"event_date" text NOT NULL,
	"selfie_file_id" uuid,
	"liveness_passed" boolean DEFAULT false NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"accuracy" double precision NOT NULL,
	"is_mock" boolean DEFAULT false NOT NULL,
	"geofence_status" text DEFAULT 'not_checked' NOT NULL,
	"status" text DEFAULT 'recorded' NOT NULL,
	"corrected_by" text,
	"correction_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_events_type_check" CHECK ("attendance_events"."event_type" in ('check_in','check_out')),
	CONSTRAINT "attendance_events_geofence_check" CHECK ("attendance_events"."geofence_status" in ('not_checked','inside','outside_flagged','outside_rejected')),
	CONSTRAINT "attendance_events_status_check" CHECK ("attendance_events"."status" in ('recorded','corrected','voided'))
);
--> statement-breakpoint
CREATE TABLE "i18n_locales" (
	"tag" text PRIMARY KEY NOT NULL,
	"english_name" text NOT NULL,
	"native_name" text NOT NULL,
	"script" text NOT NULL,
	"direction" text DEFAULT 'ltr' NOT NULL,
	"fallback_chain" text[] DEFAULT array['en']::text[] NOT NULL,
	"min_completeness" integer DEFAULT 80 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "i18n_locales_direction_check" CHECK ("i18n_locales"."direction" in ('ltr','rtl')),
	CONSTRAINT "i18n_locales_status_check" CHECK ("i18n_locales"."status" in ('draft','enabled','disabled'))
);
--> statement-breakpoint
CREATE TABLE "i18n_packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"namespace" text NOT NULL,
	"locale" text NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"body" jsonb NOT NULL,
	"checksum" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" text,
	CONSTRAINT "i18n_packs_status_check" CHECK ("i18n_packs"."status" in ('draft','published','retired'))
);
--> statement-breakpoint
CREATE TABLE "sdk_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant" text NOT NULL,
	"name" text NOT NULL,
	"client_id" text NOT NULL,
	"secret_hash" text NOT NULL,
	"allowed_journeys" text[] DEFAULT '{}' NOT NULL,
	"allowed_origins" text[] DEFAULT '{}' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sdk_clients_client_id_unique" UNIQUE("client_id"),
	CONSTRAINT "sdk_clients_status_check" CHECK ("sdk_clients"."status" in ('active','disabled'))
);
--> statement-breakpoint
CREATE TABLE "sdk_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"body" jsonb NOT NULL,
	"checksum" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" text,
	CONSTRAINT "sdk_configs_kind_check" CHECK ("sdk_configs"."kind" in ('brand','journey')),
	CONSTRAINT "sdk_configs_status_check" CHECK ("sdk_configs"."status" in ('draft','published','retired'))
);
--> statement-breakpoint
CREATE TABLE "sdk_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"sha256" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"storage_ref" text NOT NULL,
	"data_enc" text,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sdk_files_status_check" CHECK ("sdk_files"."status" in ('uploaded','attached','expired'))
);
--> statement-breakpoint
CREATE TABLE "sdk_location_points" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"device_id" text NOT NULL,
	"seq" integer NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"accuracy" double precision NOT NULL,
	"fix_time" timestamp with time zone NOT NULL,
	"provider" text NOT NULL,
	"is_mock" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sdk_option_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_key" text NOT NULL,
	"value" text NOT NULL,
	"label_key" text NOT NULL,
	"label_en" text NOT NULL,
	"parent_value" text,
	"sort" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sdk_option_items_status_check" CHECK ("sdk_option_items"."status" in ('active','disabled'))
);
--> statement-breakpoint
CREATE TABLE "sdk_option_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"title_key" text NOT NULL,
	"owner_role_ids" text[] DEFAULT '{}' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sdk_option_lists_key_unique" UNIQUE("key"),
	CONSTRAINT "sdk_option_lists_status_check" CHECK ("sdk_option_lists"."status" in ('active','disabled'))
);
--> statement-breakpoint
CREATE TABLE "sdk_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journey_id" text NOT NULL,
	"journey_version" integer NOT NULL,
	"client_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'accepted' NOT NULL,
	"reference" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sdk_submissions_reference_unique" UNIQUE("reference"),
	CONSTRAINT "sdk_submissions_status_check" CHECK ("sdk_submissions"."status" in ('accepted','rejected'))
);
--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_client_id_sdk_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."sdk_clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_selfie_file_id_sdk_files_id_fk" FOREIGN KEY ("selfie_file_id") REFERENCES "public"."sdk_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "i18n_packs" ADD CONSTRAINT "i18n_packs_locale_i18n_locales_tag_fk" FOREIGN KEY ("locale") REFERENCES "public"."i18n_locales"("tag") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sdk_files" ADD CONSTRAINT "sdk_files_client_id_sdk_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."sdk_clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sdk_location_points" ADD CONSTRAINT "sdk_location_points_client_id_sdk_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."sdk_clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sdk_option_items" ADD CONSTRAINT "sdk_option_items_list_key_sdk_option_lists_key_fk" FOREIGN KEY ("list_key") REFERENCES "public"."sdk_option_lists"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sdk_submissions" ADD CONSTRAINT "sdk_submissions_client_id_sdk_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."sdk_clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_events_daily_idx" ON "attendance_events" USING btree ("client_id","subject","event_type","event_date") WHERE "attendance_events"."status" = 'recorded';--> statement-breakpoint
CREATE UNIQUE INDEX "i18n_packs_ns_locale_version_idx" ON "i18n_packs" USING btree ("namespace","locale","version");--> statement-breakpoint
CREATE UNIQUE INDEX "i18n_packs_one_published_idx" ON "i18n_packs" USING btree ("namespace","locale") WHERE "i18n_packs"."status" = 'published';--> statement-breakpoint
CREATE UNIQUE INDEX "sdk_configs_kind_key_version_idx" ON "sdk_configs" USING btree ("kind","key","version");--> statement-breakpoint
CREATE UNIQUE INDEX "sdk_configs_one_published_idx" ON "sdk_configs" USING btree ("kind","key") WHERE "sdk_configs"."status" = 'published';--> statement-breakpoint
CREATE INDEX "sdk_files_client_subject_idx" ON "sdk_files" USING btree ("client_id","subject","status");--> statement-breakpoint
CREATE UNIQUE INDEX "sdk_location_points_client_device_seq_idx" ON "sdk_location_points" USING btree ("client_id","device_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "sdk_option_items_list_value_idx" ON "sdk_option_items" USING btree ("list_key","value");--> statement-breakpoint
CREATE INDEX "sdk_option_items_list_sort_idx" ON "sdk_option_items" USING btree ("list_key","status","sort");--> statement-breakpoint
CREATE UNIQUE INDEX "sdk_submissions_client_idem_idx" ON "sdk_submissions" USING btree ("client_id","idempotency_key");