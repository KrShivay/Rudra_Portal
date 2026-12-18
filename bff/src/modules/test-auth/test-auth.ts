import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { and, eq, inArray, isNotNull, like, notExists, sql } from "drizzle-orm";
import type { Redis } from "ioredis";
import { z } from "zod";
import { simulatorControlPaths } from "../../core/contract/simulator-control.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { startupDiagnostic } from "../../platform/logger.js";
import { redisPrefix } from "../../platform/redis.js";
import { createSessionStore } from "../../platform/session.js";
import {
  agents,
  agentCredentials,
  creditAccounts,
  creditRequests,
  creditSlips,
  entitlements,
  testAgents,
} from "../../platform/db-schema.js";
import { createProofRepository, fixtureProofs } from "../auth/proofs.js";
import { hashPassword } from "@rd/server-kit/password";
import type { SmsSender } from "../auth/otp.js";
import { SmsDeliveryError } from "../notifications/sms-delivery.js";
import type { EmailOtpSender } from "../onboarding/auth.js";

// Host-level opt-in: a copied env file alone cannot enable test auth on another server.
export const TEST_AUTH_HOST_MARKER = process.env.TEST_AUTH_HOST_MARKER || "/etc/rudra-test-auth";
export const challengeIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Messages contain no secrets or infrastructure details and are safe to print.
export class TestAuthError extends Error {
  name = "TestAuthError";
}
export const testAuthDiagnostic = (error: unknown) =>
  error instanceof TestAuthError ? error.message : startupDiagnostic(error);
const sha = (value: string) => createHash("sha256").update(value).digest("hex");

export function assertTestAuth(config: Config) {
  if (!config.TEST_AUTH_ENABLED || config.DEPLOY_ENV !== "test")
    throw new TestAuthError("Test auth requires DEPLOY_ENV=test and TEST_AUTH_ENABLED=true");
}
export function assertTestAuthHost(config: Config, exists = existsSync) {
  if (
    config.TEST_AUTH_ENABLED &&
    config.NODE_ENV === "production" &&
    !exists(TEST_AUTH_HOST_MARKER)
  )
    throw new TestAuthError(`Test auth requires the host marker ${TEST_AUTH_HOST_MARKER}`);
}

export function createTestInbox(redis: Redis, ttlSeconds: number) {
  const index = (mobile: string) => `test-sms:index:${sha(mobile)}`;
  return {
    async deliver(mobile: string, challengeId: string, code: string) {
      if (!challengeIdPattern.test(challengeId)) throw new TestAuthError("Invalid challenge ID");
      await redis
        .multi()
        .set(`test-sms:${challengeId}`, code, "EX", ttlSeconds)
        .sadd(index(mobile), challengeId)
        .expire(index(mobile), ttlSeconds)
        .exec();
    },
    // Single consumption: a second read returns null.
    async take(challengeId: string) {
      if (!challengeIdPattern.test(challengeId)) return null;
      return redis.getdel(`test-sms:${challengeId}`);
    },
    async clear(mobile: string) {
      const ids = await redis.smembers(index(mobile));
      await redis.del(index(mobile), ...ids.map((id) => `test-sms:${id}`));
    },
  };
}

export function createFixtureLookup(database: Database) {
  return async (mobile: string) => {
    const [row] = await database.db
      .select({ agentId: testAgents.agentId })
      .from(testAgents)
      .innerJoin(agents, eq(agents.id, testAgents.agentId))
      .where(eq(agents.mobile, mobile))
      .limit(1);
    return !!row;
  };
}

export function testInboxSender(
  inbox: ReturnType<typeof createTestInbox>,
  isFixtureMobile: (mobile: string) => Promise<boolean>,
): SmsSender {
  return {
    available: () => true,
    async send(mobile, code, challengeId) {
      if (!(await isFixtureMobile(mobile)))
        throw new SmsDeliveryError("TEST_MODE_NUMBER", "TEST_AUTH_SMS_MOBILE_NOT_FIXTURE");
      await inbox.deliver(mobile, challengeId, code);
    },
  };
}

// Fictional onboarding applicants: mobiles 99991xxxxx (outside the fixture-agent range
// 9999000xxx) and emails @example.test use the test inbox.
export const applicantTestMobile = /^99991[0-9]{5}$/;
export const applicantTestEmail = /^[a-z0-9._+-]{1,40}@example\.test$/i;
export const withApplicantMobiles =
  (isFixtureMobile: (mobile: string) => Promise<boolean>) => async (mobile: string) =>
    applicantTestMobile.test(mobile) || isFixtureMobile(mobile);

export function testEmailSender(
  config: Config,
  inbox: ReturnType<typeof createTestInbox>,
  fallback?: EmailOtpSender,
): EmailOtpSender {
  assertTestAuth(config);
  return {
    available: () => true,
    async send(email, code, challengeId, mobile) {
      if (!applicantTestEmail.test(email)) {
        if (fallback) return fallback.send(email, code, challengeId, mobile);
        throw new ApplicationError(503, "NOT_READY", "OTP delivery unavailable", {
          reason: "TEST_AUTH_EMAIL_SENDER_UNAVAILABLE",
        });
      }
      await inbox.deliver(`email:${email.toLowerCase()}`, challengeId, code);
    },
  };
}

export interface TestFixture {
  fixture: string;
  mobile: string;
  status: "active" | "suspended";
  pin: boolean;
  tpin: boolean;
  pinLocked?: boolean;
  moneyCooldown?: boolean;
}
// Reviewed fictional fixtures; never add real numbers.
export const testFixtures: readonly TestFixture[] = [
  { fixture: "first-login", mobile: "9999000001", status: "active", pin: false, tpin: false },
  { fixture: "ready", mobile: "9999000002", status: "active", pin: true, tpin: true },
  {
    fixture: "pin-locked",
    mobile: "9999000003",
    status: "active",
    pin: true,
    tpin: true,
    pinLocked: true,
  },
  {
    fixture: "tpin-cooldown",
    mobile: "9999000004",
    status: "active",
    pin: true,
    tpin: true,
    moneyCooldown: true,
  },
  { fixture: "disabled", mobile: "9999000005", status: "suspended", pin: false, tpin: false },
];

export const fixtureCredentialsSchema = z.object({
  TEST_FIXTURE_PASSWORD: z.string().min(12),
  TEST_FIXTURE_PIN: z.string().regex(/^\d{6}$/),
  TEST_FIXTURE_TPIN: z.string().regex(/^\d{6}$/),
});
export type FixtureCredentials = z.infer<typeof fixtureCredentialsSchema>;

export class FixtureConflictError extends TestAuthError {
  constructor(fixture: string) {
    super(`Fixture ${fixture}: mobile belongs to an agent outside the test registry`);
  }
}

export async function provisionTestAgents(
  config: Config,
  database: Database,
  redis: Redis,
  credentials: FixtureCredentials,
  options: { reset: boolean; fixtures?: readonly TestFixture[] },
) {
  assertTestAuth(config);
  const fixtures = options.fixtures ?? testFixtures;
  const passwordHash = await hashPassword(credentials.TEST_FIXTURE_PASSWORD);
  const pinHash = await hashPassword(credentials.TEST_FIXTURE_PIN);
  const tpinHash = await hashPassword(credentials.TEST_FIXTURE_TPIN);
  const results: Array<{ fixture: string; action: "created" | "unchanged" | "reset" }> = [];
  const resetAgents: Array<{ agentId: string; mobile: string }> = [];
  await database.db.transaction(async (tx) => {
    const proofs = createProofRepository(tx, config);
    for (const item of fixtures) {
      const [existing] = await tx
        .select({ id: agents.id, fixture: testAgents.fixture })
        .from(agents)
        .leftJoin(testAgents, eq(testAgents.agentId, agents.id))
        .where(eq(agents.mobile, item.mobile))
        .for("update", { of: agents });
      if (existing && !existing.fixture) throw new FixtureConflictError(item.fixture);
      // A registry row from an older fixture set is renamed and fully reset.
      const renamed = !!existing && existing.fixture !== item.fixture;
      if (existing && !options.reset && !renamed) {
        results.push({ fixture: item.fixture, action: "unchanged" });
        continue;
      }
      const values = {
        name: `Test Fixture ${item.fixture}`,
        status: item.status,
      };
      const at = new Date();
      const credentialValues = {
        passwordHash,
        pinHash: item.pin ? pinHash : null,
        tpinHash: item.tpin ? tpinHash : null,
        tpinChangedAt: item.tpin ? at : null,
        failedCount: 0,
        lockedUntil: null,
        pinFailedCount: 0,
        pinFailedDay: null,
        pinLockedAt: item.pinLocked ? at : null,
        tpinFailedCount: 0,
        tpinFailedDay: null,
        tpinLockedAt: null,
        moneyBlockedUntil: item.moneyCooldown ? new Date(at.getTime() + 86_400_000) : null,
        mustChange: false,
        temporaryExpiresAt: null,
        changedAt: at,
      };
      if (existing) {
        // Remove fixture slip files, keeping their request and decision history.
        await tx
          .update(creditRequests)
          .set({ slipId: null })
          .where(and(eq(creditRequests.agentId, existing.id), isNotNull(creditRequests.slipId)));
        await tx.delete(creditSlips).where(eq(creditSlips.agentId, existing.id));
        await proofs.writeProofs(existing.id, fixtureProofs);
        if (renamed)
          await tx
            .update(testAgents)
            .set({ fixture: item.fixture })
            .where(eq(testAgents.agentId, existing.id));
        await tx
          .update(agents)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(agents.id, existing.id));
        await tx
          .update(agentCredentials)
          .set({ ...credentialValues, generation: sql`${agentCredentials.generation} + 1` })
          .where(eq(agentCredentials.agentId, existing.id));
        await tx
          .insert(entitlements)
          .values([
            { agentId: existing.id, serviceCode: "bbps", enabled: true },
            { agentId: existing.id, serviceCode: "bc", enabled: true },
            ...(item.fixture === "ready"
              ? [{ agentId: existing.id, serviceCode: "aeps", enabled: true }]
              : []),
          ])
          .onConflictDoNothing();
        resetAgents.push({ agentId: existing.id, mobile: item.mobile });
        results.push({ fixture: item.fixture, action: "reset" });
        continue;
      }
      const [agent] = await tx
        .insert(agents)
        .values({ mobile: item.mobile, ...values })
        .returning({ id: agents.id });
      await proofs.writeProofs(agent!.id, fixtureProofs);
      await tx.insert(testAgents).values({ agentId: agent!.id, fixture: item.fixture });
      await tx.insert(agentCredentials).values({ agentId: agent!.id, ...credentialValues });
      await tx
        .insert(entitlements)
        .values([
          { agentId: agent!.id, serviceCode: "recharge", enabled: true },
          { agentId: agent!.id, serviceCode: "bbps", enabled: true },
          { agentId: agent!.id, serviceCode: "bc", enabled: true },
          ...(item.fixture === "ready"
            ? [{ agentId: agent!.id, serviceCode: "aeps", enabled: true }]
            : []),
        ]);
      results.push({ fixture: item.fixture, action: "created" });
    }
    if (options.reset) {
      // Lock accounts before checking references so concurrent FK inserts cannot race the delete.
      const accounts = await tx
        .select({ id: creditAccounts.id })
        .from(creditAccounts)
        .where(like(creditAccounts.accountRef, "deposit-fixture-%"))
        .orderBy(creditAccounts.id)
        .for("update");
      if (accounts.length) {
        const fixtureAccounts = inArray(
          creditAccounts.id,
          accounts.map(({ id }) => id),
        );
        const requests = tx
          .select({ id: creditRequests.id })
          .from(creditRequests)
          .where(eq(creditRequests.accountId, creditAccounts.id));
        await tx.delete(creditAccounts).where(and(fixtureAccounts, notExists(requests)));
        await tx
          .update(creditAccounts)
          .set({ active: false, updatedAt: new Date() })
          .where(and(fixtureAccounts, eq(creditAccounts.active, true)));
      }
    }
  });
  // After commit: revoke sessions and clear only this fixture's inbox and quota keys.
  const sessions = createSessionStore(redis, config),
    inbox = createTestInbox(redis, config.OTP_TTL_SECONDS);
  for (const { agentId, mobile } of resetAgents) {
    await sessions.revokeAll(agentId);
    await inbox.clear(mobile);
    await redis.del(
      `otp:flow:${sha(`recovery:password:${sha(mobile)}`)}`,
      `otp:cooldown:${sha(`recovery:password:${sha(mobile)}`)}`,
      `rl:failure:login-mobile:${sha(mobile)}`,
      `rl:failure:factor-agent:${sha(agentId)}`,
      `rl:factor:otp-agent:${sha(agentId)}`,
      `rl:factor:recovery-mobile:${sha(mobile)}`,
      `rl:factor:recovery-daily:${sha(mobile)}`,
      `rl:factor:recovery-verify-mobile:${sha(mobile)}`,
    );
    // DMT per-agent limit counters are rl:dmt:<bucket>:<agentId>; agent ids are UUIDs (no glob characters).
    // SCAN neither adds nor strips the client key prefix, unlike DEL.
    const prefix = redisPrefix(config);
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(
        cursor,
        "MATCH",
        `${prefix}rl:dmt:*:${agentId}`,
        "COUNT",
        100,
      );
      cursor = next;
      if (keys.length) await redis.del(...keys.map((key) => key.slice(prefix.length)));
    } while (cursor !== "0");
  }
  if (options.reset && resetAgents.length) {
    for (const [path, label] of [
      [simulatorControlPaths.aepsAgentAuthReset, "AePS authentication"],
      [simulatorControlPaths.dmtVerificationReset, "DMT verification references"],
    ] as const) {
      const message = `Could not reset fixture ${label} in the simulator`;
      const response = await fetch(new URL(path, config.CORE_BASE_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: resetAgents.map(({ agentId }) => agentId) }),
        signal: AbortSignal.timeout(config.CORE_READ_TIMEOUT_MS),
        redirect: "error",
      }).catch(() => {
        throw new TestAuthError(message);
      });
      if (response.status !== 204) throw new TestAuthError(message);
    }
  }
  return results;
}
