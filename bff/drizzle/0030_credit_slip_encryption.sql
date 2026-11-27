ALTER TABLE "credit_slips" DROP CONSTRAINT "credit_slips_size_check";--> statement-breakpoint
ALTER TABLE "credit_slips" ALTER COLUMN "data" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_slips" ADD COLUMN "data_enc" text;--> statement-breakpoint
ALTER TABLE "credit_slips" ADD CONSTRAINT "credit_slips_size_check" CHECK ("credit_slips"."size" between 1 and 1048576 and ("credit_slips"."data" is null) <> ("credit_slips"."data_enc" is null) and ("credit_slips"."data" is null or "credit_slips"."size" = octet_length("credit_slips"."data")));