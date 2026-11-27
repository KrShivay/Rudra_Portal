ALTER TABLE "agent_iibf_certificates" ADD COLUMN "review_reason" text;--> statement-breakpoint
ALTER TABLE "agent_iibf_certificates" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD COLUMN "reply_enc" text;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD COLUMN "replied_at" timestamp with time zone;