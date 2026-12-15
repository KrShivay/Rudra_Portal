CREATE SEQUENCE "public"."agent_code_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 10000001 CACHE 1;--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "agent_code" bigint DEFAULT nextval('agent_code_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_agent_code_unique" UNIQUE("agent_code");