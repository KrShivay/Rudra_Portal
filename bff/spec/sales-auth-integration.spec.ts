import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSalesRepository } from "../src/modules/sales/repository.js";
import {
  createSalesSessionManager,
  salesSessionCookieSettings,
} from "../src/modules/sales/auth.js";
import { istDateString, trackingWindow } from "../src/modules/sdk/attendance.js";
import { attendanceEvents, SALES_CLIENT_ID, sdkFiles } from "../src/modules/sdk/schema.js";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import {
  auditLog,
  backofficeResponsibilities,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
  salesDevices,
  salesEmployees,
  salesLevels,
  salesSessions,
  salesTailMappings,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import {
  visibleEmployeeIdsSubquery,
  visibleEmployeePredicate,
} from "../src/modules/sales/visibility.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales auth integration: container runtime unavailable.");
}

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const deviceKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const exportKey = (keys: ReturnType<typeof deviceKey>) =>
  keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");
const geoHeader = () => `19.076,72.8777,10,${Date.now()},precise`;

describe.skipIf(!available)("SALES-6 Auth & Visibility (Postgres as role app + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: ReturnType<typeof createDatabase>;
  let appDb: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let config: ReturnType<typeof testConfig>;

  const smsInbox = new Map<string, { code: string; challengeId: string }>();
  const smsSendSpy = vi.fn(async (mobile: string, code: string, challengeId: string) => {
    smsInbox.set(mobile, { code, challengeId });
  });

  let topLevelId: string;
  let zonalLevelId: string;
  let stateLevelId: string;
  let execRoleId: string;
  let mgrRoleId: string;
  let retiredRoleId: string;
  let customRespId: string;

  let topEmpId: string;
  let activeEmpId: string;
  const activeMobile = "9876543210";
  const inactiveMobile = "9876543211";
  const unknownMobile = "9876543299";

  beforeAll(async () => {
    [pg, cache] = await Promise.all([
      new PostgreSqlContainer("postgres:16").start(),
      new GenericContainer("redis:7").withExposedPorts(6379).start(),
    ]);

    const baseUrl = pg.getConnectionUri();
    config = {
      ...testConfig(),
      DATABASE_URL: baseUrl,
      REDIS_URL: `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`,
      OTP_FLOW_MAX_WRONG: 3,
      OTP_ATTEMPTS: 3,
      OTP_RESEND_SECONDS: 1,
    };

    owner = createDatabase(config);
    const setup = postgres(baseUrl, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fake-sales-app'`;
      await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-sales-admin'`;
      await migrate(owner.db, { migrationsFolder: drizzleDir });
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await setup
          .unsafe(await readFile(new URL(`../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
    } finally {
      await setup.end();
    }

    const appUrl = new URL(baseUrl);
    appUrl.username = "app";
    appUrl.password = "fake-sales-app";
    appDb = createDatabase({ ...config, DATABASE_URL: appUrl.href });
    redis = createRedis(config);
    await redis.connect();

    const levels = await owner.db.select().from(salesLevels);
    topLevelId = levels.find((l) => l.rank === 1)!.id;
    zonalLevelId = levels.find((l) => l.rank === 2)!.id;
    stateLevelId = levels.find((l) => l.rank === 3)!.id;

    const roles = await owner.db
      .select()
      .from(backofficeRoles)
      .where(eq(backofficeRoles.portal, "sales"));
    execRoleId = roles.find((r) => r.name === "sales_executive")!.id;
    mgrRoleId = roles.find((r) => r.name === "sales_manager")!.id;

    // Create a retired sales role and attach an admin.* permission to sales_executive's responsibility to test filtering.
    const [retiredRole] = await owner.db
      .insert(backofficeRoles)
      .values({ portal: "sales", name: "retired_sales_role", status: "disabled" })
      .returning();
    retiredRoleId = retiredRole!.id;

    const [customResp] = await owner.db
      .insert(backofficeResponsibilities)
      .values({ name: "sales_mixed_perms", status: "active" })
      .returning();
    customRespId = customResp!.id;

    await owner.db.insert(backofficeResponsibilityPermissions).values([
      { responsibilityId: customRespId, permission: "admin.employees.manage" },
      { responsibilityId: customRespId, permission: "sales.custom.read" },
    ]);
    await owner.db.insert(backofficeRoleResponsibilities).values([
      { roleId: execRoleId, responsibilityId: customRespId },
      { roleId: retiredRoleId, responsibilityId: customRespId },
    ]);

    const [topEmp] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP001",
        fullName: "National Head",
        mobile: "9876543200",
        email: "top@sales.example",
        levelId: topLevelId,
        roleId: mgrRoleId,
        dateOfJoining: "2025-01-01",
        workAddress: "HQ",
        workCity: "Mumbai",
        workPincode: "400001",
        status: "active",
      })
      .returning();
    topEmpId = topEmp!.id;

    const [activeEmp] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP002",
        fullName: "Active Executive",
        mobile: activeMobile,
        email: "active@sales.example",
        levelId: stateLevelId,
        roleId: execRoleId,
        managerId: topEmpId,
        zone: "West",
        state: "Maharashtra",
        dateOfJoining: "2025-02-01",
        workAddress: "Branch 1",
        workCity: "Pune",
        workPincode: "411001",
        status: "active",
      })
      .returning();
    activeEmpId = activeEmp!.id;

    await owner.db.insert(salesEmployees).values({
      employeeCode: "EMP003",
      fullName: "Inactive Executive",
      mobile: inactiveMobile,
      email: "inactive@sales.example",
      levelId: stateLevelId,
      roleId: execRoleId,
      managerId: topEmpId,
      zone: "West",
      state: "Maharashtra",
      dateOfJoining: "2025-02-01",
      workAddress: "Branch 2",
      workCity: "Pune",
      workPincode: "411002",
      status: "inactive",
      lastWorkingDate: "2025-06-01",
      deactivationReason: "resigned",
    });

    app = await buildApp(config, {
      database: appDb,
      redis,
      smsSender: {
        available: () => true,
        send: smsSendSpy,
      },
    });
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await Promise.all([appDb?.close(), owner?.close()]);
    await Promise.all([pg?.stop(), cache?.stop()]);
  });

  async function solveCaptcha(prefix: "/sales/auth/v1" | "/field/auth/v1") {
    const res = await app.inject({ method: "GET", url: `${prefix}/captcha` });
    expect(res.statusCode).toBe(200);
    const { id } = res.json<{ id: string }>();
    const answer = "12345";
    await redis.set(`captcha:${id}`, createHash("sha256").update(answer).digest("hex"), "EX", 60);
    return { id, answer };
  }

  const salesCsrf = () => ({
    origin: config.PORTAL_ORIGIN,
    "x-requested-with": "sales",
    "x-geo": geoHeader(),
  });

  const fieldHeaders = () => ({
    "x-geo": geoHeader(),
  });

  async function clearOtpForMobile(mobile: string) {
    const mobileHash = createHash("sha256").update(mobile).digest("hex");
    const scope = createHash("sha256").update(`sales:login:${mobileHash}`).digest("hex");
    await redis.del(`otp:cooldown:${scope}`, `otp:flow:${scope}`, `otp:current:${scope}`);
    // Later rounds would otherwise hit the sign-in limit and get no new code.
    const ipHash = createHash("sha256").update("127.0.0.1").digest("hex");
    for (const step of ["captcha", "login", "otp-verify", "device-bind", "refresh"])
      await redis.del(`rl:sales-auth:${step}-ip:${ipHash}`);
    await redis.del(`rl:sales-auth:login-identity:${mobileHash}`);
    smsInbox.delete(mobile);
  }

  // The SMS goes out after the sign-in reply. Reading takes the code, so an old one is never reused.
  async function sentCode(mobile: string) {
    const { code } = await vi.waitFor(() => {
      const sms = smsInbox.get(mobile);
      if (!sms) throw new Error("No SMS yet");
      return sms;
    });
    smsInbox.delete(mobile);
    return code;
  }

  function extractCookie(res: { headers: Record<string, unknown> }) {
    const setCookie = res.headers["set-cookie"];
    const raw = Array.isArray(setCookie) ? setCookie[0] : String(setCookie ?? "");
    return raw.split(";")[0]!;
  }

  it("uses the existing attendance grants without granting deletion or SDK client writes", async () => {
    const [rights] = await appDb.db.execute(sql`
      select has_table_privilege('app','attendance_events','SELECT') as can_read,
        has_table_privilege('app','attendance_events','INSERT') as can_punch,
        has_table_privilege('app','attendance_events','UPDATE,DELETE') as can_change,
        has_table_privilege('app','sdk_clients','INSERT,UPDATE,DELETE') as can_mint_client,
        has_table_privilege('admin_app','attendance_events','SELECT') and has_table_privilege('admin_app','sales.employees','SELECT') as can_join,
        has_table_privilege('admin_app','attendance_events','DELETE') as can_delete`);
    expect(rights).toEqual({
      can_read: true,
      can_punch: true,
      can_change: false,
      can_mint_client: false,
      can_join: true,
      can_delete: false,
    });
  });

  it("uses the IST day and stops tracking exactly at 20:00", () => {
    const date = "2026-12-29";
    expect(istDateString(Date.parse("2026-12-28T18:29:59Z"))).toBe("2026-12-28");
    expect(istDateString(Date.parse("2026-12-28T18:30:00Z"))).toBe(date);
    expect(trackingWindow(date, true, Date.parse("2026-12-29T14:29:59Z"))).toEqual({
      serverTime: "2026-12-29T14:29:59.000Z",
      trackingEndsAt: "2026-12-29T14:30:00.000Z",
      shouldTrack: true,
    });
    expect(trackingWindow(date, true, Date.parse("2026-12-29T14:30:00Z")).shouldTrack).toBe(false);
  });

  it("serializes Sales pairs under app grants, scopes history and revokes the SDK on replacement", async () => {
    const repo = createSalesRepository(appDb.db, config);
    const sessions = createSalesSessionManager(redis, config);
    async function signIn(employeeId: string) {
      const device = await repo.bindFieldDeviceAndCreateSession({
        employeeId,
        generation: 0,
        installId: randomUUID(),
        model: "test",
        appVersion: "1",
        publicKey: exportKey(deviceKey()),
        tokenHash: randomUUID(),
      });
      const access = await sessions.issueFieldAccess({
        employeeId,
        sessionId: device!.sessionId,
        deviceId: device!.deviceId,
        familyId: device!.familyId,
        generation: 0,
      });
      return { authorization: "Bearer " + access, "x-geo": geoHeader() + ",real" };
    }
    const field = await signIn(activeEmpId);
    const manager = await signIn(topEmpId);
    const url = "/field/attendance/v1/sdk-session";
    expect(
      (await app.inject({ method: "POST", url, headers: field, payload: { subject: topEmpId } }))
        .statusCode,
    ).toBe(422);
    expect(
      (
        await app.inject({
          method: "POST",
          url,
          headers: { ...field, "x-geo": geoHeader() + ",mock" },
        })
      ).statusCode,
    ).toBe(403);
    const minted = await app.inject({ method: "POST", url, headers: field, payload: {} });
    expect(minted.statusCode).toBe(201);
    expect(minted.json().journeys).toEqual(["attendance", "location"]);
    const sdk = { authorization: "Bearer " + minted.json().token, "x-geo": geoHeader() + ",real" };
    const trail = (isMock: boolean) =>
      app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: sdk,
        payload: {
          points: [
            {
              deviceId: "ignored",
              seq: 1,
              lat: 19,
              lon: 72,
              accuracyM: 10,
              fixTime: new Date().toISOString(),
              provider: "gps",
              isMock,
            },
          ],
        },
      });
    expect((await trail(true)).json().code).toBe("LOCATION_MOCKED");
    expect((await trail(false)).json()).toEqual({
      accepted: 0,
      duplicates: 0,
      skipped: 1,
      skippedPoints: [{ seq: 1, reason: "OUTSIDE_PUNCH" }],
    });
    expect(
      (await app.inject({ method: "GET", url: "/sdk/config/v1/brand", headers: sdk })).statusCode,
    ).toBe(403);
    const day = (headers: typeof field, query = "") =>
      app.inject({ method: "GET", url: "/field/attendance/v1/day" + query, headers });
    const yesterday = istDateString(Date.now() - 86400000);
    await appDb.db.insert(attendanceEvents).values({
      clientId: SALES_CLIENT_ID,
      subject: activeEmpId,
      eventType: "check_in",
      eventDate: yesterday,
      lat: 19,
      lon: 72,
      accuracy: 10,
    });
    const file = async () => {
      const [saved] = await appDb.db
        .insert(sdkFiles)
        .values({
          clientId: SALES_CLIENT_ID,
          subject: activeEmpId,
          sha256: "a".repeat(64),
          mime: "image/png",
          size: 12,
          storageRef: randomUUID(),
        })
        .returning({ id: sdkFiles.id });
      return saved!.id;
    };
    const punch = (eventType: string, selfieFileRef: string, key = randomUUID()) =>
      app.inject({
        method: "POST",
        url: "/sdk/attendance/v1/events",
        headers: { ...sdk, "idempotency-key": key },
        payload: { eventType, selfieFileRef, livenessPassed: true },
      });
    expect((await punch("check_out", await file())).statusCode).toBe(409);
    const files = [await file(), await file()];
    const keys = [randomUUID(), randomUUID()];
    const pair = await Promise.all(files.map((f, i) => punch("check_in", f, keys[i])));
    expect(pair.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    const i = pair.findIndex((r) => r.statusCode === 201);
    const original = pair[i]!.json();
    expect(original.trackingEndsAt).toBe(original.eventDate + "T14:30:00.000Z");
    expect(original.shouldTrack).toBe(original.serverTime < original.trackingEndsAt);
    const retry = await punch("check_in", files[i]!, keys[i]);
    expect(retry.json()).toMatchObject({ duplicate: true, eventId: original.eventId });
    expect((await punch("check_out", await file())).json().shouldTrack).toBe(false);
    expect((await punch("check_in", files[i]!, keys[i])).json()).toMatchObject({
      eventId: original.eventId,
      shouldTrack: false,
    });
    const same = await file(),
      key = randomUUID();
    const parallel = await Promise.all([
      punch("check_in", same, key),
      punch("check_in", same, key),
    ]);
    expect(parallel.map((r) => r.statusCode).sort()).toEqual([200, 201]);
    expect(parallel[0].json().eventId).toBe(parallel[1].json().eventId);
    expect((await day(field)).json().open).toBe(true);
    expect((await punch("check_out", await file())).statusCode).toBe(201);
    const history = (await day(manager, "?employeeId=" + activeEmpId)).json();
    expect(history.open).toBe(false);
    expect(history.punches.map((e: { eventType: string }) => e.eventType)).toEqual([
      "check_in",
      "check_out",
      "check_in",
      "check_out",
    ]);
    expect((await day(field, "?date=" + yesterday)).json()).toMatchObject({
      open: true,
      message: "No punch out",
      shouldTrack: false,
      punches: [{ eventType: "check_in" }],
    });
    const hidden = await day(field, "?employeeId=" + topEmpId);
    const unknown = await day(field, "?employeeId=" + randomUUID());
    expect(hidden.statusCode).toBe(404);
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().code).toBe(hidden.json().code);
    const today = () =>
      app.inject({ method: "GET", url: "/sdk/attendance/v1/today", headers: sdk });
    expect((await today()).json().nextAction).toBe("check_in");
    await repo.createWebSession({
      employeeId: activeEmpId,
      generation: 0,
      expiresAt: new Date(Date.now() + 60000),
    });
    expect((await today()).statusCode).toBe(401);
  });

  it("enforces location on sales and field routes except captcha and legal", async () => {
    expect((await app.inject({ method: "GET", url: "/sales/auth/v1/captcha" })).statusCode).toBe(
      200,
    );
    expect((await app.inject({ method: "GET", url: "/field/auth/v1/captcha" })).statusCode).toBe(
      200,
    );

    const noGeoLogin = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: { origin: config.PORTAL_ORIGIN, "x-requested-with": "sales", "x-geo": "" },
      payload: { mobile: activeMobile, captcha: { id: randomUUID(), answer: "12345" } },
    });
    expect(noGeoLogin.json()).toMatchObject({ status: 428, code: "LOCATION_REQUIRED" });

    const noGeoFieldLogin = await app.inject({
      method: "POST",
      url: "/field/auth/v1/login",
      headers: { "x-geo": "" },
      payload: { mobile: activeMobile, captcha: { id: randomUUID(), answer: "12345" } },
    });
    expect(noGeoFieldLogin.statusCode).toBe(428);
    expect(noGeoFieldLogin.json().code).toBe("LOCATION_REQUIRED");

    const noGeoMe = await app.inject({
      method: "GET",
      url: "/sales/me/v1",
      headers: { "x-geo": "" },
    });
    expect(noGeoMe.statusCode).toBe(428);
  });

  it("enforces CSRF on sales web mutations", async () => {
    const missingCsrf = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: { "x-geo": geoHeader() },
      payload: { mobile: activeMobile, captcha: { id: randomUUID(), answer: "12345" } },
    });
    expect(missingCsrf.statusCode).toBe(403);
    expect(missingCsrf.json().code).toBe("CSRF_INVALID");

    const wrongXrw = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: {
        origin: config.PORTAL_ORIGIN,
        "x-requested-with": "portal",
        "x-geo": geoHeader(),
      },
      payload: { mobile: activeMobile, captcha: { id: randomUUID(), answer: "12345" } },
    });
    expect(wrongXrw.statusCode).toBe(403);
    expect(wrongXrw.json().code).toBe("CSRF_INVALID");
  });

  it("returns identical response/shape/wrong-code behaviour for unknown and inactive mobiles without sending SMS or logging mobile", async () => {
    smsSendSpy.mockClear();
    smsInbox.clear();

    const captchaReal = await solveCaptcha("/sales/auth/v1");
    const realRes = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: activeMobile, captcha: captchaReal },
    });
    expect(realRes.statusCode).toBe(200);
    const realBody = realRes.json<{
      challengeId: string;
      expiresIn: number;
      resendIn: number | null;
      sendsLeft: number;
      maskedMobile: string;
    }>();
    expect(smsSendSpy).toHaveBeenCalledTimes(1);

    smsSendSpy.mockClear();
    const captchaInactive = await solveCaptcha("/sales/auth/v1");
    const inactiveRes = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: inactiveMobile, captcha: captchaInactive },
    });
    expect(inactiveRes.statusCode).toBe(200);
    const inactiveBody = inactiveRes.json<typeof realBody>();
    expect(Object.keys(inactiveBody).sort()).toEqual(Object.keys(realBody).sort());
    expect(inactiveBody.sendsLeft).toBe(realBody.sendsLeft);
    expect(inactiveBody.maskedMobile).toBe("******3211");
    expect(smsSendSpy).not.toHaveBeenCalled();

    const captchaUnknown = await solveCaptcha("/sales/auth/v1");
    const unknownRes = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: unknownMobile, captcha: captchaUnknown },
    });
    expect(unknownRes.statusCode).toBe(200);
    const unknownBody = unknownRes.json<typeof realBody>();
    expect(Object.keys(unknownBody).sort()).toEqual(Object.keys(realBody).sort());
    expect(smsSendSpy).not.toHaveBeenCalled();

    // Same wrong-code limits on decoy as real:
    for (let i = 0; i < 2; i++) {
      const wrong = await app.inject({
        method: "POST",
        url: `/sales/auth/v1/challenge/${unknownBody.challengeId}/otp/verify`,
        headers: salesCsrf(),
        payload: { code: "000000" },
      });
      expect(wrong.statusCode).toBe(422);
      expect(wrong.json().code).toBe("OTP_INVALID");
    }
    const locked = await app.inject({
      method: "POST",
      url: `/sales/auth/v1/challenge/${unknownBody.challengeId}/otp/verify`,
      headers: salesCsrf(),
      payload: { code: "000000" },
    });
    expect(locked.statusCode).toBe(429);
    expect(locked.json().code).toBe("OTP_LIMIT_REACHED");

    // Verify audit log recorded real reasons without mobile numbers.
    const audits = await owner.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "sales.auth.login.rejected"));
    const serialized = JSON.stringify(audits);
    expect(serialized).toContain("EMPLOYEE_INACTIVE");
    expect(serialized).toContain("EMPLOYEE_NOT_FOUND");
    expect(serialized).not.toContain(inactiveMobile);
    expect(serialized).not.toContain(unknownMobile);
  });

  it("refuses cross-surface OTP reuse between agent and sales scopes", async () => {
    await clearOtpForMobile(activeMobile);
    const captcha = await solveCaptcha("/sales/auth/v1");
    const loginRes = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: activeMobile, captcha },
    });
    expect(loginRes.statusCode).toBe(200);
    const { challengeId } = loginRes.json<{ challengeId: string }>();
    const otp = await sentCode(activeMobile);

    // Try using the sales challengeId on app-auth verify endpoint -> rejected
    const crossApp = await app.inject({
      method: "POST",
      url: `/app/auth/v1/challenge/${challengeId}/otp/verify`,
      headers: fieldHeaders(),
      payload: { code: otp },
    });
    expect(crossApp.statusCode).toBe(422);

    // Valid sales verify still succeeds
    const okVerify = await app.inject({
      method: "POST",
      url: `/sales/auth/v1/challenge/${challengeId}/otp/verify`,
      headers: salesCsrf(),
      payload: { code: otp },
    });
    expect(okVerify.statusCode).toBe(200);
  });

  it("completes full sign-in on sales web and field app, enforces single session, cross-surface token isolation, me permissions, phone change, refresh reuse, generation bump, and deactivation", async () => {
    await clearOtpForMobile(activeMobile);
    // 1. Sign in on sales web
    const c1 = await solveCaptcha("/sales/auth/v1");
    const l1 = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: activeMobile, captcha: c1 },
    });
    const ch1 = l1.json<{ challengeId: string }>().challengeId;
    const v1 = await app.inject({
      method: "POST",
      url: `/sales/auth/v1/challenge/${ch1}/otp/verify`,
      headers: salesCsrf(),
      payload: { code: await sentCode(activeMobile) },
    });
    expect(v1.statusCode).toBe(200);
    const webCookie = extractCookie(v1);

    // Verify /sales/me/v1 returns profile and ONLY sales.* permissions (admin.* ignored)
    const meWeb = await app.inject({
      method: "GET",
      url: "/sales/me/v1",
      headers: { cookie: webCookie, "x-geo": geoHeader() },
    });
    expect(meWeb.statusCode).toBe(200);
    const meData = meWeb.json<{
      employeeCode: string;
      name: string;
      levelLabel: string;
      permissions: string[];
      maskedMobile: string;
    }>();
    expect(meData.employeeCode).toBe("EMP002");
    expect(meData.name).toBe("Active Executive");
    expect(meData.levelLabel).toBe("State Head");
    expect(meData.maskedMobile).toBe("******3210");
    expect(meData.permissions).toContain("sales.leads.read");
    expect(meData.permissions).toContain("sales.custom.read");
    expect(meData.permissions).not.toContain("admin.employees.manage");

    // Sales cookie refused on /portal/auth/v1/me
    const portalWithSalesCookie = await app.inject({
      method: "GET",
      url: "/portal/auth/v1/me",
      headers: { cookie: webCookie, "x-geo": geoHeader() },
    });
    expect(portalWithSalesCookie.statusCode).toBe(401);

    // 2. Sign in on field app -> replaces sales web session!
    await clearOtpForMobile(activeMobile);
    const c2 = await solveCaptcha("/field/auth/v1");
    const l2 = await app.inject({
      method: "POST",
      url: "/field/auth/v1/login",
      headers: fieldHeaders(),
      payload: { mobile: activeMobile, captcha: c2 },
    });
    const ch2 = l2.json<{ challengeId: string }>().challengeId;
    const v2 = await app.inject({
      method: "POST",
      url: `/field/auth/v1/challenge/${ch2}/otp/verify`,
      headers: fieldHeaders(),
      payload: { code: await sentCode(activeMobile) },
    });
    expect(v2.statusCode).toBe(200);
    expect(v2.json().status).toBe("verified");

    const keys1 = deviceKey();
    const bind1 = await app.inject({
      method: "POST",
      url: "/field/auth/v1/device",
      headers: fieldHeaders(),
      payload: {
        challengeId: ch2,
        installId: "install-1",
        publicKey: exportKey(keys1),
        model: "Pixel 8",
        appVersion: "1.0.0",
      },
    });
    expect(bind1.statusCode).toBe(200);
    const pair1 = bind1.json<{
      deviceId: string;
      accessToken: string;
      refreshToken: string;
      employeeCode: string;
    }>();
    expect(pair1.accessToken.startsWith("slfa_")).toBe(true);
    expect(pair1.refreshToken.startsWith("slfr_")).toBe(true);

    // Older web session now gets SESSION_REPLACED
    const replacedWeb = await app.inject({
      method: "GET",
      url: "/sales/me/v1",
      headers: { cookie: webCookie, "x-geo": geoHeader() },
    });
    expect(replacedWeb.statusCode).toBe(401);
    expect(replacedWeb.json().code).toBe("SESSION_REPLACED");

    // Field bearer works on /field/me/v1
    const meField = await app.inject({
      method: "GET",
      url: "/field/me/v1",
      headers: { authorization: `Bearer ${pair1.accessToken}`, "x-geo": geoHeader() },
    });
    expect(meField.statusCode).toBe(200);
    expect(meField.json().employeeCode).toBe("EMP002");

    // Field token refused on /sales/me/v1, /app/auth/v1/session, /portal/auth/v1/me
    for (const url of ["/sales/me/v1", "/app/auth/v1/session", "/portal/auth/v1/me"]) {
      const wrongSurface = await app.inject({
        method: "GET",
        url,
        headers: { authorization: `Bearer ${pair1.accessToken}`, "x-geo": geoHeader() },
      });
      expect(wrongSurface.statusCode).toBe(401);
      expect(wrongSurface.json().code).toBe("FIELD_TOKEN_WRONG_SURFACE");
    }

    // 3. Refresh rotation + reuse detection
    const nonceRes = await app.inject({
      method: "POST",
      url: "/field/auth/v1/nonce",
      headers: fieldHeaders(),
      payload: { deviceId: pair1.deviceId, purpose: "refresh" },
    });
    expect(nonceRes.statusCode).toBe(200);
    const n1 = nonceRes.json<{ nonceId: string; nonce: string }>();
    const sig1 = sign(
      null,
      Buffer.from(`${n1.nonce}.${pair1.deviceId}.refresh`),
      keys1.privateKey,
    ).toString("base64");
    const ref1 = await app.inject({
      method: "POST",
      url: "/field/auth/v1/refresh",
      headers: fieldHeaders(),
      payload: { nonceId: n1.nonceId, signature: sig1, refreshToken: pair1.refreshToken },
    });
    expect(ref1.statusCode).toBe(200);
    const pair2 = ref1.json<{ accessToken: string; refreshToken: string }>();

    // Reuse old refreshToken -> revokes entire family
    const nonceRes2 = await app.inject({
      method: "POST",
      url: "/field/auth/v1/nonce",
      headers: fieldHeaders(),
      payload: { deviceId: pair1.deviceId, purpose: "refresh" },
    });
    const n2 = nonceRes2.json<{ nonceId: string; nonce: string }>();
    const sig2 = sign(
      null,
      Buffer.from(`${n2.nonce}.${pair1.deviceId}.refresh`),
      keys1.privateKey,
    ).toString("base64");
    const reuseRes = await app.inject({
      method: "POST",
      url: "/field/auth/v1/refresh",
      headers: fieldHeaders(),
      payload: { nonceId: n2.nonceId, signature: sig2, refreshToken: pair1.refreshToken },
    });
    expect(reuseRes.statusCode).toBe(401);
    expect(reuseRes.json().code).toBe("SESSION_EXPIRED");

    // Current access token from pair2 is also invalidated
    const afterReuse = await app.inject({
      method: "GET",
      url: "/field/me/v1",
      headers: { authorization: `Bearer ${pair2.accessToken}`, "x-geo": geoHeader() },
    });
    expect(afterReuse.statusCode).toBe(401);

    // 4. Phone change: new device sign-in revokes old device (row kept, status revoked)
    await clearOtpForMobile(activeMobile);
    const c3 = await solveCaptcha("/field/auth/v1");
    const l3 = await app.inject({
      method: "POST",
      url: "/field/auth/v1/login",
      headers: fieldHeaders(),
      payload: { mobile: activeMobile, captcha: c3 },
    });
    const ch3 = l3.json<{ challengeId: string }>().challengeId;
    await app.inject({
      method: "POST",
      url: `/field/auth/v1/challenge/${ch3}/otp/verify`,
      headers: fieldHeaders(),
      payload: { code: await sentCode(activeMobile) },
    });
    const keys2 = deviceKey();
    const bind2 = await app.inject({
      method: "POST",
      url: "/field/auth/v1/device",
      headers: fieldHeaders(),
      payload: {
        challengeId: ch3,
        installId: "install-2",
        publicKey: exportKey(keys2),
        model: "Pixel 9",
        appVersion: "1.0.0",
      },
    });
    expect(bind2.statusCode).toBe(200);
    const pair3 = bind2.json<{ deviceId: string; accessToken: string }>();

    const [oldDevice] = await owner.db
      .select()
      .from(salesDevices)
      .where(eq(salesDevices.id, pair1.deviceId));
    expect(oldDevice?.status).toBe("revoked");
    expect(oldDevice?.revokedReason).toBe("replaced");

    // 5. Generation bump mid-session ends session
    await owner.db
      .update(salesEmployees)
      .set({ generation: 1 })
      .where(eq(salesEmployees.id, activeEmpId));
    const afterGenBump = await app.inject({
      method: "GET",
      url: "/field/me/v1",
      headers: { authorization: `Bearer ${pair3.accessToken}`, "x-geo": geoHeader() },
    });
    expect(afterGenBump.statusCode).toBe(401);
    expect(afterGenBump.json().code).toBe("SESSION_EXPIRED");

    // 6. Retired role gives no permissions + deactivated mid-session ends session
    await clearOtpForMobile(activeMobile);
    await owner.db
      .update(salesEmployees)
      .set({ roleId: retiredRoleId })
      .where(eq(salesEmployees.id, activeEmpId));
    const c4 = await solveCaptcha("/sales/auth/v1");
    const l4 = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: activeMobile, captcha: c4 },
    });
    const ch4 = l4.json<{ challengeId: string }>().challengeId;
    const v4 = await app.inject({
      method: "POST",
      url: `/sales/auth/v1/challenge/${ch4}/otp/verify`,
      headers: salesCsrf(),
      payload: { code: await sentCode(activeMobile) },
    });
    const retiredCookie = extractCookie(v4);
    const meRetired = await app.inject({
      method: "GET",
      url: "/sales/me/v1",
      headers: { cookie: retiredCookie, "x-geo": geoHeader() },
    });
    expect(meRetired.statusCode).toBe(200);
    expect(meRetired.json().permissions).toEqual([]);

    // Deactivate mid-session -> ends session immediately
    await owner.db
      .update(salesEmployees)
      .set({
        status: "inactive",
        lastWorkingDate: "2025-12-01",
        deactivationReason: "left",
      })
      .where(eq(salesEmployees.id, activeEmpId));
    const afterDeactivate = await app.inject({
      method: "GET",
      url: "/sales/me/v1",
      headers: { cookie: retiredCookie, "x-geo": geoHeader() },
    });
    expect(afterDeactivate.statusCode).toBe(401);
    expect(afterDeactivate.json().code).toBe("SESSION_EXPIRED");

    // Restore activeEmp for subsequent tests if needed
    await owner.db
      .update(salesEmployees)
      .set({
        status: "active",
        roleId: execRoleId,
        lastWorkingDate: null,
        deactivationReason: null,
      })
      .where(eq(salesEmployees.id, activeEmpId));
  });

  it("enforces hierarchy + tail visibility (self, manager, tail, no chaining, removed, unrelated, peer) and performs fast for 2,000 employees as role app", async () => {
    // Build a clean subtree under a dedicated zonal manager M1, peer M2, tail target T1 -> T2
    const empBase = {
      levelId: zonalLevelId,
      roleId: mgrRoleId,
      dateOfJoining: "2025-01-01",
      workAddress: "Office",
      workCity: "Delhi",
      workPincode: "110001",
      zone: "North" as const,
      status: "active" as const,
    };

    const insertEmp = async (
      code: string,
      mobile: string,
      managerId: string,
      status: "active" | "inactive" = "active",
    ) => {
      const [row] = await owner.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          employeeCode: code,
          fullName: code,
          mobile,
          email: `${code.toLowerCase()}@sales.example`,
          managerId,
          status,
          ...(status === "inactive"
            ? { lastWorkingDate: "2025-05-01", deactivationReason: "left" }
            : {}),
        })
        .returning();
      return row!.id;
    };

    const m1 = await insertEmp("VIS_M1", "9100000001", topEmpId);
    const m1Child = await insertEmp("VIS_M1_C1", "9100000002", m1);
    await insertEmp("VIS_M1_C2", "9100000003", m1, "inactive");
    const m2Peer = await insertEmp("VIS_M2", "9100000004", topEmpId);
    await insertEmp("VIS_M2_C1", "9100000005", m2Peer);
    const t1 = await insertEmp("VIS_T1", "9100000006", topEmpId);
    await insertEmp("VIS_T1_C1", "9100000007", t1);
    const t2 = await insertEmp("VIS_T2", "9100000008", topEmpId);
    await insertEmp("VIS_T2_C1", "9100000009", t2);

    // M1 -> active tail T1; T1 -> active tail T2 (must NOT chain to M1); M1 -> removed tail M2
    await owner.db.insert(salesTailMappings).values([
      { viewerEmployeeId: m1, targetEmployeeId: t1, status: "active" },
      { viewerEmployeeId: t1, targetEmployeeId: t2, status: "active" },
      { viewerEmployeeId: m1, targetEmployeeId: m2Peer, status: "removed" },
    ]);

    const visibleFor = async (viewerId: string) => {
      const rows = await appDb.db
        .select({ code: salesEmployees.employeeCode })
        .from(salesEmployees)
        .where(visibleEmployeePredicate(salesEmployees.id, viewerId));
      return new Set(rows.map((r) => r.code));
    };

    // M1 sees self, own subtree (including inactive), and T1 + T1's subtree; NOT T2 (no chaining), NOT M2 (removed), NOT peer
    const m1Visible = await visibleFor(m1);
    expect([...m1Visible].sort()).toEqual([
      "VIS_M1",
      "VIS_M1_C1",
      "VIS_M1_C2",
      "VIS_T1",
      "VIS_T1_C1",
    ]);

    // Leaf employee sees only self
    expect([...(await visibleFor(m1Child))]).toEqual(["VIS_M1_C1"]);

    // Peer M2 sees only M2 and M2_C1 (unrelated manager sees none of M1/T1)
    expect([...(await visibleFor(m2Peer))].sort()).toEqual(["VIS_M2", "VIS_M2_C1"]);
    expect(m1Visible.has("VIS_M2_C1")).toBe(false);
    expect(m1Visible.has("VIS_T2")).toBe(false);
    expect(m1Visible.has("VIS_T2_C1")).toBe(false);

    const web = await createSalesRepository(appDb.db, config).createWebSession({
      employeeId: m1,
      generation: 0,
      expiresAt: new Date(Date.now() + 60000),
    });
    const cookie = await createSalesSessionManager(redis, config).issueWebSession({
      employeeId: m1,
      generation: 0,
      sessionId: web!.sessionId,
    });
    const readDay = (id: string) =>
      app.inject({
        method: "GET",
        url: "/sales/attendance/v1/day?employeeId=" + id,
        headers: {
          cookie: salesSessionCookieSettings(config).name + "=" + cookie.cookieValue,
          "x-geo": geoHeader() + ",real",
        },
      });
    expect((await readDay(t1)).statusCode).toBe(200);
    expect((await readDay(t2)).statusCode).toBe(404);
    expect((await readDay(m2Peer)).statusCode).toBe(404);
    expect((await readDay(randomUUID())).statusCode).toBe(404);

    // 2,000-employee performance check
    const bulkRows = Array.from({ length: 2000 }, (_, i) => ({
      ...empBase,
      employeeCode: `BULK_${String(i).padStart(4, "0")}`,
      fullName: `Bulk ${i}`,
      mobile: String(9200000000 + i),
      email: `bulk_${i}@sales.example`,
      managerId: i === 0 ? topEmpId : undefined,
    }));
    const inserted = await owner.db
      .insert(salesEmployees)
      .values(bulkRows.map((r) => ({ ...r, managerId: topEmpId })))
      .returning({ id: salesEmployees.id });

    // Re-parent into a 4-level tree under inserted[0]
    for (let i = 1; i < inserted.length; i++) {
      const parentIdx = Math.floor((i - 1) / 4);
      await owner.db
        .update(salesEmployees)
        .set({ managerId: inserted[parentIdx]!.id })
        .where(eq(salesEmployees.id, inserted[i]!.id));
    }

    const start = performance.now();
    const bulkVisible = await appDb.db.execute(
      sql`SELECT id FROM ${visibleEmployeeIdsSubquery(inserted[0]!.id)} AS v`,
    );
    const elapsedMs = performance.now() - start;
    expect((bulkVisible as unknown as Array<unknown>).length).toBe(2000);
    expect(elapsedMs).toBeLessThan(2000);
  }, 60_000);

  it("prefers active employee when an inactive former employee shares the same mobile", async () => {
    const sharedMobile = "9876543255";
    await owner.db.insert(salesEmployees).values([
      {
        employeeCode: "OLD_SHARED",
        fullName: "Former Employee",
        mobile: sharedMobile,
        email: "old_shared@sales.example",
        levelId: stateLevelId,
        roleId: execRoleId,
        managerId: topEmpId,
        zone: "West",
        state: "Maharashtra",
        dateOfJoining: "2024-01-01",
        workAddress: "Branch",
        workCity: "Pune",
        workPincode: "411001",
        status: "inactive",
        lastWorkingDate: "2024-12-01",
        deactivationReason: "left",
      },
      {
        employeeCode: "NEW_SHARED",
        fullName: "Current Employee",
        mobile: sharedMobile,
        email: "new_shared@sales.example",
        levelId: stateLevelId,
        roleId: execRoleId,
        managerId: topEmpId,
        zone: "West",
        state: "Maharashtra",
        dateOfJoining: "2025-01-01",
        workAddress: "Branch",
        workCity: "Pune",
        workPincode: "411001",
        status: "active",
      },
    ]);

    const c = await solveCaptcha("/sales/auth/v1");
    const l = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: sharedMobile, captcha: c },
    });
    expect(l.statusCode).toBe(200);
    const ch = l.json<{ challengeId: string }>().challengeId;
    const v = await app.inject({
      method: "POST",
      url: `/sales/auth/v1/challenge/${ch}/otp/verify`,
      headers: salesCsrf(),
      payload: { code: await sentCode(sharedMobile) },
    });
    expect(v.statusCode).toBe(200);
    const cookie = extractCookie(v);
    const me = await app.inject({
      method: "GET",
      url: "/sales/me/v1",
      headers: { cookie, "x-geo": geoHeader() },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().employeeCode).toBe("NEW_SHARED");
  });

  it("does not leak existence or block response when SMS sender rejects or hangs, and enforces per-mobile OTP limits across challenges", async () => {
    const mobileA = "9876543266";
    await owner.db.insert(salesEmployees).values({
      employeeCode: "SMS_EMP",
      fullName: "SMS Employee",
      mobile: mobileA,
      email: "sms_emp@sales.example",
      levelId: stateLevelId,
      roleId: execRoleId,
      managerId: topEmpId,
      zone: "West",
      state: "Maharashtra",
      dateOfJoining: "2025-01-01",
      workAddress: "Branch",
      workCity: "Pune",
      workPincode: "411001",
      status: "active",
    });

    // Rejecting SMS sender: returns 200 identical to unknown mobile and audits otp.send_failed without mobile
    const rejectApp = await buildApp(config, {
      database: appDb,
      redis,
      smsSender: {
        available: () => true,
        send: async () => {
          throw new Error(`gateway failure for ${mobileA}`);
        },
      },
    });
    await rejectApp.ready();
    try {
      const c1 = await solveCaptcha("/sales/auth/v1");
      const r1 = await rejectApp.inject({
        method: "POST",
        url: "/sales/auth/v1/login",
        headers: salesCsrf(),
        payload: { mobile: mobileA, captcha: c1 },
      });
      expect(r1.statusCode).toBe(200);
      await new Promise((r) => setTimeout(r, 50));
      const failedAudits = await owner.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "sales.auth.otp.send_failed"));
      expect(failedAudits.length).toBeGreaterThan(0);
      expect(JSON.stringify(failedAudits)).not.toContain(mobileA);
    } finally {
      await rejectApp.close();
    }

    // Hanging SMS sender: does not block login response
    const hangApp = await buildApp(config, {
      database: appDb,
      redis,
      smsSender: {
        available: () => true,
        send: () => new Promise<void>(() => {}),
      },
    });
    await hangApp.ready();
    try {
      await clearOtpForMobile(mobileA);
      const c2 = await solveCaptcha("/sales/auth/v1");
      const start = performance.now();
      const r2 = await hangApp.inject({
        method: "POST",
        url: "/sales/auth/v1/login",
        headers: salesCsrf(),
        payload: { mobile: mobileA, captcha: c2 },
      });
      expect(r2.statusCode).toBe(200);
      expect(performance.now() - start).toBeLessThan(1000);

      // Per-mobile cooldown across challenges: immediate second login for same mobile hits 429 OTP_RESEND_COOLDOWN
      const c3 = await solveCaptcha("/sales/auth/v1");
      const r3 = await hangApp.inject({
        method: "POST",
        url: "/sales/auth/v1/login",
        headers: salesCsrf(),
        payload: { mobile: mobileA, captcha: c3 },
      });
      expect(r3.statusCode).toBe(429);
      expect(r3.json().code).toBe("OTP_RESEND_COOLDOWN");
    } finally {
      await hangApp.close();
    }
  });

  it("returns SESSION_REPLACED on field refresh and nonce after web sign-in, and handles concurrent refresh vs web sign-in without 5xx", async () => {
    await clearOtpForMobile(activeMobile);
    // Field sign-in
    const cf = await solveCaptcha("/field/auth/v1");
    const lf = await app.inject({
      method: "POST",
      url: "/field/auth/v1/login",
      headers: fieldHeaders(),
      payload: { mobile: activeMobile, captcha: cf },
    });
    const chf = lf.json<{ challengeId: string }>().challengeId;
    await app.inject({
      method: "POST",
      url: `/field/auth/v1/challenge/${chf}/otp/verify`,
      headers: fieldHeaders(),
      payload: { code: await sentCode(activeMobile) },
    });
    const keys = deviceKey();
    const bound = await app.inject({
      method: "POST",
      url: "/field/auth/v1/device",
      headers: fieldHeaders(),
      payload: {
        challengeId: chf,
        installId: "install-race",
        publicKey: exportKey(keys),
        model: "Pixel",
        appVersion: "1.0.0",
      },
    });
    const { deviceId, refreshToken } = bound.json<{ deviceId: string; refreshToken: string }>();

    // Prepare nonce before web sign-in
    const nonceBefore = await app.inject({
      method: "POST",
      url: "/field/auth/v1/nonce",
      headers: fieldHeaders(),
      payload: { deviceId, purpose: "refresh" },
    });
    const nb = nonceBefore.json<{ nonceId: string; nonce: string }>();
    const sigBefore = sign(
      null,
      Buffer.from(`${nb.nonce}.${deviceId}.refresh`),
      keys.privateKey,
    ).toString("base64");

    // Web sign-in replaces field session
    await clearOtpForMobile(activeMobile);
    const cw = await solveCaptcha("/sales/auth/v1");
    const lw = await app.inject({
      method: "POST",
      url: "/sales/auth/v1/login",
      headers: salesCsrf(),
      payload: { mobile: activeMobile, captcha: cw },
    });
    const chw = lw.json<{ challengeId: string }>().challengeId;
    const vw = await app.inject({
      method: "POST",
      url: `/sales/auth/v1/challenge/${chw}/otp/verify`,
      headers: salesCsrf(),
      payload: { code: await sentCode(activeMobile) },
    });
    expect(vw.statusCode).toBe(200);

    // Field refresh after web sign-in -> 401 SESSION_REPLACED
    const refAfterWeb = await app.inject({
      method: "POST",
      url: "/field/auth/v1/refresh",
      headers: fieldHeaders(),
      payload: { nonceId: nb.nonceId, signature: sigBefore, refreshToken },
    });
    expect(refAfterWeb.statusCode).toBe(401);
    expect(refAfterWeb.json().code).toBe("SESSION_REPLACED");

    // Concurrent refresh vs web sign-in across 3 rounds: no 5xx, at most 1 active session
    for (let round = 0; round < 3; round++) {
      await clearOtpForMobile(activeMobile);
      const cA = await solveCaptcha("/field/auth/v1");
      const lA = await app.inject({
        method: "POST",
        url: "/field/auth/v1/login",
        headers: fieldHeaders(),
        payload: { mobile: activeMobile, captcha: cA },
      });
      expect(lA.statusCode, lA.body).toBe(200);
      const chA = lA.json<{ challengeId: string }>().challengeId;
      await app.inject({
        method: "POST",
        url: `/field/auth/v1/challenge/${chA}/otp/verify`,
        headers: fieldHeaders(),
        payload: { code: await sentCode(activeMobile) },
      });
      const kA = deviceKey();
      const bA = await app.inject({
        method: "POST",
        url: "/field/auth/v1/device",
        headers: fieldHeaders(),
        payload: {
          challengeId: chA,
          installId: `race-${round}`,
          publicKey: exportKey(kA),
          model: "Pixel",
          appVersion: "1.0.0",
        },
      });
      const { deviceId: dA, refreshToken: rtA } = bA.json<{
        deviceId: string;
        refreshToken: string;
      }>();
      const nA = (
        await app.inject({
          method: "POST",
          url: "/field/auth/v1/nonce",
          headers: fieldHeaders(),
          payload: { deviceId: dA, purpose: "refresh" },
        })
      ).json<{ nonceId: string; nonce: string }>();
      const sA = sign(null, Buffer.from(`${nA.nonce}.${dA}.refresh`), kA.privateKey).toString(
        "base64",
      );

      await clearOtpForMobile(activeMobile);
      const cB = await solveCaptcha("/sales/auth/v1");
      const lB = await app.inject({
        method: "POST",
        url: "/sales/auth/v1/login",
        headers: salesCsrf(),
        payload: { mobile: activeMobile, captcha: cB },
      });
      expect(lB.statusCode, lB.body).toBe(200);
      const chB = lB.json<{ challengeId: string }>().challengeId;
      const otpB = await sentCode(activeMobile);

      const [resRef, resWeb] = await Promise.all([
        app.inject({
          method: "POST",
          url: "/field/auth/v1/refresh",
          headers: fieldHeaders(),
          payload: { nonceId: nA.nonceId, signature: sA, refreshToken: rtA },
        }),
        app.inject({
          method: "POST",
          url: `/sales/auth/v1/challenge/${chB}/otp/verify`,
          headers: salesCsrf(),
          payload: { code: otpB },
        }),
      ]);
      expect(resRef.statusCode).toBeLessThan(500);
      expect(resWeb.statusCode).toBeLessThan(500);

      const activeSessions = await owner.db
        .select()
        .from(salesSessions)
        .where(and(eq(salesSessions.employeeId, activeEmpId), eq(salesSessions.status, "active")));
      expect(activeSessions.length).toBeLessThanOrEqual(1);
    }
  });

  it("isolates SALES_ORIGIN and PORTAL_ORIGIN CORS and refuses sales sign-in in production when SALES_ORIGIN is unset", async () => {
    const distinctSalesOrigin = "https://sales.example.com";
    const corsApp = await buildApp(
      { ...config, SALES_ORIGIN: distinctSalesOrigin },
      { database: appDb, redis },
    );
    await corsApp.ready();
    try {
      const salesWithSalesOrigin = await corsApp.inject({
        method: "GET",
        url: "/sales/auth/v1/captcha",
        headers: { origin: distinctSalesOrigin },
      });
      expect(salesWithSalesOrigin.statusCode).toBe(200);
      expect(salesWithSalesOrigin.headers["access-control-allow-origin"]).toBe(distinctSalesOrigin);

      const portalWithSalesOrigin = await corsApp.inject({
        method: "GET",
        url: "/portal/auth/v1/captcha",
        headers: { origin: distinctSalesOrigin },
      });
      expect(portalWithSalesOrigin.statusCode).toBe(403);
      expect(portalWithSalesOrigin.json().code).toBe("ORIGIN_FORBIDDEN");

      const salesWithPortalOrigin = await corsApp.inject({
        method: "GET",
        url: "/sales/auth/v1/captcha",
        headers: { origin: config.PORTAL_ORIGIN },
      });
      expect(salesWithPortalOrigin.statusCode).toBe(403);
      expect(salesWithPortalOrigin.json().code).toBe("ORIGIN_FORBIDDEN");
    } finally {
      await corsApp.close();
    }

    const prodNoSalesOrigin = await buildApp(
      { ...config, DEPLOY_ENV: "production", SALES_ORIGIN: undefined, SMS_TRANSPORT: "gateway" },
      { database: appDb, redis, smsSender: { available: () => true, send: async () => {} } },
    );
    await prodNoSalesOrigin.ready();
    try {
      const res = await prodNoSalesOrigin.inject({
        method: "POST",
        url: "/sales/auth/v1/login",
        headers: salesCsrf(),
        payload: { mobile: activeMobile, captcha: { id: randomUUID(), answer: "12345" } },
      });
      // In production without SALES_ORIGIN, CSRF rejects with 403 or service rejects with 503
      expect([403, 503]).toContain(res.statusCode);
    } finally {
      await prodNoSalesOrigin.close();
    }
  });
});
