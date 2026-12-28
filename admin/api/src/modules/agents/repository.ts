import { and, asc, desc, eq, gt, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  agentCredentials,
  agentIdentityProofs,
  agentIntegrityExemptions,
  agentProfiles,
  agents,
  backofficeUsers,
  entitlements,
  moneySubmissions,
  standaloneTransactions,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { queueTempPasswordOutbox } from "../../platform/outbox.js";
import type { Sealer } from "../../platform/sealed.js";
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
  if (services.length === 0) {
    await tx
      .update(entitlements)
      .set({ enabled: false })
      .where(and(eq(entitlements.agentId, agentId), eq(entitlements.enabled, true)));
    return;
  }
  await tx
    .update(entitlements)
    .set({ enabled: false })
    .where(
      and(
        eq(entitlements.agentId, agentId),
        eq(entitlements.enabled, true),
        notInArray(entitlements.serviceCode, services),
      ),
    );
  await tx
    .insert(entitlements)
    .values(services.map((serviceCode) => ({ agentId, serviceCode, enabled: true })))
    .onConflictDoUpdate({
      target: [entitlements.agentId, entitlements.serviceCode],
      set: { enabled: true },
    });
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
      const now = new Date();
      const [exemption] = await db
        .select({
          id: agentIntegrityExemptions.id,
          reason: agentIntegrityExemptions.reason,
          grantedByEmail: agentIntegrityExemptions.grantedByEmail,
          expiresAt: agentIntegrityExemptions.expiresAt,
          createdAt: agentIntegrityExemptions.createdAt,
        })
        .from(agentIntegrityExemptions)
        .where(
          and(
            eq(agentIntegrityExemptions.agentId, id),
            isNull(agentIntegrityExemptions.revokedAt),
            or(
              isNull(agentIntegrityExemptions.expiresAt),
              gt(agentIntegrityExemptions.expiresAt, now),
            ),
          ),
        );
      return {
        row,
        services: rows.flatMap(({ service }) => (service === null ? [] : [service])),
        exemption: exemption ?? null,
      };
    },
    async grantIntegrityExemption(
      context: AuditContext,
      id: string,
      input: { reason: string; expiresAt?: Date; verb: string },
    ) {
      return db.transaction(async (tx) => {
        const [agent] = await tx.select({ id: agents.id }).from(agents).where(eq(agents.id, id));
        if (!agent) throw notFound("STAFF_AGENT_NOT_FOUND");
        const actorId = context.actor!.id;
        const [staff] = await tx
          .select({ email: backofficeUsers.email })
          .from(backofficeUsers)
          .where(eq(backofficeUsers.id, actorId));
        const now = new Date();
        if (input.expiresAt && input.expiresAt <= now) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Exemption expiry must be in the future",
            ["expiresAt"],
            { reason: "EXEMPTION_EXPIRY_IN_PAST" },
          );
        }
        await tx
          .update(agentIntegrityExemptions)
          .set({
            revokedAt: now,
            revokedBy: actorId,
            revokeReason: "Superseded",
          })
          .where(
            and(
              eq(agentIntegrityExemptions.agentId, id),
              isNull(agentIntegrityExemptions.revokedAt),
            ),
          );
        const [created] = await tx
          .insert(agentIntegrityExemptions)
          .values({
            agentId: id,
            reason: input.reason,
            grantedBy: actorId,
            grantedByEmail: staff?.email ?? actorId,
            expiresAt: input.expiresAt ?? null,
            createdAt: now,
          })
          .returning({
            id: agentIntegrityExemptions.id,
            reason: agentIntegrityExemptions.reason,
            grantedByEmail: agentIntegrityExemptions.grantedByEmail,
            expiresAt: agentIntegrityExemptions.expiresAt,
            createdAt: agentIntegrityExemptions.createdAt,
          });
        await appendAudit(tx, context, `agent.${input.verb}`, id, input.reason);
        return created!;
      });
    },
    async revokeIntegrityExemption(
      context: AuditContext,
      id: string,
      reason: string,
      verb: string,
    ) {
      return db.transaction(async (tx) => {
        const now = new Date();
        const [revoked] = await tx
          .update(agentIntegrityExemptions)
          .set({
            revokedAt: now,
            revokedBy: context.actor!.id,
            revokeReason: reason,
          })
          .where(
            and(
              eq(agentIntegrityExemptions.agentId, id),
              isNull(agentIntegrityExemptions.revokedAt),
            ),
          )
          .returning({ id: agentIntegrityExemptions.id });
        if (!revoked) throw notFound("STAFF_AGENT_EXEMPTION_NOT_FOUND");
        await appendAudit(tx, context, `agent.${verb}`, id, reason);
        return { revoked: true };
      });
    },
    async listMoneySubmissions(agentId: string) {
      const [subs, standalones] = await Promise.all([
        db
          .select()
          .from(moneySubmissions)
          .where(eq(moneySubmissions.agentId, agentId))
          .orderBy(desc(moneySubmissions.createdAt))
          .limit(25),
        db
          .select()
          .from(standaloneTransactions)
          .where(eq(standaloneTransactions.agentId, agentId))
          .orderBy(desc(standaloneTransactions.createdAt))
          .limit(25),
      ]);
      const combined = [
        ...subs.map((s) => ({
          id: s.id,
          agentId: s.agentId,
          source: "submission" as const,
          operationOrService: s.operation,
          status: null as string | null,
          integrity: s.integrity ?? null,
          locationCheck: s.locationCheck ?? null,
          createdAt: s.createdAt,
        })),
        ...standalones.map((s) => ({
          id: s.id,
          agentId: s.agentId,
          source: "standalone" as const,
          operationOrService: s.service,
          status: s.status as string | null,
          integrity: s.integrity ?? null,
          locationCheck: s.locationCheck ?? null,
          createdAt: s.createdAt,
        })),
      ];
      combined.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return combined.slice(0, 25);
    },
    async getMoneySubmission(id: string) {
      const [sub] = await db.select().from(moneySubmissions).where(eq(moneySubmissions.id, id));
      if (sub) {
        return {
          id: sub.id,
          agentId: sub.agentId,
          source: "submission" as const,
          operationOrService: sub.operation,
          status: null as string | null,
          integrity: sub.integrity ?? null,
          locationCheck: sub.locationCheck ?? null,
          createdAt: sub.createdAt,
        };
      }
      const [standalone] = await db
        .select()
        .from(standaloneTransactions)
        .where(eq(standaloneTransactions.id, id));
      if (standalone) {
        return {
          id: standalone.id,
          agentId: standalone.agentId,
          source: "standalone" as const,
          operationOrService: standalone.service,
          status: standalone.status as string | null,
          integrity: standalone.integrity ?? null,
          locationCheck: standalone.locationCheck ?? null,
          createdAt: standalone.createdAt,
        };
      }
      throw notFound("STAFF_MONEY_SUBMISSION_NOT_FOUND");
    },
    async create(
      context: AuditContext,
      values: {
        mobile: string;
        email?: string;
        name: string;
        temporaryPassword: string;
        passwordHash: string;
        temporaryExpiresAt: Date;
        services: string[];
      },
      sealer: Pick<Sealer, "seal">,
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
        const queued = await queueTempPasswordOutbox(tx, sealer, {
          recipientType: "agent",
          recipientId: agent.id,
          temporaryPassword: values.temporaryPassword,
          expiresAt: values.temporaryExpiresAt,
          email: values.email,
          mobile: values.mobile,
        });
        await appendAudit(tx, context, "agent.create", agent.id);
        return { agent, ...queued };
      });
    },
    async findProfileEmailEnc(tx: AgentTransaction, id: string) {
      const [profile] = await tx
        .select({ emailEnc: agentProfiles.emailEnc })
        .from(agentProfiles)
        .where(eq(agentProfiles.agentId, id));
      return profile?.emailEnc ?? null;
    },
    async mutate(
      context: AuditContext,
      id: string,
      verb: string,
      write: (tx: AgentTransaction, agent: Agent, credential: Credential) => Promise<void>,
      reason?: string,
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
        await appendAudit(tx, context, `agent.${verb}`, id, reason);
      });
    },
  };
}
