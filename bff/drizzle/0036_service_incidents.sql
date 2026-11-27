CREATE TABLE "service_incidents" (
	"service_code" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"message" text,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_incidents_status_check" CHECK ("service_incidents"."status" in ('degraded','down')),
	CONSTRAINT "service_incidents_message_check" CHECK (char_length("service_incidents"."message") <= 120),
	CONSTRAINT "service_incidents_date_range_check" CHECK ("service_incidents"."ends_at" is null or "service_incidents"."ends_at" > "service_incidents"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "service_incidents" ADD CONSTRAINT "service_incidents_service_code_service_catalogue_code_fk" FOREIGN KEY ("service_code") REFERENCES "public"."service_catalogue"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_incidents" ADD CONSTRAINT "service_incidents_updated_by_backoffice_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "admin"."backoffice_users"("id") ON DELETE no action ON UPDATE no action;