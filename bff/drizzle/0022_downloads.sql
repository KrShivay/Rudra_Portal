CREATE TABLE "admin"."downloads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"service" text,
	"description" text DEFAULT '' NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "downloads_type_check" CHECK ("admin"."downloads"."content_type" in ('application/pdf','image/png','image/jpeg','application/zip')),
	CONSTRAINT "downloads_size_check" CHECK ("admin"."downloads"."size" between 1 and 768000 and "admin"."downloads"."size" = octet_length("admin"."downloads"."data"))
);
