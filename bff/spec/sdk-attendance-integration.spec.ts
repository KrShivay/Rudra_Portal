import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { crc32 } from "node:zlib";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { istDateString } from "../src/modules/sdk/attendance.js";
import { buildApp } from "../src/app.js";
import {
  attendanceGeofencePoints,
  attendanceGeofenceSettings,
  sdkClients,
  sdkFiles,
} from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sdk attendance integration: container runtime unavailable.");
}

function makePngChunk(kind: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(kind, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData) >>> 0, 0);
  return Buffer.concat([len, typeAndData, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeInt32BE(1, 0);
ihdr.writeInt32BE(1, 4);
ihdr[8] = 8;
ihdr[9] = 2;

const validPng = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  makePngChunk("IHDR", ihdr),
  makePngChunk("IDAT", Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01])),
  makePngChunk("IEND", Buffer.alloc(0)),
]);

describe.skipIf(!available)("SDK Attendance BFF integration (Postgres + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const config = testConfig();
  const clientSecret = randomUUID();
  const fakeNowMs = Date.now();

  async function issueToken(subject: string, journeys = ["attendance"]) {
    const basic = Buffer.from(`att-client:${clientSecret}`).toString("base64");
    const res = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: `Basic ${basic}` },
      payload: { subject, journeys },
    });
    expect(res.statusCode).toBe(201);
    return (res.json() as { token: string }).token;
  }

  async function uploadSelfie(token: string) {
    const res = await app.inject({
      method: "POST",
      url: "/sdk/files/v1",
      headers: { authorization: `Bearer ${token}`, "content-type": "image/png" },
      payload: validPng,
    });
    expect(res.statusCode).toBe(201);
    return (res.json() as { fileRef: string }).fileRef;
  }

  function geoHeader(lat: number, lon: number, mock = false) {
    return `${lat},${lon},12,${fakeNowMs},precise,${mock ? "mock" : "real"}`;
  }

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    redis = createRedis(config);
    await redis.connect();

    await database.db.insert(sdkClients).values({
      tenant: "rudra",
      name: "Attendance Host",
      clientId: "att-client",
      secretHash: await hashPassword(clientSecret),
      allowedJourneys: ["attendance"],
      allowedOrigins: ["https://api.example.test"],
      status: "active",
    });

    app = await buildApp(config, {
      database,
      redis,
    });
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("applies 0067 to populated partner tables without changing existing rows", async () => {
    const migration = await readFile(
      new URL("../drizzle/0067_sales_attendance.sql", import.meta.url),
      "utf8",
    );
    await database.db.transaction(async (tx) => {
      await tx.execute(
        sql`create temporary table sdk_clients (like public.sdk_clients including defaults) on commit drop`,
      );
      await tx.execute(
        sql`create temporary table attendance_events (like public.attendance_events including defaults) on commit drop`,
      );
      await tx.execute(
        sql`create unique index attendance_events_daily_idx on attendance_events(client_id,subject,event_type,event_date) where status='recorded'`,
      );
      await tx.execute(
        sql`create unique index attendance_events_client_idem_idx on attendance_events(client_id,idempotency_key) where idempotency_key is not null`,
      );
      await tx.execute(sql`insert into attendance_events(client_id,subject,event_type,event_date,lat,lon,accuracy,status)
        select ${randomUUID()},'legacy','check_in','2026-12-28',19,72,10,status from (values ('recorded'),('corrected'),('voided')) as states(status)`);
      const before = await tx.execute(sql`select * from attendance_events order by id`);
      for (const statement of migration.split("--> statement-breakpoint"))
        await tx.execute(sql.raw(statement));
      const after = await tx.execute(sql`select * from attendance_events order by id`);
      expect([...after]).toEqual([...before]);
    });
  });

  it("records check-in and check-out with geofence off, and returns today status", async () => {
    const token = await issueToken("emp-101");

    const todayBefore = await app.inject({
      method: "GET",
      url: "/sdk/attendance/v1/today",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(todayBefore.statusCode).toBe(200);
    expect(todayBefore.json()).toMatchObject({
      eventDate: istDateString(fakeNowMs),
      geofenceEnabled: false,
      checkIn: null,
      checkOut: null,
      nextAction: "check_in",
    });

    const selfie1 = await uploadSelfie(token);
    const checkInRes = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(28.6139, 77.209),
      },
      payload: {
        eventType: "check_in",
        selfieFileRef: selfie1,
        livenessPassed: true,
        livenessDetails: { challenges: ["BLINK", "SMILE"] },
      },
    });
    expect(checkInRes.statusCode).toBe(201);
    const checkInBody = checkInRes.json();
    expect(checkInBody).toMatchObject({
      ok: true,
      eventType: "check_in",
      eventDate: istDateString(fakeNowMs),
      geofenceStatus: "not_checked",
      status: "recorded",
      duplicate: false,
    });

    // Check-out on the same day
    const selfie2 = await uploadSelfie(token);
    const checkOutRes = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(19.076, 72.8777),
      },
      payload: {
        eventType: "check_out",
        selfieFileRef: selfie2,
        livenessPassed: true,
      },
    });
    expect(checkOutRes.statusCode).toBe(201);
    expect(checkOutRes.json().eventType).toBe("check_out");

    const todayAfter = await app.inject({
      method: "GET",
      url: "/sdk/attendance/v1/today",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(todayAfter.statusCode).toBe(200);
    expect(todayAfter.json().nextAction).toBe("completed");
    expect(todayAfter.json().checkIn.eventId).toBe(checkInBody.eventId);
    const again = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${token}`,
        "x-geo": geoHeader(19, 72),
        "idempotency-key": randomUUID(),
      },
      payload: {
        eventType: "check_in",
        selfieFileRef: await uploadSelfie(token),
        livenessPassed: true,
      },
    });
    expect(again.json()).toMatchObject({ duplicate: true, eventId: checkInBody.eventId });
    expect(again.json()).not.toHaveProperty("shouldTrack");
  });

  it("handles duplicate check-in on the same IST day by returning the existing event", async () => {
    const token = await issueToken("emp-dup");
    const selfie1 = await uploadSelfie(token);
    const idem1 = randomUUID();

    const first = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": idem1,
        "x-geo": geoHeader(28.6139, 77.209),
      },
      payload: {
        eventType: "check_in",
        selfieFileRef: selfie1,
        livenessPassed: true,
      },
    });
    expect(first.statusCode).toBe(201);
    const firstId = first.json().eventId;

    // Replay with same Idempotency-Key
    const replay = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": idem1,
        "x-geo": geoHeader(28.6139, 77.209),
      },
      payload: {
        eventType: "check_in",
        selfieFileRef: selfie1,
        livenessPassed: true,
      },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({ ok: true, eventId: firstId, duplicate: true });

    // Second check-in same day with a DIFFERENT Idempotency-Key returns existing event
    const selfie2 = await uploadSelfie(token);
    const second = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(28.6139, 77.209),
      },
      payload: {
        eventType: "check_in",
        selfieFileRef: selfie2,
        livenessPassed: true,
      },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ ok: true, eventId: firstId, duplicate: true });
  });

  it("computes IST day boundary at 18:30 UTC (00:00 IST)", () => {
    // 18:29 UTC = 23:59 IST on 2026-12-23
    expect(istDateString(Date.parse("2026-12-23T18:29:00.000Z"))).toBe("2026-12-23");
    // 18:31 UTC = 00:01 IST on 2026-12-24
    expect(istDateString(Date.parse("2026-12-23T18:31:00.000Z"))).toBe("2026-12-24");
  });

  it("rejects mocked location and foreign file references", async () => {
    const tokenA = await issueToken("emp-a");
    const tokenB = await issueToken("emp-b");
    const selfieA = await uploadSelfie(tokenA);

    const mockedRes = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${tokenA}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(28.6139, 77.209, true),
      },
      payload: { eventType: "check_in", selfieFileRef: selfieA, livenessPassed: true },
    });
    expect(mockedRes.statusCode).toBe(403);
    expect(mockedRes.json().code).toBe("LOCATION_MOCKED");

    const foreignRes = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${tokenB}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(28.6139, 77.209),
      },
      payload: { eventType: "check_in", selfieFileRef: selfieA, livenessPassed: true },
    });
    expect(foreignRes.statusCode).toBe(422);
    expect(foreignRes.json().code).toBe("SDK_FILE_INVALID");
  });

  it("enforces geofence inside, outside_flagged, and outside_rejected when enabled", async () => {
    await database.db
      .insert(attendanceGeofenceSettings)
      .values({ id: 1, enabled: true, outsideAction: "flag", defaultRadiusM: 200 })
      .onConflictDoUpdate({
        target: attendanceGeofenceSettings.id,
        set: { enabled: true, outsideAction: "flag", defaultRadiusM: 200 },
      });

    await database.db.insert(attendanceGeofencePoints).values({
      name: "Delhi HQ",
      pointType: "office",
      scopeType: "global",
      scopeValue: null,
      lat: 28.6139,
      lon: 77.209,
      radiusM: 250,
      status: "active",
    });

    // Inside radius
    const tokenIn = await issueToken("emp-geo-in");
    const selfieIn = await uploadSelfie(tokenIn);
    const resIn = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${tokenIn}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(28.614, 77.2091),
      },
      payload: { eventType: "check_in", selfieFileRef: selfieIn, livenessPassed: true },
    });
    expect(resIn.statusCode).toBe(201);
    expect(resIn.json()).toMatchObject({
      geofenceStatus: "inside",
      matchedPointName: "Delhi HQ",
    });

    // Outside radius -> flag mode
    const tokenFlag = await issueToken("emp-geo-flag");
    const selfieFlag = await uploadSelfie(tokenFlag);
    const resFlag = await app.inject({
      method: "POST",
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${tokenFlag}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(28.7, 77.3),
      },
      payload: { eventType: "check_in", selfieFileRef: selfieFlag, livenessPassed: true },
    });
    expect(resFlag.statusCode).toBe(201);
    expect(resFlag.json().geofenceStatus).toBe("outside_flagged");

    // Outside radius -> reject mode
    await database.db
      .update(attendanceGeofenceSettings)
      .set({ outsideAction: "reject" })
      .where(eq(attendanceGeofenceSettings.id, 1));

    const tokenReject = await issueToken("emp-geo-reject");
    const selfieReject = await uploadSelfie(tokenReject);
    const rejectRequest = {
      method: "POST" as const,
      url: "/sdk/attendance/v1/events",
      headers: {
        authorization: `Bearer ${tokenReject}`,
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(28.7, 77.3),
      },
      payload: { eventType: "check_in", selfieFileRef: selfieReject, livenessPassed: true },
    };
    const resReject = await app.inject(rejectRequest);
    expect(resReject.statusCode).toBe(403);
    expect(resReject.json().code).toBe("ATTENDANCE_OUTSIDE_GEOFENCE");

    // Replaying the same Idempotency-Key must fail again, not report success
    const resReplay = await app.inject(rejectRequest);
    expect(resReplay.statusCode).toBe(403);
    expect(resReplay.json().code).toBe("ATTENDANCE_OUTSIDE_GEOFENCE");

    // Verify selfie was not marked attached on reject so caller can retry
    const [fileRow] = await database.db
      .select({ status: sdkFiles.status })
      .from(sdkFiles)
      .where(eq(sdkFiles.id, selfieReject));
    expect(fileRow?.status).toBe("uploaded");
  });
});
