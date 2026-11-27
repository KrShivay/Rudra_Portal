CREATE TABLE "agent_iibf_certificates" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"data" "bytea" NOT NULL,
	"status" text DEFAULT 'pending_review' NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_iibf_certificates_type_check" CHECK ("agent_iibf_certificates"."content_type" in ('image/png','image/jpeg','application/pdf')),
	CONSTRAINT "agent_iibf_certificates_size_check" CHECK ("agent_iibf_certificates"."size" between 1 and 1048576 and "agent_iibf_certificates"."size" = octet_length("agent_iibf_certificates"."data")),
	CONSTRAINT "agent_iibf_certificates_status_check" CHECK ("agent_iibf_certificates"."status" in ('pending_review','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "agent_profiles" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"business_name" text NOT NULL,
	"email_enc" text,
	"line1_enc" text NOT NULL,
	"line2_enc" text,
	"pin_code" text NOT NULL,
	"post_office" text NOT NULL,
	"district" text NOT NULL,
	"state" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_referral_codes" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_referral_codes_code_unique" UNIQUE("code"),
	CONSTRAINT "agent_referral_codes_code_check" CHECK ("agent_referral_codes"."code" ~ '^[A-Z0-9]{8}$')
);
--> statement-breakpoint
CREATE TABLE "agent_referrals" (
	"referred_agent_id" uuid PRIMARY KEY NOT NULL,
	"referrer_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "postal_codes" (
	"pin_code" text NOT NULL,
	"post_office" text NOT NULL,
	"district" text NOT NULL,
	"state" text NOT NULL,
	CONSTRAINT "postal_codes_pin_code_post_office_pk" PRIMARY KEY("pin_code","post_office"),
	CONSTRAINT "postal_codes_pin_check" CHECK ("postal_codes"."pin_code" ~ '^[1-9][0-9]{5}$')
);
--> statement-breakpoint
CREATE TABLE "terms_acceptances" (
	"agent_id" uuid NOT NULL,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "terms_acceptances_agent_id_document_version_pk" PRIMARY KEY("agent_id","document","version"),
	CONSTRAINT "terms_acceptances_document_check" CHECK ("terms_acceptances"."document" in ('terms','referral_terms'))
);
--> statement-breakpoint
ALTER TABLE "agent_iibf_certificates" ADD CONSTRAINT "agent_iibf_certificates_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_referral_codes" ADD CONSTRAINT "agent_referral_codes_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_referrals" ADD CONSTRAINT "agent_referrals_referred_agent_id_agents_id_fk" FOREIGN KEY ("referred_agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_referrals" ADD CONSTRAINT "agent_referrals_referrer_id_agents_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_acceptances" ADD CONSTRAINT "terms_acceptances_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_referrals_referrer_idx" ON "agent_referrals" USING btree ("referrer_id","created_at" DESC NULLS LAST);
--> statement-breakpoint
-- Sample PIN directory (BFF-owned until Core supplies the full India Post dataset).
INSERT INTO "postal_codes" ("pin_code","post_office","district","state") VALUES
('110001','Connaught Place','New Delhi','Delhi'),
('110001','Parliament Street','New Delhi','Delhi'),
('226001','Lucknow GPO','Lucknow','Uttar Pradesh'),
('302001','Jaipur GPO','Jaipur','Rajasthan'),
('380001','Ahmedabad GPO','Ahmedabad','Gujarat'),
('400001','Mumbai GPO','Mumbai','Maharashtra'),
('411001','Pune GPO','Pune','Maharashtra'),
('500001','Hyderabad GPO','Hyderabad','Telangana'),
('560001','Bangalore GPO','Bengaluru','Karnataka'),
('600001','Chennai GPO','Chennai','Tamil Nadu'),
('682001','Ernakulam HO','Ernakulam','Kerala'),
('700001','Kolkata GPO','Kolkata','West Bengal'),
('800001','Patna GPO','Patna','Bihar');
