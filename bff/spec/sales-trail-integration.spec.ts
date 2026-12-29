import { generateKeyPairSync, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import {
  createSalesSessionManager,
  salesSessionCookieSettings,
} from "../src/modules/sales/auth.js";
import { createSalesRepository } from "../src/modules/sales/repository.js";
import { istDateString, trackingWindow } from "../src/modules/sdk/attendance.js";
import {
  attendanceEvents,
  attendanceTrackingSettings,
  SALES_CLIENT_ID,
  sdkClients,
} from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import {
  auditLog,
  backofficeRoles,
  salesEmployees,
  salesLevels,
  salesTailMappings,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales trail integration: container runtime unavailable.");
}

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const deviceKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const exportKey = (keys: ReturnType<typeof deviceKey>) =>
  keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");

describe.skipIf(!available)(
  "SALES-9 Employee Location Trail (Postgres as role app + Redis)",
  () => {
    let pg: StartedPostgreSqlContainer;
    let cache: StartedTestContainer;
    let owner: ReturnType<typeof createDatabase>;
    let appDb: ReturnType<typeof createDatabase>;
    let redis: ReturnType<typeof createRedis>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let nowMs = Date.now();
    const config = testConfig();

    let topId: string;
    let empAId: string;
    let empBId: string;
    let peerMgrId: string;
    let tailMgrId: string;
    const partnerSecret = randomUUID();

    function geoHeader(now = Date.now()) {
      return `19.076,72.8777,10,${now},precise,real`;
    }

    async function signInField(employeeId: string) {
      const repo = createSalesRepository(appDb.db, config);
      const sessions = createSalesSessionManager(redis, config);
      const device = await repo.bindFieldDeviceAndCreateSession({
        employeeId,
        generation: 0,
        installId: randomUUID(),
        model: "Pixel",
        appVersion: "1.0.0",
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
      return {
        headers: { authorization: `Bearer ${access}`, "x-geo": geoHeader() },
        deviceId: device!.deviceId,
      };
    }

    async function issueFieldSdk(fieldHeaders: Record<string, string>) {
      const res = await app.inject({
        method: "POST",
        url: "/field/attendance/v1/sdk-session",
        headers: fieldHeaders,
        payload: {},
      });
      expect(res.statusCode).toBe(201);
      return res.json() as {
        token: string;
        trackingIntervalMinutes: number;
        trackingEndTime: string;
      };
    }

    beforeAll(async () => {
      pg = await new PostgreSqlContainer("postgres:16").start();
      cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
      const ownerUri = pg.getConnectionUri();
      config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
      owner = createDatabase({ ...config, DATABASE_URL: ownerUri });

      const sqlClient = postgres(ownerUri, { max: 1 });
      await sqlClient`CREATE ROLE app LOGIN PASSWORD 'app_pass'`;
      await sqlClient`CREATE ROLE admin_app LOGIN PASSWORD 'admin_pass'`;
      await migrate(owner.db, { migrationsFolder: drizzleDir });
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await sqlClient
          .unsafe(await readFile(new URL(`../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
      await sqlClient.end();

      const parsed = new URL(ownerUri);
      parsed.username = "app";
      parsed.password = "app_pass";
      config.DATABASE_URL = parsed.toString();
      appDb = createDatabase(config);
      redis = createRedis(config);
      await redis.connect();

      const levels = await owner.db.select().from(salesLevels);
      const topLevelId = levels.find((l) => l.rank === 1)!.id;
      const repLevelId = levels.find((l) => l.rank === 2)!.id;
      const roles = await owner.db
        .select()
        .from(backofficeRoles)
        .where(eq(backofficeRoles.portal, "sales"));
      const roleId = roles.find((r) => r.name === "sales_executive")!.id;

      const empBase = {
        levelId: repLevelId,
        roleId,
        zone: "West" as const,
        dateOfJoining: "2026-01-01",
        workAddress: "Office",
        workCity: "Mumbai",
        workPincode: "400001",
        status: "active" as const,
      };

      const [top] = await owner.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          levelId: topLevelId,
          zone: null,
          employeeCode: "T_TOP",
          fullName: "Top Head",
          mobile: "9000000001",
          email: "top@sales.example",
        })
        .returning({ id: salesEmployees.id });
      topId = top!.id;

      const [peerMgr] = await owner.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          managerId: topId,
          employeeCode: "T_PEER_MGR",
          fullName: "Peer Manager",
          mobile: "9000000002",
          email: "peer@sales.example",
        })
        .returning({ id: salesEmployees.id });
      peerMgrId = peerMgr!.id;

      const [tailMgr] = await owner.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          managerId: topId,
          employeeCode: "T_TAIL_MGR",
          fullName: "Tail Manager",
          mobile: "9000000003",
          email: "tail@sales.example",
        })
        .returning({ id: salesEmployees.id });
      tailMgrId = tailMgr!.id;

      const [empA] = await owner.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          managerId: topId,
          employeeCode: "T_EMP_A",
          fullName: "Emp A",
          mobile: "9000000004",
          email: "empa@sales.example",
        })
        .returning({ id: salesEmployees.id });
      empAId = empA!.id;

      const [empB] = await owner.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          managerId: peerMgrId,
          employeeCode: "T_EMP_B",
          fullName: "Emp B",
          mobile: "9000000005",
          email: "empb@sales.example",
        })
        .returning({ id: salesEmployees.id });
      empBId = empB!.id;

      await owner.db.insert(salesTailMappings).values({
        viewerEmployeeId: tailMgrId,
        targetEmployeeId: empAId,
        status: "active",
      });

      await owner.db.insert(sdkClients).values({
        tenant: "rudra",
        name: "Partner Client",
        clientId: "partner-trail-client",
        secretHash: await hashPassword(partnerSecret),
        allowedJourneys: ["location"],
        allowedOrigins: ["https://partner.example.test"],
        status: "active",
      });

      app = await buildApp(config, {
        database: appDb,
        redis,
      });
    });

    afterAll(async () => {
      await app?.close();
      redis?.disconnect();
      await appDb?.close();
      await owner?.close();
      await cache?.stop();
      await pg?.stop();
    });

    it("enforces app role grants with no DELETE on attendance_tracking_settings or sdk_location_points", async () => {
      const res = await appDb.db.execute(sql`
      SELECT
        has_table_privilege('app', 'public.attendance_tracking_settings', 'SELECT') AS can_sel_set,
        has_table_privilege('app', 'public.attendance_tracking_settings', 'DELETE') AS can_del_set,
        has_table_privilege('app', 'public.sdk_location_points', 'INSERT') AS can_ins_pts,
        has_table_privilege('app', 'public.sdk_location_points', 'DELETE') AS can_del_pts
    `);
      const row = res[0] as Record<string, boolean>;
      expect(row.can_sel_set).toBe(true);
      expect(row.can_del_set).toBe(false);
      expect(row.can_ins_pts).toBe(true);
      expect(row.can_del_pts).toBe(false);
    });

    it("handles mixed batches, clock skew, address validation, idempotent resend, and new device", async () => {
      nowMs = Date.now();
      const yesterday = istDateString(nowMs - 86_400_000);
      const p1In = Date.parse(`${yesterday}T10:00:00+05:30`);
      const p1Out = Date.parse(`${yesterday}T12:00:00+05:30`);
      const p2In = Date.parse(`${yesterday}T13:00:00+05:30`);
      const p2Out = Date.parse(`${yesterday}T15:00:00+05:30`);

      await owner.db.insert(attendanceEvents).values([
        {
          clientId: SALES_CLIENT_ID,
          subject: empAId,
          eventType: "check_in",
          eventDate: yesterday,
          lat: 19,
          lon: 72,
          accuracy: 10,
          createdAt: new Date(p1In),
        },
        {
          clientId: SALES_CLIENT_ID,
          subject: empAId,
          eventType: "check_out",
          eventDate: yesterday,
          lat: 19,
          lon: 72,
          accuracy: 10,
          createdAt: new Date(p1Out),
        },
        {
          clientId: SALES_CLIENT_ID,
          subject: empAId,
          eventType: "check_in",
          eventDate: yesterday,
          lat: 19,
          lon: 72,
          accuracy: 10,
          createdAt: new Date(p2In),
        },
        {
          clientId: SALES_CLIENT_ID,
          subject: empAId,
          eventType: "check_out",
          eventDate: yesterday,
          lat: 19,
          lon: 72,
          accuracy: 10,
          createdAt: new Date(p2Out),
        },
      ]);

      // Another employee's punch must never count for empA
      await owner.db.insert(attendanceEvents).values({
        clientId: SALES_CLIENT_ID,
        subject: empBId,
        eventType: "check_in",
        eventDate: yesterday,
        lat: 19,
        lon: 72,
        accuracy: 10,
        createdAt: new Date(Date.parse(`${yesterday}T08:00:00+05:30`)),
      });

      const { headers: field1 } = await signInField(empAId);
      const sdk1 = await issueFieldSdk(field1);
      expect(sdk1.trackingIntervalMinutes).toBe(5);
      expect(sdk1.trackingEndTime).toBe("20:00");

      // Control characters in address refuse the malformed request as a whole
      const badAddr = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${sdk1.token}`, "x-geo": geoHeader() },
        payload: {
          points: [
            {
              deviceId: "ignored",
              seq: 1,
              lat: 19.076,
              lon: 72.877,
              accuracyM: 10,
              fixTime: new Date(p1In + 30 * 60_000).toISOString(),
              provider: "gps",
              isMock: false,
              address: "Bad\nAddress",
            },
          ],
        },
      });
      expect(badAddr.statusCode).toBe(422);

      // A sequence number the column cannot hold is refused, not a server error
      const bigSeq = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${sdk1.token}`, "x-geo": geoHeader() },
        payload: {
          points: [
            {
              deviceId: "ignored",
              seq: 2_147_483_648,
              lat: 19.076,
              lon: 72.877,
              accuracyM: 10,
              fixTime: new Date(p1In + 30 * 60_000).toISOString(),
              provider: "gps",
              isMock: false,
            },
          ],
        },
      });
      expect(bigSeq.statusCode).toBe(422);

      // Mixed batch:
      // seq 1: inside Period 1 (10:30 IST) with address -> accepted
      // seq 2: 90s before Period 1 check-in (within 2m skew) without address -> accepted
      // seq 3: during break (12:30 IST) -> skipped OUTSIDE_PUNCH
      // seq 4: 90s after Period 2 check-out (within 2m skew) -> accepted
      // seq 5: 5m ahead of now (> 2m future skew) -> skipped FUTURE_TIME
      // seq 6: 8 days old -> skipped TOO_OLD
      const batchPayload = {
        points: [
          {
            deviceId: "d1",
            seq: 1,
            lat: 19.076,
            lon: 72.877,
            accuracyM: 10,
            fixTime: new Date(p1In + 30 * 60_000).toISOString(),
            provider: "gps",
            isMock: false,
            address: "Andheri East, Mumbai",
          },
          {
            deviceId: "d1",
            seq: 2,
            lat: 19.077,
            lon: 72.878,
            accuracyM: 10,
            fixTime: new Date(p1In - 90_000).toISOString(),
            provider: "gps",
            isMock: false,
          },
          {
            deviceId: "d1",
            seq: 3,
            lat: 19.078,
            lon: 72.879,
            accuracyM: 10,
            fixTime: new Date(p1Out + 30 * 60_000).toISOString(),
            provider: "gps",
            isMock: false,
          },
          {
            deviceId: "d1",
            seq: 4,
            lat: 19.079,
            lon: 72.88,
            accuracyM: 10,
            fixTime: new Date(p2Out + 90_000).toISOString(),
            provider: "gps",
            isMock: false,
          },
          {
            deviceId: "d1",
            seq: 5,
            lat: 19.08,
            lon: 72.881,
            accuracyM: 10,
            fixTime: new Date(Date.now() + 5 * 60_000).toISOString(),
            provider: "gps",
            isMock: false,
          },
          {
            deviceId: "d1",
            seq: 6,
            lat: 19.081,
            lon: 72.882,
            accuracyM: 10,
            fixTime: new Date(Date.now() - 8 * 86_400_000).toISOString(),
            provider: "gps",
            isMock: false,
          },
        ],
      };

      const res1 = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${sdk1.token}`, "x-geo": geoHeader() },
        payload: batchPayload,
      });
      expect(res1.statusCode).toBe(200);
      expect(res1.json()).toEqual({
        accepted: 3,
        duplicates: 0,
        skipped: 3,
        skippedPoints: [
          { seq: 3, reason: "OUTSIDE_PUNCH" },
          { seq: 5, reason: "FUTURE_TIME" },
          { seq: 6, reason: "TOO_OLD" },
        ],
      });

      // Idempotent resend
      const res2 = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${sdk1.token}`, "x-geo": geoHeader() },
        payload: batchPayload,
      });
      expect(res2.statusCode).toBe(200);
      expect(res2.json()).toEqual({
        accepted: 0,
        duplicates: 3,
        skipped: 3,
        skippedPoints: [
          { seq: 3, reason: "OUTSIDE_PUNCH" },
          { seq: 5, reason: "FUTURE_TIME" },
          { seq: 6, reason: "TOO_OLD" },
        ],
      });

      // New device of same employee: seq=1 does not collide with old device's seq=1
      const { headers: field2 } = await signInField(empAId);
      const sdk2 = await issueFieldSdk(field2);
      const newDevRes = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${sdk2.token}`, "x-geo": geoHeader() },
        payload: {
          points: [
            {
              deviceId: "ignored",
              seq: 1,
              lat: 19.082,
              lon: 72.883,
              accuracyM: 8,
              fixTime: new Date(p2In + 30 * 60_000).toISOString(),
              provider: "gps",
              isMock: false,
            },
          ],
        },
      });
      expect(newDevRes.statusCode).toBe(200);
      expect(newDevRes.json()).toEqual({
        accepted: 1,
        duplicates: 0,
        skipped: 0,
        skippedPoints: [],
      });

      // Audit log must never contain coordinates or address
      const audits = await owner.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "sales.attendance.trail"));
      expect(audits.length).toBeGreaterThan(0);
      const serialized = JSON.stringify(audits.map((a) => a.meta));
      expect(serialized).not.toContain("Andheri East");
      expect(serialized).not.toContain("19.076");
      expect(serialized).not.toContain("72.877");
    });

    it("handles offline points the next day, open punch yesterday, IST midnight, and end-time change", async () => {
      const yesterday = istDateString(nowMs - 86_400_000);
      const today = istDateString(nowMs);
      await owner.db.insert(attendanceEvents).values({
        clientId: SALES_CLIENT_ID,
        subject: empBId,
        eventType: "check_in",
        eventDate: yesterday,
        lat: 19,
        lon: 72,
        accuracy: 10,
        createdAt: new Date(`${yesterday}T18:00:00+05:30`),
      });

      const { headers: fieldB } = await signInField(empBId);
      const sdkB = await issueFieldSdk(fieldB);

      // Points from yesterday:
      // seq 1: 23:55 IST on yesterday -> AFTER_END_TIME (20:00 IST)
      // seq 2: 00:05 IST on today -> IST midnight rolled to today, where empB has NO punch -> OUTSIDE_PUNCH
      // seq 3: 19:00 IST on yesterday -> accepted (open punch yesterday before 20:00 IST)
      const res = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${sdkB.token}`, "x-geo": geoHeader() },
        payload: {
          points: [
            {
              deviceId: "b1",
              seq: 1,
              lat: 19.1,
              lon: 72.8,
              accuracyM: 10,
              fixTime: new Date(`${yesterday}T23:55:00+05:30`).toISOString(),
              provider: "gps",
              isMock: false,
            },
            {
              deviceId: "b1",
              seq: 2,
              lat: 19.1,
              lon: 72.8,
              accuracyM: 10,
              fixTime: new Date(`${today}T00:05:00+05:30`).toISOString(),
              provider: "gps",
              isMock: false,
            },
            {
              deviceId: "b1",
              seq: 3,
              lat: 19.1,
              lon: 72.8,
              accuracyM: 10,
              fixTime: new Date(`${yesterday}T19:00:00+05:30`).toISOString(),
              provider: "gps",
              isMock: false,
            },
          ],
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        accepted: 1,
        duplicates: 0,
        skipped: 2,
        skippedPoints: [
          { seq: 1, reason: "AFTER_END_TIME" },
          { seq: 2, reason: "OUTSIDE_PUNCH" },
        ],
      });

      // Change end time in DB from 20:00 to 00:01 IST while today is in progress
      await owner.db
        .insert(attendanceTrackingSettings)
        .values({
          effectiveFrom: istDateString(Date.now()),
          trackingIntervalMinutes: 5,
          trackingEndTime: "00:01",
        })
        .onConflictDoUpdate({
          target: attendanceTrackingSettings.effectiveFrom,
          set: { trackingIntervalMinutes: 5, trackingEndTime: "00:01" },
        });

      const sdkAfterChange = await issueFieldSdk(fieldB);
      expect(sdkAfterChange.trackingEndTime).toBe("00:01");
      expect(trackingWindow(today, true, Date.now(), "00:01").shouldTrack).toBe(false);

      // The day before keeps the end time it had, so no false gap or lost point appears there.
      const endTimeOn = async (date: string) =>
        (
          await app.inject({
            method: "GET",
            url: `/field/trail/v1/day?date=${date}`,
            headers: fieldB,
          })
        ).json().trackingEndTime;
      expect(await endTimeOn(today)).toBe("00:01");
      expect(await endTimeOn(yesterday)).toBe("20:00");

      // Late end time, so the next test works at any hour of the day
      await owner.db
        .update(attendanceTrackingSettings)
        .set({ trackingIntervalMinutes: 5, trackingEndTime: "23:59" })
        .where(eq(attendanceTrackingSettings.effectiveFrom, istDateString(Date.now())));
    });

    it("reads trail day with gaps at start/middle/end/today, enforces visibility, and audits without coords", async () => {
      const yesterday = istDateString(nowMs - 86_400_000);
      const today = istDateString(nowMs);
      const todayIn = Date.now() - 30 * 60_000;
      await owner.db.insert(attendanceEvents).values({
        clientId: SALES_CLIENT_ID,
        subject: empAId,
        eventType: "check_in",
        eventDate: today,
        lat: 19,
        lon: 72,
        accuracy: 10,
        createdAt: new Date(todayIn),
      });
      const { headers: empAField } = await signInField(empAId);
      const empASdk = await issueFieldSdk(empAField);
      const todayPtRes = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${empASdk.token}`, "x-geo": geoHeader() },
        payload: {
          points: [
            {
              deviceId: "d-today",
              seq: 1,
              lat: 19.085,
              lon: 72.885,
              accuracyM: 10,
              fixTime: new Date(todayIn + 15 * 60_000).toISOString(),
              provider: "gps",
              isMock: false,
            },
          ],
        },
      });
      expect(todayPtRes.statusCode).toBe(200);
      expect(todayPtRes.json().accepted).toBe(1);

      const webSession = await createSalesRepository(appDb.db, config).createWebSession({
        employeeId: tailMgrId,
        generation: 0,
        expiresAt: new Date(Date.now() + 60_000),
      });
      const cookie = await createSalesSessionManager(redis, config).issueWebSession({
        employeeId: tailMgrId,
        generation: 0,
        sessionId: webSession!.sessionId,
      });
      const tailHeaders = {
        cookie: `${salesSessionCookieSettings(config).name}=${cookie.cookieValue}`,
        "x-geo": geoHeader(),
      };

      const visibleRes = await app.inject({
        method: "GET",
        url: `/sales/trail/v1/day?employeeId=${empAId}&date=${yesterday}`,
        headers: tailHeaders,
      });
      expect(visibleRes.statusCode).toBe(200);
      const body = visibleRes.json();
      expect(body.employeeId).toBe(empAId);
      expect(body.periods).toHaveLength(2);
      expect(body.periods[0].open).toBe(false);
      expect(body.periods[1].open).toBe(false);
      expect(body.gaps.length).toBeGreaterThanOrEqual(4);
      expect(body.points.map((p: { address: string | null }) => p.address)).toContain(
        "Andheri East, Mumbai",
      );

      // Today's open period runs to now, not 20:00 IST, and detects start+end gaps
      const todayRes = await app.inject({
        method: "GET",
        url: `/sales/trail/v1/day?employeeId=${empAId}&date=${today}`,
        headers: tailHeaders,
      });
      expect(todayRes.statusCode).toBe(200);
      const todayBody = todayRes.json();
      expect(todayBody.periods).toHaveLength(1);
      expect(todayBody.periods[0].open).toBe(true);
      const endedAtMs = Date.parse(todayBody.periods[0].endedAt);
      expect(endedAtMs).toBeLessThanOrEqual(Date.now());
      expect(endedAtMs).toBeGreaterThan(todayIn);
      expect(todayBody.gaps.length).toBe(2);

      // Peer manager cannot see empA (same 404 as unknown employee)
      const { headers: peerField } = await signInField(peerMgrId);
      const hiddenRes = await app.inject({
        method: "GET",
        url: `/field/trail/v1/day?employeeId=${empAId}&date=${yesterday}`,
        headers: peerField,
      });
      const unknownRes = await app.inject({
        method: "GET",
        url: `/field/trail/v1/day?employeeId=${randomUUID()}&date=${yesterday}`,
        headers: peerField,
      });
      expect(hiddenRes.statusCode).toBe(404);
      expect(unknownRes.statusCode).toBe(404);
      expect(hiddenRes.json().code).toBe(unknownRes.json().code);

      // Audit log for sales.trail.day has no coordinates or address
      const readAudits = await owner.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "sales.trail.day"));
      expect(readAudits.length).toBeGreaterThan(0);
      const serialized = JSON.stringify(readAudits.map((a) => a.meta));
      expect(serialized).not.toContain("Andheri East");
      expect(serialized).not.toContain("19.076");
    });

    it("keeps partner SDK trail upload unchanged in shape, status, and batch refusal", async () => {
      const basic = Buffer.from(`partner-trail-client:${partnerSecret}`).toString("base64");
      const sess = await app.inject({
        method: "POST",
        url: "/partner/sdk/v1/sessions",
        headers: { authorization: `Basic ${basic}` },
        payload: { subject: "partner-user-1", journeys: ["location"] },
      });
      expect(sess.statusCode).toBe(201);
      const token = sess.json().token as string;

      const okRes = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          points: [
            {
              deviceId: "p-dev-1",
              seq: 1,
              lat: 28.6,
              lon: 77.2,
              accuracyM: 12,
              fixTime: new Date().toISOString(),
              provider: "fused",
              isMock: false,
            },
          ],
        },
      });
      expect(okRes.statusCode).toBe(200);
      expect(Object.keys(okRes.json()).sort()).toEqual(["accepted", "duplicates"]);
      expect(okRes.json()).toEqual({ accepted: 1, duplicates: 0 });

      // Future skew > 5 min still refuses entire batch with 422
      const badRes = await app.inject({
        method: "POST",
        url: "/sdk/location/v1/trail",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          points: [
            {
              deviceId: "p-dev-1",
              seq: 2,
              lat: 28.6,
              lon: 77.2,
              accuracyM: 12,
              fixTime: new Date().toISOString(),
              provider: "fused",
              isMock: false,
            },
            {
              deviceId: "p-dev-1",
              seq: 3,
              lat: 28.6,
              lon: 77.2,
              accuracyM: 12,
              fixTime: new Date(Date.now() + 10 * 60_000).toISOString(),
              provider: "fused",
              isMock: false,
            },
          ],
        },
      });
      expect(badRes.statusCode).toBe(422);
      expect(badRes.json().code).toBe("SDK_TRAIL_INVALID");
    });
  },
);
