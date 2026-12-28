import { and, eq, ne } from "drizzle-orm";
import type { AuditContext } from "../../platform/audit.js";
import type { Config } from "../../platform/config.js";
import { coreUnavailable } from "../../platform/core.js";
import { agentCredentials, agents } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { queueTempPasswordOutbox, type OutboxDispatcher } from "../../platform/outbox.js";
import type { Sealer } from "../../platform/sealed.js";
import { createTemporaryCredential } from "@rd/server-kit/password";
import type { CoreReviews } from "../kyc/core.js";
import { appRefreshTokens } from "./app-device-schema.js";
import { createProofRepository } from "./proofs.js";
import {
  replaceEntitlements,
  type AgentTransaction,
  type createAgentRepository,
} from "./repository.js";

const mask = ({
  mobile,
  agentCode,
  ...agent
}: {
  id: string;
  agentCode: bigint;
  mobile: string;
  name: string;
  status: string;
}) => ({
  ...agent,
  agentCode: agentCode.toString(),
  mobileMasked: `******${mobile.slice(-4)}`,
});

function updateCredential(
  tx: AgentTransaction,
  id: string,
  patch: Partial<typeof agentCredentials.$inferInsert>,
) {
  return tx.update(agentCredentials).set(patch).where(eq(agentCredentials.agentId, id));
}

export function createAgentService(
  repository: ReturnType<typeof createAgentRepository>,
  config: Config,
  core: Pick<CoreReviews, "lookupAgent"> | undefined,
  sealer: Sealer,
  dispatchOutbox: OutboxDispatcher,
) {
  return {
    async appDevice(id: string) {
      const device = await repository.appDevice(id);
      return (
        device && {
          ...device,
          boundAt: device.boundAt.toISOString(),
          lastSeenAt: device.lastSeenAt.toISOString(),
        }
      );
    },
    async revokeAppDevice(context: AuditContext, id: string) {
      return { revoked: await repository.revokeAppDevice(context, id) };
    },
    async findByMobile(mobile: string) {
      return (await repository.findByMobile(mobile)).map(mask);
    },
    async findByMobileOrPan(query: string, requestId: string) {
      if (/^\d{10}$/.test(query)) return (await repository.findByMobile(query)).map(mask);
      if (/^\d{8}$/.test(query)) return (await repository.findByAgentCode(BigInt(query))).map(mask);
      if (!core) throw coreUnavailable("STAFF_AGENT_CORE_CLIENT_MISSING");
      let resolved: { agentId: string; mobile: string };
      try {
        resolved = await core.lookupAgent({ pan: query.trim().toUpperCase() }, requestId);
      } catch (error) {
        if (error instanceof ApplicationError && error.status === 404) return [];
        throw error;
      }
      return (await repository.findByIdOrMobile(resolved.agentId, resolved.mobile)).map(mask);
    },
    async detail(id: string) {
      const { row, services, exemption } = await repository.detail(id);
      return {
        id: row.id,
        agentCode: row.agentCode.toString(),
        mobile: row.mobile,
        name: row.name,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        password: {
          locked: row.lockedUntil !== null && row.lockedUntil > new Date(),
          lockedUntil: row.lockedUntil?.toISOString() ?? null,
          mustChange: row.mustChange,
          temporaryExpiresAt: row.temporaryExpiresAt?.toISOString() ?? null,
        },
        pin: { set: row.pinSet, locked: row.pinLocked },
        tpin: {
          set: row.tpinSet,
          locked: row.tpinLocked,
          changedAt: row.tpinChangedAt?.toISOString() ?? null,
        },
        moneyBlockedUntil: row.moneyBlockedUntil?.toISOString() ?? null,
        proofs: { pan: row.pan, dob: row.dob },
        entitlements: services,
        integrityExemption: exemption && {
          id: exemption.id,
          reason: exemption.reason,
          grantedByEmail: exemption.grantedByEmail,
          expiresAt: exemption.expiresAt?.toISOString() ?? null,
          createdAt: exemption.createdAt.toISOString(),
        },
      };
    },
    async grantIntegrityExemption(
      context: AuditContext,
      id: string,
      input: { reason: string; expiresAt?: string },
    ) {
      const verb = "integrity_exemption_grant" as const;
      const created = await repository.grantIntegrityExemption(context, id, {
        reason: input.reason,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
        verb,
      });
      return {
        id: created.id,
        reason: created.reason,
        grantedByEmail: created.grantedByEmail,
        expiresAt: created.expiresAt?.toISOString() ?? null,
        createdAt: created.createdAt.toISOString(),
      };
    },
    async revokeIntegrityExemption(context: AuditContext, id: string, reason: string) {
      const verb = "integrity_exemption_revoke" as const;
      return repository.revokeIntegrityExemption(context, id, reason, verb);
    },
    async listMoneySubmissions(agentId: string) {
      const rows = await repository.listMoneySubmissions(agentId);
      return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
    },
    async getMoneySubmission(id: string) {
      const row = await repository.getMoneySubmission(id);
      return { ...row, createdAt: row.createdAt.toISOString() };
    },
    async create(
      context: AuditContext,
      values: { mobile: string; email?: string; name: string; entitlements?: string[] },
    ) {
      const { temporaryPassword, passwordHash, temporaryExpiresAt } =
        await createTemporaryCredential(config.TEMP_CREDENTIAL_TTL_HOURS);
      const { agent, outboxId, emailMasked, smsMasked } = await repository.create(
        context,
        {
          mobile: values.mobile,
          email: values.email,
          name: values.name,
          temporaryPassword,
          passwordHash,
          temporaryExpiresAt,
          services: values.entitlements ?? [],
        },
        sealer,
      );
      const result = await dispatchOutbox(outboxId, {
        hasEmail: Boolean(emailMasked),
        hasMobile: Boolean(smsMasked),
      });
      return {
        agent: mask(agent),
        delivery: { ...result, emailMasked, smsMasked },
      };
    },
    activate(context: AuditContext, id: string) {
      return repository.mutate(context, id, "activate", async (tx, agent, credential) => {
        if (agent.status === "active") return;
        if (agent.status !== "approved")
          throw new ApplicationError(
            409,
            "INVALID_AGENT_STATUS",
            "Agent must be approved",
            undefined,
            { reason: "STAFF_AGENT_ACTIVATION_APPROVAL_MISSING" },
          );
        await tx
          .update(agents)
          .set({ status: "active", updatedAt: new Date() })
          .where(eq(agents.id, id));
        await updateCredential(tx, id, { generation: credential.generation + 1 });
      });
    },
    entitlements(context: AuditContext, id: string, services: string[]) {
      return repository.mutate(
        context,
        id,
        "entitlements_replace",
        async (tx, _agent, credential) => {
          await replaceEntitlements(tx, id, services);
          await updateCredential(tx, id, { generation: credential.generation + 1 });
        },
      );
    },
    proofs(context: AuditContext, id: string, values: { pan?: string; dob?: string }) {
      return repository.mutate(context, id, "proofs_write", async (tx) => {
        await createProofRepository(tx, config).writeProofs(id, values);
      });
    },
    resetFactor(context: AuditContext, id: string, factor: "pin" | "tpin") {
      return repository.mutate(context, id, `${factor}_reset`, async (tx, _agent, credential) => {
        await updateCredential(tx, id, {
          generation: credential.generation + 1,
          ...(factor === "pin"
            ? { pinHash: null, pinFailedCount: 0, pinFailedDay: null, pinLockedAt: null }
            : // Keep the prior change timestamp so BFF treats setup as a replacement.
              { tpinHash: null, tpinFailedCount: 0, tpinFailedDay: null, tpinLockedAt: null }),
        });
      });
    },
    async resetPassword(context: AuditContext, id: string) {
      const { temporaryPassword, passwordHash, temporaryExpiresAt } =
        await createTemporaryCredential(config.TEMP_CREDENTIAL_TTL_HOURS);
      let queued:
        { outboxId: string; emailMasked: string | null; smsMasked: string | null } | undefined;
      await repository.mutate(context, id, "password_reset", async (tx, agent, credential) => {
        const emailEnc = await repository.findProfileEmailEnc(tx, id);
        const email = emailEnc ? sealer.unseal(emailEnc) : null;
        await updateCredential(tx, id, {
          passwordHash,
          generation: credential.generation + 1,
          mustChange: true,
          temporaryExpiresAt,
          failedCount: 0,
          lockedUntil: null,
          changedAt: new Date(),
        });
        queued = await queueTempPasswordOutbox(tx, sealer, {
          recipientType: "agent",
          recipientId: id,
          temporaryPassword,
          expiresAt: temporaryExpiresAt,
          email,
          mobile: agent.mobile,
        });
      });
      const result = await dispatchOutbox(queued!.outboxId, {
        hasEmail: Boolean(queued!.emailMasked),
        hasMobile: Boolean(queued!.smsMasked),
      });
      return {
        delivery: {
          ...result,
          emailMasked: queued!.emailMasked,
          smsMasked: queued!.smsMasked,
        },
      };
    },
    clearCooldown(context: AuditContext, id: string) {
      return repository.mutate(context, id, "money_cooldown_clear", async (tx) => {
        await updateCredential(tx, id, { moneyBlockedUntil: null });
      });
    },
    suspend(context: AuditContext, id: string, reason: string) {
      return repository.mutate(
        context,
        id,
        "suspend",
        async (tx, agent, credential) => {
          if (agent.status !== "active")
            throw new ApplicationError(
              409,
              "INVALID_AGENT_STATUS",
              "Agent must be active",
              undefined,
              { reason: "STAFF_AGENT_SUSPEND_NOT_ACTIVE" },
            );
          const now = new Date();
          await tx
            .update(agents)
            .set({ status: "suspended", updatedAt: now })
            .where(eq(agents.id, id));
          await updateCredential(tx, id, { generation: credential.generation + 1 });
          await tx
            .update(appRefreshTokens)
            .set({ status: "revoked", revokedReason: "admin", revokedAt: now })
            .where(and(eq(appRefreshTokens.agentId, id), ne(appRefreshTokens.status, "revoked")));
        },
        reason,
      );
    },
    restore(context: AuditContext, id: string, reason: string) {
      return repository.mutate(
        context,
        id,
        "restore",
        async (tx, agent) => {
          if (agent.status !== "suspended")
            throw new ApplicationError(
              409,
              "INVALID_AGENT_STATUS",
              "Agent must be suspended",
              undefined,
              { reason: "STAFF_AGENT_RESTORE_NOT_SUSPENDED" },
            );
          await tx
            .update(agents)
            .set({ status: "active", updatedAt: new Date() })
            .where(eq(agents.id, id));
        },
        reason,
      );
    },
  };
}
