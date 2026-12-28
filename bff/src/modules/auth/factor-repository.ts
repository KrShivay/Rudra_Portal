import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import type { Config } from "../../platform/config.js";
import {
  agents,
  agentCredentials,
  authSettings,
  devices,
  idempotencyKeys,
  pushTokens,
  termsAcceptances,
} from "../../platform/db-schema.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { dummyPasswordHash, hashPassword, verifyPassword } from "@rd/server-kit/password";
import { passwordProblem } from "@rd/server-kit/password-policy";

import { ApplicationError } from "../../platform/errors.js";
import type { revokeAppAccessAfterRecovery } from "../app-auth/repository.js";
import { absentAgentId } from "./proofs.js";
import { passwordFailure } from "./repository.js";

export type FactorKind = "pin" | "tpin";
export type FactorResult =
  | { status: "ok" }
  | { status: "locked"; justLocked?: boolean }
  | { status: "unset" }
  | { status: "stale" }
  | { status: "invalid"; attemptsLeft: number };
export type SetupResult =
  | { status: "ok"; generation: number; tpinReplaced?: boolean }
  | { status: "already_set" }
  | { status: "same_as_other" }
  | { status: "stale" };

// India has no DST, so the IST day is a fixed +05:30 shift of the UTC instant.
export const istDay = (at: Date) => new Date(at.getTime() + 19_800_000).toISOString().slice(0, 10);

export function createFactorRepository(
  database: Database,
  config: Config,
  clock: () => Date = () => new Date(),
  revokeAppAccess?: typeof revokeAppAccessAfterRecovery,
) {
  const field = (kind: FactorKind, row: typeof agentCredentials.$inferSelect) =>
    kind === "pin"
      ? {
          hash: row.pinHash,
          count: row.pinFailedCount,
          day: row.pinFailedDay,
          lockedAt: row.pinLockedAt,
        }
      : {
          hash: row.tpinHash,
          count: row.tpinFailedCount,
          day: row.tpinFailedDay,
          lockedAt: row.tpinLockedAt,
        };
  const state = (
    kind: FactorKind,
    set: { count: number; day: string | null; lockedAt: Date | null },
  ) =>
    kind === "pin"
      ? { pinFailedCount: set.count, pinFailedDay: set.day, pinLockedAt: set.lockedAt }
      : { tpinFailedCount: set.count, tpinFailedDay: set.day, tpinLockedAt: set.lockedAt };
  type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];
  type Credentials = typeof agentCredentials.$inferSelect;
  async function readCredential(agentId: string) {
    const [row] = await database.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, agentId));
    return row;
  }
  async function lockCredential(tx: Tx, agentId: string) {
    const [row] = await tx
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, agentId))
      .for("update");
    return row;
  }
  async function verifyLocked(
    tx: Tx,
    kind: FactorKind,
    row: Credentials | undefined,
    checkedHash: string | null,
    valid: boolean,
    generation: number,
  ): Promise<FactorResult> {
    // Only use a verification result for the same credential. Counters come from the locked row.
    if (!row || row.generation !== generation) return { status: "stale" };
    const current = field(kind, row);
    if (current.hash !== checkedHash) return { status: "stale" };
    if (current.lockedAt) return { status: "locked" };
    if (!current.hash) return { status: "unset" };
    if (valid) return { status: "ok" };
    const at = clock(),
      today = istDay(at);
    const count = (current.day === today ? current.count : 0) + 1;
    const locked = count >= config.FACTOR_DAILY_LOCK_THRESHOLD;
    await tx
      .update(agentCredentials)
      .set(state(kind, { count, day: today, lockedAt: locked ? at : null }))
      .where(eq(agentCredentials.agentId, row.agentId));
    return locked
      ? { status: "locked", justLocked: true }
      : { status: "invalid", attemptsLeft: config.FACTOR_DAILY_LOCK_THRESHOLD - count };
  }
  function otherHash(kind: FactorKind, row: Credentials | undefined) {
    return row ? field(kind === "pin" ? "tpin" : "pin", row).hash : null;
  }
  async function matchesOther(hash: string | null, value: string) {
    return !!hash && (await verifyPassword(hash, value));
  }
  async function clearPushTokens(tx: Tx, agentId: string) {
    await tx.delete(pushTokens).where(eq(pushTokens.agentId, agentId));
  }
  async function writeFactor(
    tx: Tx,
    kind: FactorKind,
    row: Credentials,
    encoded: string,
  ): Promise<Extract<SetupResult, { status: "ok" }>> {
    const at = clock();
    const generation = row.generation + 1;
    const tpinReplaced = kind === "tpin" && !!(row.tpinHash || row.tpinChangedAt);
    await tx
      .update(agentCredentials)
      .set({
        ...(kind === "pin"
          ? { pinHash: encoded }
          : {
              tpinHash: encoded,
              tpinChangedAt: at,
              ...(tpinReplaced
                ? {
                    moneyBlockedUntil: new Date(
                      at.getTime() + config.MONEY_COOLDOWN_SECONDS * 1000,
                    ),
                  }
                : {}),
            }),
        ...state(kind, { count: 0, day: null, lockedAt: null }),
        changedAt: at,
        generation,
      })
      .where(eq(agentCredentials.agentId, row.agentId));
    return { status: "ok", generation, tpinReplaced };
  }
  return {
    async recordLoginDevice(agentId: string, deviceId: string | undefined) {
      return database.db.transaction(async (tx) => {
        await tx.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId)).for("update");
        const known = await tx
          .select({ id: devices.id })
          .from(devices)
          .where(eq(devices.agentId, agentId));
        if (deviceId)
          await tx
            .insert(devices)
            .values({ id: deviceId, agentId, label: "web" })
            .onConflictDoNothing();
        return known.length > 0 && !known.some(({ id }) => id === deviceId);
      });
    },
    async identity(agentId: string) {
      const [row] = await database.db
        .select({
          mobile: agents.mobile,
          name: agents.name,
          generation: agentCredentials.generation,
          hasPin: sql<boolean>`${agentCredentials.pinHash} is not null`,
          pinLocked: sql<boolean>`${agentCredentials.pinLockedAt} is not null`,
          hasTpin: sql<boolean>`${agentCredentials.tpinHash} is not null`,
          tpinLocked: sql<boolean>`${agentCredentials.tpinLockedAt} is not null`,
        })
        .from(agents)
        .innerJoin(agentCredentials, eq(agentCredentials.agentId, agents.id))
        .where(and(eq(agents.id, agentId), eq(agents.status, "active")));
      return row ?? null;
    },
    async findMobile(mobile: string) {
      const [row] = await database.db
        .select({
          id: agents.id,
          generation: agentCredentials.generation,
          hasPin: sql<boolean>`${agentCredentials.pinHash} is not null`,
        })
        .from(agents)
        .innerJoin(agentCredentials, eq(agentCredentials.agentId, agents.id))
        .where(and(eq(agents.mobile, mobile), eq(agents.status, "active")));
      return row ?? null;
    },
    // Counting check: only failures after the password step reach this. A correct entry does
    // not reset the day's count; the day rolls over at IST midnight.
    async verifyFactor(
      kind: FactorKind,
      agentId: string,
      secret: string,
      generation: number,
      moneySubmit = false,
    ): Promise<FactorResult> {
      const snapshot = await readCredential(agentId);
      const hash = snapshot ? field(kind, snapshot).hash : null;
      const valid = await verifyPassword(hash ?? (await dummyPasswordHash), secret);
      return database.db.transaction(async (tx) => {
        const row = await lockCredential(tx, agentId);
        if (moneySubmit && row?.generation === generation && row.passwordResetAt) {
          const [settings] = await tx.select().from(authSettings).where(eq(authSettings.id, 1));
          const minutes =
            settings?.passwordResetCoolOffMinutes ?? config.PASSWORD_RESET_COOL_OFF_MINUTES;
          const until = new Date(row.passwordResetAt.getTime() + minutes * 60_000);
          if (minutes > 0 && until > clock())
            throw new ApplicationError(
              403,
              "PASSWORD_RESET_COOL_OFF",
              "Payments temporarily blocked",
              {
                reason: "AUTH_PASSWORD_RESET_COOL_OFF_ACTIVE",
                moneyBlockedUntil: until.toISOString(),
              },
            );
        }
        return verifyLocked(tx, kind, row, hash, valid, generation);
      });
    },
    async checkFactor(
      kind: FactorKind,
      agentId: string | null,
      secret: string,
      generation: number,
    ) {
      const [row] = await database.db
        .select()
        .from(agentCredentials)
        .where(eq(agentCredentials.agentId, agentId ?? absentAgentId));
      const factor = agentId && row ? field(kind, row) : null;
      const matches = await verifyPassword(factor?.hash ?? (await dummyPasswordHash), secret);
      const eligible = !!factor?.hash && row?.generation === generation;
      return { valid: eligible && matches && !factor?.lockedAt, wrong: eligible && !matches };
    },
    async pinMatchesTpin(agentId: string, value: string, generation: number) {
      const [row] = await database.db
        .select()
        .from(agentCredentials)
        .where(eq(agentCredentials.agentId, agentId));
      return (
        !!row && row.generation === generation && (await matchesOther(otherHash("pin", row), value))
      );
    },
    async setFactor(
      kind: FactorKind,
      agentId: string,
      value: string,
      generation: number,
    ): Promise<SetupResult> {
      const encoded = await hashPassword(value);
      const checkedOtherHash = otherHash(kind, await readCredential(agentId));
      const sameAsOther = await matchesOther(checkedOtherHash, value);
      return database.db.transaction(async (tx) => {
        const row = await lockCredential(tx, agentId);
        if (!row || row.generation !== generation) return { status: "stale" };
        if (field(kind, row).hash) return { status: "already_set" };
        if (otherHash(kind, row) !== checkedOtherHash) return { status: "stale" };
        if (sameAsOther) return { status: "same_as_other" };
        const result = await writeFactor(tx, kind, row, encoded);
        if (result.tpinReplaced) await clearPushTokens(tx, agentId);
        return result;
      });
    },
    async changeFactor(
      kind: FactorKind,
      agentId: string,
      value: string,
      generation: number,
      currentPin?: string,
    ): Promise<
      Exclude<SetupResult, { status: "already_set" }> | Exclude<FactorResult, { status: "ok" }>
    > {
      const encoded = await hashPassword(value);
      const snapshot = await readCredential(agentId);
      const hash = snapshot ? field(kind, snapshot).hash : null;
      const valid =
        currentPin === undefined || (!!hash && (await verifyPassword(hash, currentPin)));
      const checkedOtherHash = otherHash(kind, snapshot);
      const sameAsOther = valid && (await matchesOther(checkedOtherHash, value));
      return database.db.transaction(async (tx) => {
        const row = await lockCredential(tx, agentId);
        if (!row || row.generation !== generation) return { status: "stale" };
        const factor = field(kind, row);
        if (factor.lockedAt) return { status: "locked" };
        if (!factor.hash) return { status: "unset" };
        if (currentPin !== undefined) {
          const result = await verifyLocked(tx, kind, row, hash, valid, generation);
          if (result.status !== "ok") return result;
        }
        if (otherHash(kind, row) !== checkedOtherHash) return { status: "stale" };
        if (sameAsOther) return { status: "same_as_other" };
        return writeFactor(tx, kind, row, encoded);
      });
    },
    async changePassword(
      agentId: string,
      current: string,
      value: string,
      generation: number,
      identity: { mobile: string; name: string },
    ) {
      const passwordHash =
        passwordProblem(value, identity) === null ? await hashPassword(value) : null;
      const snapshot = await readCredential(agentId);
      if (snapshot?.generation !== generation) return { status: "stale" } as const;
      const valid = await verifyPassword(snapshot.passwordHash, current);
      return database.db.transaction(async (tx) => {
        const row = await lockCredential(tx, agentId);
        if (!row || row.generation !== generation || row.passwordHash !== snapshot.passwordHash)
          return { status: "stale" } as const;
        const at = clock();
        if (row.lockedUntil && row.lockedUntil > at)
          return { status: "invalid", wrong: !valid, justLocked: false } as const;
        if (!valid) {
          const failure = passwordFailure(config, row, at);
          await tx
            .update(agentCredentials)
            .set(failure)
            .where(eq(agentCredentials.agentId, agentId));
          return { status: "invalid", wrong: true, justLocked: !!failure.lockedUntil } as const;
        }
        if (passwordHash === null) return { status: "weak" } as const;
        const next = generation + 1;
        await tx
          .update(agentCredentials)
          .set({
            passwordHash,
            mustChange: false,
            temporaryExpiresAt: null,
            failedCount: 0,
            lockedUntil: null,
            generation: next,
            changedAt: at,
          })
          .where(eq(agentCredentials.agentId, agentId));
        return { status: "ok", generation: next } as const;
      });
    },
    async reset(
      agentId: string,
      kind: "password" | "pin",
      secret: string,
      generation: number,
      proofFactor?: FactorKind,
    ) {
      const encoded = await hashPassword(secret);
      const checkedOtherHash =
        kind === "pin" ? otherHash(kind, await readCredential(agentId)) : null;
      const sameAsOther = await matchesOther(checkedOtherHash, secret);
      return database.db.transaction(async (tx) => {
        if (kind === "password") {
          const [agent] = await tx
            .select({ status: agents.status })
            .from(agents)
            .where(eq(agents.id, agentId))
            .for("update");
          if (agent?.status !== "active") return false;
        }
        const row = await lockCredential(tx, agentId);
        if (!row || row.generation !== generation) return false;
        if (kind === "pin") {
          if (row.pinLockedAt || otherHash(kind, row) !== checkedOtherHash || sameAsOther)
            return false;
          await writeFactor(tx, kind, row, encoded);
        } else {
          if (proofFactor === "tpin" && row.tpinLockedAt) return { tpinLocked: true } as const;
          const at = clock();
          await tx
            .update(agentCredentials)
            .set({
              passwordHash: encoded,
              mustChange: false,
              temporaryExpiresAt: null,
              failedCount: 0,
              lockedUntil: null,
              generation: generation + 1,
              passwordResetAt: at,
              changedAt: at,
            })
            .where(eq(agentCredentials.agentId, agentId));
          await revokeAppAccess?.(tx, agentId, at);
        }
        const destinations = await tx
          .delete(pushTokens)
          .where(eq(pushTokens.agentId, agentId))
          .returning({ token: pushTokens.token, platform: pushTokens.platform });
        return { status: "ok", destinations } as const;
      });
    },
    async hasTermsOrExistingIdempotency(
      agentId: string,
      idempotencyKey: string,
      termsVersion: string,
    ): Promise<boolean> {
      const normalized = normalizeIdempotencyKey(idempotencyKey);
      const keys = normalized === idempotencyKey ? [idempotencyKey] : [idempotencyKey, normalized];
      const [existing] = await database.db
        .select({ key: idempotencyKeys.key })
        .from(idempotencyKeys)
        .where(and(eq(idempotencyKeys.agentId, agentId), inArray(idempotencyKeys.key, keys)))
        .limit(1);
      if (existing) return true;
      const [accepted] = await database.db
        .select({ document: termsAcceptances.document })
        .from(termsAcceptances)
        .where(
          and(
            eq(termsAcceptances.agentId, agentId),
            eq(termsAcceptances.document, "terms"),
            eq(termsAcceptances.version, termsVersion),
          ),
        )
        .limit(1);
      return Boolean(accepted);
    },
  };
}
export type FactorRepository = ReturnType<typeof createFactorRepository>;
