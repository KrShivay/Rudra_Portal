CREATE TABLE "device_bookings" (
	"transaction_id" text PRIMARY KEY NOT NULL,
	"details" jsonb NOT NULL,
	"dispatched_at" timestamp with time zone,
	"delivered_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "device_bookings" ADD CONSTRAINT "device_bookings_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_device_agent_created_idx" ON "transactions" USING btree ("agent_id","created_at","id") WHERE "transactions"."service" = 'devices';