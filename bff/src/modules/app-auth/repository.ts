import { ApplicationError } from "../../platform/errors.js";
import { saveSessionGeo } from "../../platform/session-geo.js";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, ne, sql } from "drizzle-orm";
import { dummyPasswordHash, hashPassword, verifyPassword } from "@rd/server-kit/password";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import {
  agentCredentials,
  agents,
  appAuthSettings,
  appDevices,
  appPins,
  appRefreshTokens,
} from "../../platform/db-schema.js";
import { sessionExpired } from "./crypto.js";
import { istDay } from "../auth/factor-repository.js";

export type AppSession = {
  agentId: string;
  deviceId: string;
  familyId: string;
  generation: number;
};
export type AppAccess = AppSession;
type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];
type Device = typeof appDevices.$inferSelect;
type Refresh = typeof appRefreshTokens.$inferSelect;
type DeviceInput = Pick<Device, "installId" | "publicKey" | "model" | "appVersion">;
type NewDevice = DeviceInput & Pick<AppAccess, "agentId" | "generation">;

async function revokeTokens(tx: Tx, filter: ReturnType<typeof eq>, reason: string, now: Date) {
  await tx
    .update(appRefreshTokens)
    .set({ status: "revoked", revokedReason: reason, revokedAt: now })
    .where(and(filter, ne(appRefreshTokens.status, "revoked")));
}

async function lockAgent(tx: Tx, agentId: string) {
  const [agent] = await tx.select().from(agents).where(eq(agents.id, agentId)).for("update");
  return agent;
}

async function revokeDevice(tx: Tx, agentId: string, deviceId: string, reason: string, now: Date) {
  await tx
    .update(appDevices)
    .set({ status: "revoked", revokedReason: reason, revokedAt: now })
    .where(
      and(
        eq(appDevices.agentId, agentId),
        eq(appDevices.id, deviceId),
        eq(appDevices.status, "active"),
      ),
    );
  await revokeTokens(
    tx,
    and(eq(appRefreshTokens.agentId, agentId), eq(appRefreshTokens.deviceId, deviceId))!,
    reason,
    now,
  );
}

export async function revokeAppDevice(
  database: Pick<Database, "db">,
  agentId: string,
  deviceId: string,
  reason: string,
) {
  await database.db.transaction(async (tx) => {
    await lockAgent(tx, agentId);
    await revokeDevice(tx, agentId, deviceId, reason, new Date());
  });
}

// The caller holds the agent and credential locks for the password reset.
export async function revokeAppAccessAfterRecovery(tx: Tx, agentId: string, now: Date) {
  const [device] = await tx
    .select({ id: appDevices.id })
    .from(appDevices)
    .where(and(eq(appDevices.agentId, agentId), eq(appDevices.status, "active")));
  if (device) await revokeDevice(tx, agentId, device.id, "password_reset", now);
  await revokeTokens(tx, eq(appRefreshTokens.agentId, agentId), "password_reset", now);
  await tx
    .update(appPins)
    .set({ status: "reset", updatedAt: now })
    .where(eq(appPins.agentId, agentId));
}

export type AppRepository = ReturnType<typeof createAppRepository>;

export function createAppRepository(db: Database["db"], config: Config, clock = () => new Date()) {
  async function activeIdentity(tx: Tx, agentId: string) {
    // Take locks in the same order as password authentication and serialize app writes per agent.
    const agent = await lockAgent(tx, agentId);
    if (agent?.status !== "active") return null;
    const [credential] = await tx
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, agentId))
      .for("update");
    return credential ? { agent, credential } : null;
  }

  async function activeDevice(tx: Tx, agentId: string, deviceId: string) {
    const identity = await activeIdentity(tx, agentId);
    if (!identity) return null;
    const [device] = await tx
      .select()
      .from(appDevices)
      .where(
        and(
          eq(appDevices.id, deviceId),
          eq(appDevices.agentId, agentId),
          eq(appDevices.status, "active"),
        ),
      );
    return device ? { ...identity, device } : null;
  }

  async function addToken(tx: Tx, app: AppAccess, tokenHash: string, now: Date, familyStart: Date) {
    const expiresAt = new Date(
      Math.min(
        now.getTime() + config.SESSION_IDLE_SECONDS * 1000,
        familyStart.getTime() + config.SESSION_ABSOLUTE_SECONDS * 1000,
      ),
    );
    await tx.insert(appRefreshTokens).values({ ...app, tokenHash, createdAt: now, expiresAt });
    await saveSessionGeo(tx, `app:${app.familyId}`, app.agentId);
    await tx.update(appDevices).set({ lastSeenAt: now }).where(eq(appDevices.id, app.deviceId));
  }

  async function issue(
    tx: Tx,
    identity: NonNullable<Awaited<ReturnType<typeof activeDevice>>>,
    tokenHash: string,
    now: Date,
  ) {
    const app: AppAccess = {
      agentId: identity.agent.id,
      deviceId: identity.device.id,
      familyId: randomUUID(),
      generation: identity.credential.generation,
    };
    await addToken(tx, app, tokenHash, now, now);
    return {
      status: "ok" as const,
      app,
      agentCode: String(identity.agent.agentCode),
      biometricOffer: !identity.device.biometricPublicKey,
    };
  }

  async function liveSession(app: AppSession) {
    const { agentId, deviceId } = app;
    const ids = { agentId, deviceId };
    const [row] = await db
      .select({
        agentStatus: agents.status,
        generation: agentCredentials.generation,
        deviceStatus: appDevices.status,
        deviceRevokedReason: appDevices.revokedReason,
        refreshStatus: appRefreshTokens.status,
        refreshGeneration: appRefreshTokens.generation,
        refreshRevokedReason: appRefreshTokens.revokedReason,
        refreshExpiresAt: appRefreshTokens.expiresAt,
        agentCode: agents.agentCode,
        name: agents.name,
        mobile: agents.mobile,
        tpinSetupRequired: agentCredentials.tpinHash,
        biometricEnabled: appDevices.biometricPublicKey,
      })
      .from(appRefreshTokens)
      .innerJoin(
        appDevices,
        and(
          eq(appDevices.id, appRefreshTokens.deviceId),
          eq(appDevices.agentId, appRefreshTokens.agentId),
        ),
      )
      .innerJoin(agents, eq(agents.id, appDevices.agentId))
      .innerJoin(agentCredentials, eq(agentCredentials.agentId, agents.id))
      .where(
        and(
          eq(appRefreshTokens.familyId, app.familyId),
          eq(appRefreshTokens.deviceId, app.deviceId),
          eq(appRefreshTokens.agentId, app.agentId),
        ),
      )
      .orderBy(desc(sql`${appRefreshTokens.status} = 'active'`), desc(appRefreshTokens.createdAt))
      .limit(1);
    if (!row) return { error: sessionExpired("APP_SESSION_IDENTITY_MISSING", ids) };
    if (row.deviceStatus !== "active") {
      const details = { ...ids, revokedReason: row.deviceRevokedReason };
      if (row.deviceRevokedReason === "single_session")
        return {
          error: new ApplicationError(
            401,
            "SESSION_REPLACED",
            "You were signed out because your account signed in on another device.",
            { reason: "APP_DEVICE_SINGLE_SESSION_REPLACED", session: details },
          ),
        };
      return row.deviceRevokedReason === "replaced"
        ? { error: sessionExpired("SESSION_REPLACED", details) }
        : { error: sessionExpired("DEVICE_REVOKED", details) };
    }
    if (row.agentStatus !== "active")
      return { error: sessionExpired("APP_SESSION_AGENT_INACTIVE", ids) };
    if (row.generation !== app.generation || row.refreshGeneration !== app.generation)
      return { error: sessionExpired("CREDENTIAL_CHANGED", ids) };
    if (row.refreshRevokedReason === "reuse")
      return { error: sessionExpired("REFRESH_REUSED", { ...ids, revokedReason: "reuse" }) };
    if (row.refreshRevokedReason === "single_session")
      return {
        error: new ApplicationError(
          401,
          "SESSION_REPLACED",
          "You were signed out because your account signed in on another device.",
          {
            reason: "APP_SESSION_SINGLE_SESSION_REPLACED",
            session: { ...ids, revokedReason: "single_session" },
          },
        ),
      };
    if (row.refreshStatus !== "active")
      return {
        error: sessionExpired("APP_REFRESH_FAMILY_INACTIVE", {
          ...ids,
          revokedReason: row.refreshRevokedReason,
        }),
      };
    if (row.refreshExpiresAt <= clock())
      return { error: sessionExpired("APP_REFRESH_FAMILY_EXPIRED", ids) };
    await saveSessionGeo(db, `app:${app.familyId}`, agentId);
    return {
      identity: {
        agentCode: String(row.agentCode),
        name: row.name,
        mobile: row.mobile,
        tpinSetupRequired: !row.tpinSetupRequired,
        biometricEnabled: !!row.biometricEnabled,
      },
    };
  }

  return {
    liveSession,
    async simBinding() {
      const [settings] = await db
        .select({ mode: appAuthSettings.simBinding })
        .from(appAuthSettings)
        .where(eq(appAuthSettings.id, 1));
      return settings?.mode ?? "off";
    },
    async device(deviceId: string) {
      const [row] = await db.select().from(appDevices).where(eq(appDevices.id, deviceId));
      return row;
    },
    async bind(input: NewDevice) {
      return db.transaction(async (tx) => {
        const identity = await activeIdentity(tx, input.agentId);
        const now = clock();
        if (
          !identity ||
          identity.credential.generation !== input.generation ||
          (identity.credential.lockedUntil && identity.credential.lockedUntil > now)
        )
          return null;
        const { credential } = identity;
        const [previous] = await tx
          .select()
          .from(appDevices)
          .where(and(eq(appDevices.agentId, input.agentId), eq(appDevices.status, "active")));
        if (previous) await revokeDevice(tx, input.agentId, previous.id, "replaced", now);
        const [pin] = await tx.select().from(appPins).where(eq(appPins.agentId, input.agentId));
        // A full sign-in on the bound installation is the forgot-PIN flow.
        const reset =
          pin?.status === "active" && (previous?.installId === input.installId || !!pin.lockedAt);
        if (reset)
          await tx
            .update(appPins)
            .set({ status: "reset", updatedAt: now })
            .where(eq(appPins.agentId, input.agentId));
        const { agentId, installId, publicKey, model, appVersion } = input;
        const [bound] = await tx
          .insert(appDevices)
          .values({
            agentId,
            installId,
            publicKey,
            model,
            appVersion,
            boundAt: now,
            lastSeenAt: now,
          })
          .returning({ deviceId: appDevices.id });
        await tx
          .update(agentCredentials)
          .set({ failedCount: 0, lockedUntil: null })
          .where(eq(agentCredentials.agentId, input.agentId));
        return {
          deviceId: bound!.deviceId,
          pin: !reset && pin?.status === "active" ? ("verify" as const) : ("setup" as const),
          tpinSetupRequired: !credential.tpinHash,
        };
      });
    },
    async revokeActiveAppTokens(agentId: string) {
      return db.transaction(async (tx) => {
        await lockAgent(tx, agentId);
        const now = clock();
        const revoked = await tx
          .update(appRefreshTokens)
          .set({ status: "revoked", revokedReason: "single_session", revokedAt: now })
          .where(and(eq(appRefreshTokens.agentId, agentId), eq(appRefreshTokens.status, "active")))
          .returning({ familyId: appRefreshTokens.familyId });
        return new Set(revoked.map((r) => r.familyId)).size;
      });
    },
    async setupPin(
      app: Pick<AppAccess, "agentId" | "deviceId" | "generation">,
      pin: string,
      tokenHash: string,
      options?: { revokeOtherTokens?: boolean },
    ) {
      const pinHash = await hashPassword(pin);
      return db.transaction(async (tx) => {
        const identity = await activeDevice(tx, app.agentId, app.deviceId);
        if (!identity || identity.credential.generation !== app.generation)
          return { status: "stale" as const };
        const [current] = await tx.select().from(appPins).where(eq(appPins.agentId, app.agentId));
        if (current?.status === "active") return { status: "stale" as const };
        const tpin = identity.credential.tpinHash;
        if (tpin && (await verifyPassword(tpin, pin))) return { status: "same" as const };
        const now = clock();
        const next = {
          pinHash,
          status: "active" as const,
          lockedAt: null,
          failedCount: 0,
          failedDay: null,
          generation: (current?.generation ?? 0) + 1,
          updatedAt: now,
        };
        await tx
          .insert(appPins)
          .values({ agentId: app.agentId, ...next })
          .onConflictDoUpdate({ target: appPins.agentId, set: next });
        let revokedFamilies = 0;
        if (options?.revokeOtherTokens) {
          const revoked = await tx
            .update(appRefreshTokens)
            .set({ status: "revoked", revokedReason: "single_session", revokedAt: now })
            .where(
              and(eq(appRefreshTokens.agentId, app.agentId), eq(appRefreshTokens.status, "active")),
            )
            .returning({ familyId: appRefreshTokens.familyId });
          revokedFamilies = new Set(revoked.map((r) => r.familyId)).size;
        }
        const issued = await issue(tx, identity, tokenHash, now);
        return { ...issued, revokedFamilies };
      });
    },
    async unlock(
      device: Device,
      input: { pin: string } | { biometricKey: string },
      tokenHash: string,
      options?: { revokeOtherTokens?: boolean },
    ) {
      const [snapshot] =
        "pin" in input
          ? await db.select().from(appPins).where(eq(appPins.agentId, device.agentId))
          : [];
      const valid =
        "pin" in input &&
        (await verifyPassword(snapshot?.pinHash ?? (await dummyPasswordHash), input.pin));
      return db.transaction(async (tx) => {
        const identity = await activeDevice(tx, device.agentId, device.id);
        if (!identity) return { status: "stale" as const };
        const [current] = await tx
          .select()
          .from(appPins)
          .where(eq(appPins.agentId, device.agentId));
        if (!current || current.status !== "active") return { status: "stale" as const };
        if (current.lockedAt) return { status: "locked" as const, justLocked: false };
        const now = clock();
        if ("biometricKey" in input) {
          if (identity.device.biometricPublicKey !== input.biometricKey)
            return { status: "biometric_stale" as const };
        } else {
          if (current.generation !== snapshot?.generation) return { status: "stale" as const };
          if (!valid) {
            const today = istDay(now);
            const count = (current.failedDay === today ? current.failedCount : 0) + 1;
            const attemptsLeft = config.FACTOR_DAILY_LOCK_THRESHOLD - count;
            await tx
              .update(appPins)
              .set({
                failedDay: today,
                failedCount: count,
                lockedAt: attemptsLeft <= 0 ? now : null,
                updatedAt: now,
              })
              .where(eq(appPins.agentId, device.agentId));
            return attemptsLeft <= 0
              ? { status: "locked" as const, justLocked: true }
              : { status: "invalid" as const, attemptsLeft };
          }
        }
        let revokedFamilies = 0;
        if (options?.revokeOtherTokens) {
          const revoked = await tx
            .update(appRefreshTokens)
            .set({ status: "revoked", revokedReason: "single_session", revokedAt: now })
            .where(
              and(
                eq(appRefreshTokens.agentId, device.agentId),
                eq(appRefreshTokens.status, "active"),
              ),
            )
            .returning({ familyId: appRefreshTokens.familyId });
          revokedFamilies = new Set(revoked.map((r) => r.familyId)).size;
        }
        const issued = await issue(tx, identity, tokenHash, now);
        return { ...issued, revokedFamilies };
      });
    },
    async findRefresh(tokenHash: string) {
      const [row] = await db
        .select()
        .from(appRefreshTokens)
        .where(eq(appRefreshTokens.tokenHash, tokenHash));
      return row;
    },
    async rotate(prior: Refresh, tokenHash: string | undefined) {
      return db.transaction(async (tx) => {
        const identity = await activeDevice(tx, prior.agentId, prior.deviceId);
        if (!identity) return { status: "stale" as const };
        if (identity.credential.generation !== prior.generation)
          return { status: "credentials_changed" as const };
        const [current] = await tx
          .select()
          .from(appRefreshTokens)
          .where(eq(appRefreshTokens.id, prior.id));
        const now = clock();
        if (current?.status === "rotated") {
          await revokeTokens(tx, eq(appRefreshTokens.familyId, prior.familyId), "reuse", now);
          return { status: "reuse" as const };
        }
        if (!tokenHash || current?.status !== "active") return { status: "stale" as const };
        if (current.expiresAt <= now) return { status: "expired" as const };
        const [first] = await tx
          .select({ createdAt: appRefreshTokens.createdAt })
          .from(appRefreshTokens)
          .where(eq(appRefreshTokens.familyId, prior.familyId))
          .orderBy(asc(appRefreshTokens.createdAt))
          .limit(1);
        const app: AppAccess = {
          agentId: prior.agentId,
          deviceId: prior.deviceId,
          familyId: prior.familyId,
          generation: prior.generation,
        };
        // An active token's expiry already includes the absolute expiry of the family.
        await tx
          .update(appRefreshTokens)
          .set({ status: "rotated", rotatedAt: now })
          .where(eq(appRefreshTokens.id, current.id));
        await addToken(tx, app, tokenHash, now, first!.createdAt);
        return {
          status: "ok" as const,
          app,
          agentCode: String(identity.agent.agentCode),
          biometricOffer: !identity.device.biometricPublicKey,
        };
      });
    },
    async rotateSession(app: AppSession, newGeneration: number, tokenHash: string) {
      return db.transaction(async (tx) => {
        const identity = await activeDevice(tx, app.agentId, app.deviceId);
        if (!identity || identity.credential.generation !== newGeneration)
          return { status: "stale" as const };
        const [current] = await tx
          .select()
          .from(appRefreshTokens)
          .where(
            and(
              eq(appRefreshTokens.familyId, app.familyId),
              eq(appRefreshTokens.deviceId, app.deviceId),
              eq(appRefreshTokens.agentId, app.agentId),
              eq(appRefreshTokens.status, "active"),
              eq(appRefreshTokens.generation, app.generation),
            ),
          )
          .orderBy(desc(appRefreshTokens.createdAt))
          .limit(1);
        const now = clock();
        if (!current || current.expiresAt <= now) return { status: "stale" as const };
        const [first] = await tx
          .select({ createdAt: appRefreshTokens.createdAt })
          .from(appRefreshTokens)
          .where(eq(appRefreshTokens.familyId, app.familyId))
          .orderBy(asc(appRefreshTokens.createdAt))
          .limit(1);
        const nextApp: AppAccess = {
          agentId: app.agentId,
          deviceId: app.deviceId,
          familyId: app.familyId,
          generation: newGeneration,
        };
        await tx
          .update(appRefreshTokens)
          .set({ status: "rotated", rotatedAt: now })
          .where(eq(appRefreshTokens.id, current.id));
        await addToken(tx, nextApp, tokenHash, now, first!.createdAt);
        return {
          status: "ok" as const,
          app: nextApp,
          agentCode: String(identity.agent.agentCode),
          biometricOffer: !identity.device.biometricPublicKey,
        };
      });
    },
    async revokeFamily(app: AppSession) {
      await db.transaction(async (tx) => {
        await lockAgent(tx, app.agentId);
        await revokeTokens(
          tx,
          and(
            eq(appRefreshTokens.familyId, app.familyId),
            eq(appRefreshTokens.agentId, app.agentId),
          )!,
          "logout",
          clock(),
        );
      });
    },
    async biometric(app: AppSession, publicKey: string | null) {
      return db.transaction(async (tx) => {
        const identity = await activeDevice(tx, app.agentId, app.deviceId);
        if (!identity) return false;
        const [active] = await tx
          .select({ id: appRefreshTokens.id })
          .from(appRefreshTokens)
          .where(
            and(
              eq(appRefreshTokens.familyId, app.familyId),
              eq(appRefreshTokens.deviceId, app.deviceId),
              eq(appRefreshTokens.status, "active"),
              gt(appRefreshTokens.expiresAt, clock()),
              eq(appRefreshTokens.generation, identity.credential.generation),
            ),
          );
        if (!active) return false;
        await tx
          .update(appDevices)
          .set({ biometricPublicKey: publicKey })
          .where(eq(appDevices.id, app.deviceId));
        return true;
      });
    },
  };
}
