import { and, asc, eq, ne, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  agentCredentials,
  agentIdentityProofs,
  agents,
  entitlements,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { appDevices, appRefreshTokens } from "./app-device-schema.js";

type Db = Database["db"];
export type AgentTransaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Credential = typeof agentCredentials.$inferSelect;
type Agent = typeof agents.$inferSelect;
const notFound = (reason: string) =>
  new ApplicationError(404, "NOT_FOUND", "Agent not found", undefined, { reason });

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

const summary = {
  id: agents.id,
  agentCode: agents.agentCode,
  mobile: agents.mobile,
  name: agents.name,
  status: agents.status,
};

export function createAgentRepository(db: Db) {
  return {
    findByMobile: (mobile: string) =>
      db.select(summary).from(agents).where(eq(agents.mobile, mobile)),
    findByAgentCode: (agentCode: bigint) =>
      db.select(summary).from(agents).where(eq(agents.agentCode, agentCode)),
    findByIdOrMobile: (id: string, mobile: string) =>
      db
        .select(summary)
        .from(agents)
        .where(or(eq(agents.id, id), eq(agents.mobile, mobile)))
        .limit(1),
    async appDevice(id: string) {
      const [row] = await db
        .select({
          device: {
            id: appDevices.id,
            model: appDevices.model,
            appVersion: appDevices.appVersion,
            boundAt: appDevices.boundAt,
            lastSeenAt: appDevices.lastSeenAt,
            biometricEnabled: sql<boolean>`${appDevices.biometricPublicKey} is not null`,
          },
        })
        .from(agents)
        .leftJoin(
          appDevices,
          and(eq(appDevices.agentId, agents.id), eq(appDevices.status, "active")),
        )
        .where(eq(agents.id, id));
      if (!row) throw notFound("STAFF_AGENT_DEVICE_LOOKUP_ID_UNKNOWN");
      return row.device;
    },
    async revokeAppDevice(context: AuditContext, id: string) {
      return db.transaction(async (tx) => {
        // BFF bind, unlock and refresh take this same lock before changing devices or tokens.
        const [agent] = await tx
          .select({ id: agents.id })
          .from(agents)
          .where(eq(agents.id, id))
          .for("update");
        if (!agent) throw notFound("STAFF_AGENT_DEVICE_REVOCATION_ID_UNKNOWN");
        const revocation = {
          status: "revoked",
          revokedReason: "admin",
          revokedAt: new Date(),
        };
        const [device] = await tx
          .update(appDevices)
          .set(revocation)
          .where(and(eq(appDevices.agentId, id), eq(appDevices.status, "active")))
          .returning({ id: appDevices.id });
        if (!device) return false;
        await tx
          .update(appRefreshTokens)
          .set(revocation)
          .where(
            and(eq(appRefreshTokens.deviceId, device.id), ne(appRefreshTokens.status, "revoked")),
          );
        await appendAudit(tx, context, "agent.app_device_revoke", id, revocation.revokedReason);
        return true;
      });
    },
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
      if (!row) throw notFound("STAFF_AGENT_DETAIL_OR_CREDENTIAL_ROW_MISSING");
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
        if (!agent)
          throw new ApplicationError(409, "MOBILE_EXISTS", "Mobile already exists", undefined, {
            reason: "STAFF_AGENT_CREATE_MOBILE_ALREADY_ASSIGNED",
          });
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
        if (!agent) throw notFound("STAFF_AGENT_MUTATION_ID_UNKNOWN");
        const [credential] = await tx
          .select()
          .from(agentCredentials)
          .where(eq(agentCredentials.agentId, id))
          .for("update");
        if (!credential) throw notFound("STAFF_AGENT_MUTATION_CREDENTIAL_ROW_MISSING");
        await write(tx, agent, credential);
        await appendAudit(tx, context, `agent.${verb}`, id);
      });
    },
  };
}
