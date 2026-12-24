import { beforeAll, afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, inArray } from "drizzle-orm";
import { createHash } from "node:crypto";
import { testConfig } from "./helpers.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import {
  agents,
  agentCredentials,
  creditAccounts,
  creditRequests,
  creditSlips,
  testAgents,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { seal } from "../src/platform/sealed.js";
import { buildApp } from "../src/app.js";
import { hashPassword } from "@rd/server-kit/password";
import { createCaptchaProvider } from "../src/modules/auth/captcha.js";
import {
  createFixtureLookup,
  createTestInbox,
  FixtureConflictError,
  provisionTestAgents,
  testFixtures,
  testEmailSender,
  testInboxSender,
  withApplicantMobiles,
  type TestFixture,
} from "../src/modules/test-auth/test-auth.js";
import type { Config } from "../src/platform/config.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Test-auth integration requires Docker in CI");
  available = false;
  console.warn("SKIP test-auth integration: Docker unavailable");
}
const credentials = {
  TEST_FIXTURE_PASSWORD: "fictional-fixture-password",
  TEST_FIXTURE_PIN: "246810",
  TEST_FIXTURE_TPIN: "135790",
};
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const fixtureMobile = (name: string) => testFixtures.find((f) => f.fixture === name)!.mobile;

describe.skipIf(!available)("test-server auth with real Postgres and Redis", () => {
  let pg: StartedPostgreSqlContainer | undefined, container: StartedTestContainer | undefined;
  let database: Database, redis: ReturnType<typeof createRedis>, config: Config;
  const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];
  const headers = { origin: "http://localhost:3000", "x-requested-with": "portal" };
  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    // Production-mode BFF with the explicitly enabled test sender, as on the test server.
    config = {
      ...testConfig(),
      NODE_ENV: "production",
      DEPLOY_ENV: "test",
      TEST_AUTH_ENABLED: true,
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${container.getHost()}:${container.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    redis = createRedis(config);
    await redis.connect();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await provisionTestAgents(config, database, redis, credentials, { reset: false });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    for (const app of apps.splice(0)) await app.close();
  });
  afterAll(async () => {
    redis?.disconnect();
    await database?.close();
    await container?.stop();
    await pg?.stop();
  });
  const cookie = (r: { headers: Record<string, unknown> }) =>
    String(r.headers["set-cookie"]).split(";")[0]!;
  async function client() {
    // In-process inbox delivery; the queued path is covered by sms-integration.spec.ts.
    const smsSender = testInboxSender(
      createTestInbox(redis, config.OTP_TTL_SECONDS),
      createFixtureLookup(database),
    );
    const app = await buildApp(config, { database, redis, smsSender });
    apps.push(app);
    const captcha = async () => {
      let answer = "";
      const c = await createCaptchaProvider(
        redis,
        config.CAPTCHA_TTL_SECONDS,
        async (_id, code) => {
          answer = code;
        },
      ).issue();
      return { id: c.id, answer };
    };
    const post = (url: string, payload?: Record<string, unknown>, sid?: string) =>
      app.inject({
        method: "POST",
        url: `/portal/auth/v1${url}`,
        headers: { ...headers, ...(sid ? { cookie: sid } : {}) },
        ...(payload === undefined ? {} : { payload }),
      });
    const login = async (mobile: string, password = credentials.TEST_FIXTURE_PASSWORD) =>
      post("/login", { mobile, password, captcha: await captcha() });
    const me = (sid: string) => app.inject({ url: "/portal/auth/v1/me", headers: { cookie: sid } });
    return { captcha, post, login, me };
  }
  const inbox = () => createTestInbox(redis, config.OTP_TTL_SECONDS);

  it("provisions every scenario once and leaves reruns unchanged", async () => {
    const rows = await database.db.select().from(testAgents);
    expect(rows.map((r) => r.fixture).sort()).toEqual(testFixtures.map((f) => f.fixture).sort());
    const state = async (name: string) => {
      const [row] = await database.db
        .select()
        .from(agentCredentials)
        .innerJoin(agents, eq(agents.id, agentCredentials.agentId))
        .where(eq(agents.mobile, fixtureMobile(name)));
      return { ...row!.agent_credentials, status: row!.agents.status };
    };
    const firstLogin = await state("first-login");
    expect([firstLogin.pinHash, firstLogin.tpinHash]).toEqual([null, null]);
    const ready = await state("ready");
    expect(ready.pinHash).not.toBeNull();
    expect(ready.tpinHash).not.toBeNull();
    expect(ready.tpinChangedAt).not.toBeNull();
    expect(ready.pinHash).not.toContain(credentials.TEST_FIXTURE_PIN);
    expect((await state("pin-locked")).pinLockedAt).not.toBeNull();
    expect((await state("tpin-cooldown")).moneyBlockedUntil!.getTime()).toBeGreaterThan(Date.now());
    expect((await state("disabled")).status).toBe("suspended");
    const rerun = await provisionTestAgents(config, database, redis, credentials, { reset: false });
    expect(new Set(rerun.map((r) => r.action))).toEqual(new Set(["unchanged"]));
  });

  it("delivers OTP only through the private inbox, once, within the OTP lifetime", async () => {
    const c = await client(),
      sid = cookie(await c.login(fixtureMobile("ready")));
    const issued = await c.post("/2fa/otp", undefined, sid);
    expect(issued.statusCode).toBe(200);
    expect(JSON.stringify(issued.json())).not.toMatch(/\b\d{6}\b/);
    const id = issued.json().id;
    const ttl = await redis.ttl(`test-sms:${id}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(config.OTP_TTL_SECONDS);
    const code = await inbox().take(id);
    expect(code).toMatch(/^\d{6}$/);
    expect(await inbox().take(id)).toBeNull();
    const verified = await c.post("/2fa/otp/verify", { id, code }, sid);
    expect(verified.statusCode).toBe(200);
    expect((await c.me(cookie(verified))).statusCode).toBe(200);
  });

  it("runs password recovery for a fixture through the inbox with all checks active", async () => {
    const c = await client(),
      mobile = fixtureMobile("ready");
    const wrongCaptcha = await c.post("/recovery/password", {
      mobile,
      captcha: { id: (await c.captcha()).id, answer: "-1" },
    });
    expect(wrongCaptcha.json().code).toBe("CAPTCHA_INVALID");
    const issued = await c.post("/recovery/password", { mobile, captcha: await c.captcha() });
    expect(issued.statusCode).toBe(200);
    const id = issued.json().id,
      code = await inbox().take(id);
    const verified = await c.post("/recovery/password/verify", { mobile, id, code });
    expect(verified.statusCode).toBe(200);
    const newPassword = "Monsoon-Lantern-82-Ridge";
    const reset = await c.post("/recovery/password/reset", {
      resetToken: verified.json().resetToken,
      newPassword,
      proof: { type: "pan", value: "ABCDE1234F" },
      secret: { type: "pin", value: credentials.TEST_FIXTURE_PIN },
    });
    expect(reset.statusCode).toBe(200);
    expect((await c.login(mobile, newPassword)).statusCode).toBe(403);
  });

  it("refuses delivery to agents outside the fixture registry", async () => {
    const [agent] = await database.db
      .insert(agents)
      .values({ mobile: "9000012345", name: "Unregistered", status: "active" })
      .returning();
    await database.db.insert(agentCredentials).values({
      agentId: agent!.id,
      passwordHash: await hashPassword(credentials.TEST_FIXTURE_PASSWORD),
    });
    const c = await client(),
      sid = cookie(await c.login("9000012345"));
    const issued = await c.post("/2fa/otp", undefined, sid);
    expect(issued.statusCode).toBe(503);
    expect(await redis.exists(`test-sms:index:${sha("9000012345")}`)).toBe(0);
  });

  it("delivers onboarding SMS only to the fictional applicant range", async () => {
    const smsSender = testInboxSender(
      createTestInbox(redis, config.OTP_TTL_SECONDS),
      withApplicantMobiles(createFixtureLookup(database)),
    );
    const app = await buildApp(config, { database, redis, smsSender });
    apps.push(app);
    const start = (mobile: string) =>
      app.inject({
        method: "POST",
        url: "/sdk/onboarding/v1/sessions",
        headers,
        payload: { mobile, pan: "ABCDE0123A", agentType: "agent", locale: "en" },
      });
    const issued = await start("9999100001");
    expect(issued.statusCode).toBe(200);
    expect(JSON.stringify(issued.json())).not.toMatch(/\b\d{6}\b/);
    expect(await inbox().take(issued.json().challengeId)).toMatch(/^\d{6}$/);
    for (const mobile of ["9876543210", "9999200001", "9999000099"]) {
      expect((await start(mobile)).statusCode).toBe(503);
      expect(await redis.exists(`test-sms:index:${sha(mobile)}`)).toBe(0);
    }
  });

  it("delivers onboarding email OTPs only to example.test addresses, once", async () => {
    const sender = testEmailSender(config, inbox());
    const id = "0b3f6c1e-6c1a-4f2d-9a55-2b6f0f1d7a10";
    await sender.send("Ravi.Test@Example.test", "123456", id, "9999100001");
    expect(await redis.ttl(`test-sms:${id}`)).toBeGreaterThan(0);
    expect(await inbox().take(id)).toBe("123456");
    expect(await inbox().take(id)).toBeNull();
    for (const email of ["ravi@gmail.com", "ravi@example.test.evil.com", "x@y@example.test"]) {
      await expect(sender.send(email, "123456", id, "9999100001")).rejects.toMatchObject({
        status: 503,
      });
    }
    expect(await redis.exists(`test-sms:${id}`)).toBe(0);
    expect(() => testEmailSender({ ...config, TEST_AUTH_ENABLED: false }, inbox())).toThrow(
      "Test auth requires",
    );
    expect(() => testEmailSender({ ...config, DEPLOY_ENV: "production" }, inbox())).toThrow(
      "Test auth requires",
    );
  });

  it("refuses to adopt a mobile owned by an unregistered agent and rolls back", async () => {
    const mobile = "9000054321";
    await database.db.insert(agents).values({ mobile, name: "Real-looking", status: "active" });
    const fixtures = [
      { fixture: "extra", mobile: "9000077777", status: "active", pin: false, tpin: false },
      { fixture: "clash", mobile, status: "active", pin: false, tpin: false },
    ] satisfies TestFixture[];
    await expect(
      provisionTestAgents(config, database, redis, credentials, { reset: true, fixtures }),
    ).rejects.toBeInstanceOf(FixtureConflictError);
    expect(
      await database.db.select().from(agents).where(eq(agents.mobile, "9000077777")),
    ).toHaveLength(0);
    expect(
      (await database.db.select().from(agents).where(eq(agents.mobile, mobile)))[0]!.name,
    ).toBe("Real-looking");
  });

  it("renames and resets a registry row left by an older fixture set", async () => {
    const mobile = "9000066666";
    const [agent] = await database.db
      .insert(agents)
      .values({ mobile, name: "Old fixture", status: "active" })
      .returning();
    await database.db.insert(testAgents).values({ agentId: agent!.id, fixture: "old-name" });
    await database.db
      .insert(agentCredentials)
      .values({ agentId: agent!.id, passwordHash: "stale", pinHash: "stale" });
    const fixtures = [
      { fixture: "new-name", mobile, status: "active", pin: false, tpin: false },
    ] satisfies TestFixture[];
    const results = await provisionTestAgents(config, database, redis, credentials, {
      reset: false,
      fixtures,
    });
    expect(results).toEqual([{ fixture: "new-name", action: "reset" }]);
    const [row] = await database.db
      .select()
      .from(testAgents)
      .where(eq(testAgents.agentId, agent!.id));
    expect(row!.fixture).toBe("new-name");
    const [credential] = await database.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, agent!.id));
    expect(credential!.pinHash).toBeNull();
    expect(credential!.passwordHash).not.toBe("stale");
  });

  it("reset restores only registered fixtures, revokes sessions and clears scoped state", async () => {
    const c = await client(),
      mobile = fixtureMobile("tpin-cooldown");
    const sid = cookie(await c.login(mobile));
    const active = await c.post("/2fa/pin/verify", { code: credentials.TEST_FIXTURE_PIN }, sid);
    expect(active.statusCode).toBe(200);
    const [agent] = await database.db.select().from(agents).where(eq(agents.mobile, mobile));
    const [before] = await database.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, agent!.id));
    await database.db
      .update(agentCredentials)
      .set({
        failedCount: 4,
        pinFailedCount: 3,
        pinLockedAt: new Date(),
        tpinFailedCount: 2,
        tpinLockedAt: new Date(),
        moneyBlockedUntil: new Date(Date.now() + 60_000),
        mustChange: true,
        lockedUntil: new Date(Date.now() + 60_000),
      })
      .where(eq(agentCredentials.agentId, agent!.id));
    await inbox().deliver(mobile, "00000000-0000-4000-8000-000000000001", "111111");
    await redis.set(`rl:failure:login-mobile:${sha(mobile)}`, 9);
    await redis.set(`rl:factor:recovery-daily:${sha(mobile)}`, 5);
    const recoveryScope = sha(`recovery:password:${sha(mobile)}`);
    await redis.set(`otp:flow:${recoveryScope}`, "{}");
    await redis.set(`otp:cooldown:${recoveryScope}`, 1);
    const dmtKey = `rl:dmt:otp-send:${agent!.id}`,
      otherDmtKey = `rl:dmt:otp-send:${agent!.id.replace(/^./, "f")}x`;
    await redis.set(dmtKey, 5);
    await redis.set(otherDmtKey, 5);
    const unrelated = `rl:failure:login-mobile:${sha("9000012345")}`;
    await redis.set(unrelated, 3);

    const [outsider] = await database.db
      .select()
      .from(agents)
      .where(eq(agents.mobile, "9000012345"));
    const data = Buffer.from("%PDF-1.7\n%%EOF\n");
    const slip = {
      contentType: "application/pdf" as const,
      size: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
    };
    const [attachedSlip] = await database.db
      .insert(creditSlips)
      .values([
        {
          ...slip,
          agentId: agent!.id,
          dataEnc: seal(createKeyring(config), data.toString("base64")),
        },
        { ...slip, agentId: agent!.id, data },
        { ...slip, agentId: outsider!.id, data },
      ])
      .returning({ id: creditSlips.id });
    const depositAccount = {
      bankName: "Fictional bank",
      accountLast4: "1234",
      ifsc: "TEST0001234",
      modes: ["neft", "cash"] as const,
      depositDetails: {
        accountNumber: "100000001234",
        accountHolder: "Fictional Wallet Company",
        accountBranch: "Main branch",
        acceptsCheque: false,
        challanTemplate: "indian_bank" as const,
        instructions: "Keep the receipt.",
      },
      cashBranches: [
        {
          name: "Central",
          city: "Pune",
          state: "Maharashtra",
          address: "Test Road",
          pinCode: "411001",
        },
      ],
    };
    const [account, unused, unrelatedAccount] = await database.db
      .insert(creditAccounts)
      .values(
        [
          "deposit-fixture-referenced",
          "deposit-fixture-unused",
          "other-deposit-fixture-unused",
        ].map((accountRef) => ({
          ...depositAccount,
          modes: [...depositAccount.modes],
          accountRef,
        })),
      )
      .returning();
    const [creditRequest] = await database.db
      .insert(creditRequests)
      .values({
        agentId: agent!.id,
        accountId: account!.id,
        mode: "neft",
        amount: 100,
        utr: "FIXTURERESET",
        depositDate: "2026-11-22",
        slipId: attachedSlip!.id,
      })
      .returning({ id: creditRequests.id });

    const resetAuth = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    const results = await provisionTestAgents(config, database, redis, credentials, {
      reset: true,
    });
    expect(new Set(results.map((r) => r.action))).toEqual(new Set(["reset"]));
    const registered = await database.db
      .select({ agentId: testAgents.agentId, fixture: testAgents.fixture })
      .from(testAgents);
    const ids = registered
      .filter(({ fixture }) => testFixtures.some((item) => item.fixture === fixture))
      .map(({ agentId }) => agentId);
    expect(resetAuth).toHaveBeenCalledTimes(2);
    expect(resetAuth.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      "/_sim/aeps/agent-auth/reset",
      "/_sim/dmt/verifications/reset",
    ]);
    for (const [, request] of resetAuth.mock.calls) {
      expect(request?.method).toBe("POST");
      expect(JSON.parse(String(request?.body)).agentIds.sort()).toEqual(ids.sort());
    }
    const [after] = await database.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, agent!.id));
    expect(after!.generation).toBeGreaterThan(before!.generation);
    expect([
      after!.failedCount,
      after!.pinFailedCount,
      after!.pinLockedAt,
      after!.tpinFailedCount,
      after!.tpinLockedAt,
      // Reset restores the fixture state: this one is in its money cooldown.
      (after!.moneyBlockedUntil?.getTime() ?? 0) > Date.now(),
      after!.mustChange,
      after!.lockedUntil,
    ]).toEqual([0, 0, null, 0, null, true, false, null]);
    expect((await c.me(cookie(active))).statusCode).toBe(401);
    expect(await redis.zcard(`agent:${agent!.id}:sessions`)).toBe(0);
    expect(await inbox().take("00000000-0000-4000-8000-000000000001")).toBeNull();
    expect(await redis.exists(`rl:failure:login-mobile:${sha(mobile)}`)).toBe(0);
    expect(await redis.exists(`rl:factor:recovery-daily:${sha(mobile)}`)).toBe(0);
    expect(await redis.exists(dmtKey)).toBe(0);
    expect(await redis.exists(otherDmtKey)).toBe(1);
    await redis.del(otherDmtKey);
    expect(await redis.exists(`otp:flow:${recoveryScope}`, `otp:cooldown:${recoveryScope}`)).toBe(
      0,
    );
    expect(await redis.get(unrelated)).toBe("3");
    const remainingSlips = await database.db
      .select({ agentId: creditSlips.agentId })
      .from(creditSlips);
    expect(remainingSlips).toEqual([{ agentId: outsider!.id }]);
    const [remainingRequest] = await database.db
      .select({ accountId: creditRequests.accountId, slipId: creditRequests.slipId })
      .from(creditRequests)
      .where(eq(creditRequests.id, creditRequest!.id));
    expect(remainingRequest).toEqual({ accountId: account!.id, slipId: null });
    const remainingAccounts = await database.db
      .select()
      .from(creditAccounts)
      .where(inArray(creditAccounts.id, [account!.id, unused!.id, unrelatedAccount!.id]));
    expect(remainingAccounts).toHaveLength(2);
    expect(remainingAccounts).toContainEqual(
      expect.objectContaining({ ...account, active: false, updatedAt: expect.any(Date) }),
    );
    expect(remainingAccounts).toContainEqual(unrelatedAccount);
    const [unchangedOutsider] = await database.db
      .select()
      .from(agents)
      .where(eq(agents.id, outsider!.id));
    expect(unchangedOutsider!.name).toBe("Unregistered");
  });

  it("reports a simulator failure during an explicit fixture reset", async () => {
    const resetAuth = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 404 }));
    await expect(
      provisionTestAgents(config, database, redis, credentials, {
        reset: true,
        fixtures: testFixtures.filter(({ fixture }) => fixture === "disabled"),
      }),
    ).rejects.toThrow("Could not reset fixture AePS authentication in the simulator");
    expect(resetAuth).toHaveBeenCalledTimes(1);
  });

  it("refuses provisioning unless test auth is explicitly enabled", async () => {
    await expect(
      provisionTestAgents({ ...config, TEST_AUTH_ENABLED: false }, database, redis, credentials, {
        reset: false,
      }),
    ).rejects.toThrow("Test auth requires");
  });
});
