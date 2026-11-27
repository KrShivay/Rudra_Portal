import { and, asc, eq, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  agentCredentials,
  agentIdentityProofs,
  agents,
  entitlements,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

type Db = Database["db"];
export type AgentTransaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Credential = typeof agentCredentials.$inferSelect;
type Agent = typeof agents.$inferSelect;
const notFound = () => new ApplicationError(404, "NOT_FOUND", "Agent not found");

export async function replaceEntitlements(
  tx: AgentTransaction,
  agentId: string,
  services: string[],
) {
  await tx.delete(entitlements).where(eq(entitlements.agentId, agentId));
  if (services.length)
    await tx
      .insert(entitlements)
      .values(services.map((serviceCode) => ({ agentId, serviceCode, enabled: true })));
}

const summary = { id: agents.id, mobile: agents.mobile, name: agents.name, status: agents.status };

export function createAgentRepository(db: Db) {
  return {
    findByMobile: (mobile: string) =>
      db.select(summary).from(agents).where(eq(agents.mobile, mobile)),
    async detail(id: string) {
      const rows = await db
        .select({
          ...summary,
          createdAt: agents.createdAt,
          lockedUntil: agentCredentials.lockedUntil,
          mustChange: agentCredentials.mustChange,
          temporaryExpiresAt: agentCredentials.temporaryExpiresAt,
          pinSet: sql<boolean>`${agentCredentials.pinHash} is not null`,
          pinLocked: sql<boolean>`${agentCredentials.pinLockedAt} is not null`,
          tpinSet: sql<boolean>`${agentCredentials.tpinHash} is not null`,
          tpinLocked: sql<boolean>`${agentCredentials.tpinLockedAt} is not null`,
          tpinChangedAt: agentCredentials.tpinChangedAt,
          moneyBlockedUntil: agentCredentials.moneyBlockedUntil,
          pan: sql<boolean>`${agentIdentityProofs.panHmac} is not null`,
          dob: sql<boolean>`${agentIdentityProofs.dobHmac} is not null`,
          service: entitlements.serviceCode,
        })
        .from(agents)
        .innerJoin(agentCredentials, eq(agentCredentials.agentId, agents.id))
        .leftJoin(agentIdentityProofs, eq(agentIdentityProofs.agentId, agents.id))
        .leftJoin(
          entitlements,
          and(eq(entitlements.agentId, agents.id), eq(entitlements.enabled, true)),
        )
        .where(eq(agents.id, id))
        .orderBy(asc(entitlements.serviceCode));
      const row = rows[0];
      if (!row) throw notFound();
      return { row, services: rows.flatMap(({ service }) => (service === null ? [] : [service])) };
    },
    async create(
      context: AuditContext,
      values: {
        mobile: string;
        name: string;
        passwordHash: string;
        temporaryExpiresAt: Date;
        services: string[];
      },
    ) {
      return db.transaction(async (tx) => {
        const [agent] = await tx
          .insert(agents)
          .values({
            mobile: values.mobile,
            name: values.name,
            status: "approved",
          })
          .onConflictDoNothing()
          .returning(summary);
        if (!agent) throw new ApplicationError(409, "MOBILE_EXISTS", "Mobile already exists");
        // This insert owns the new credential row until commit.
        await tx.insert(agentCredentials).values({
          agentId: agent.id,
          passwordHash: values.passwordHash,
          mustChange: true,
          temporaryExpiresAt: values.temporaryExpiresAt,
        });
        await replaceEntitlements(tx, agent.id, values.services);
        await appendAudit(tx, context, "agent.create", agent.id);
        return agent;
      });
    },
    async mutate(
      context: AuditContext,
      id: string,
      verb: string,
      write: (tx: AgentTransaction, agent: Agent, credential: Credential) => Promise<void>,
    ) {
      await db.transaction(async (tx) => {
        // Match BFF login's lock order to serialize status and credential updates.
        const [agent] = await tx.select().from(agents).where(eq(agents.id, id)).for("update");
        if (!agent) throw notFound();
        const [credential] = await tx
          .select()
          .from(agentCredentials)
          .where(eq(agentCredentials.agentId, id))
          .for("update");
        if (!credential) throw notFound();
        await write(tx, agent, credential);
        await appendAudit(tx, context, `agent.${verb}`, id);
      });
    },
  };
}
