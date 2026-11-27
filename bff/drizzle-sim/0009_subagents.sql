CREATE TABLE "sub_agents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"manager_agent_id" uuid NOT NULL,
	"client_ref" uuid,
	"request_hash" text,
	"mobile" text NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"address" text NOT NULL,
	"state_code" text NOT NULL,
	"pin_code" text NOT NULL,
	"status" text NOT NULL,
	"limit" bigint DEFAULT 0 NOT NULL,
	"services" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subagent_managers" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"limit" bigint NOT NULL,
	"services" jsonb NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sub_agents_mobile_idx" ON "sub_agents" USING btree ("mobile");--> statement-breakpoint
CREATE UNIQUE INDEX "sub_agents_client_ref_idx" ON "sub_agents" USING btree ("client_ref");--> statement-breakpoint
CREATE INDEX "sub_agents_manager_idx" ON "sub_agents" USING btree ("manager_agent_id","created_at","id");