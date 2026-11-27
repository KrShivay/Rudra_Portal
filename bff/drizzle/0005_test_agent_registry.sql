CREATE TABLE "test_agents" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"fixture" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "test_agents_fixture_unique" UNIQUE("fixture")
);
--> statement-breakpoint
ALTER TABLE "test_agents" ADD CONSTRAINT "test_agents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;