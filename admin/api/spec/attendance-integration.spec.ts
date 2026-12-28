import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { desc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import { attendanceEvents, auditLog, backofficeUsers } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP admin attendance integration: container runtime unavailable.");
}

function cookieFrom(res: { headers: Record<string, number | string | string[] | undefined> }) {
  const raw = res.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : typeof raw === "string" ? raw : undefined;
  return first ? first.split(";")[0]! : "";
}

describe.skipIf(!available)("Admin Attendance & Geofence Integration (Postgres + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let adminCookie: string;
  let managerCookie: string;
  let officerCookie: string;
  let eventIdFlagged: string;
  let eventIdClean: string;
  const origin = "https://admin.local";

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    redisContainer = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      LOG_LEVEL: "error" as const,
      ADMIN_WEB_ORIGIN: origin,
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    await migrate(database.db, {
      migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
    });

    const passwordHash = await hashPassword("FictionalPass!12345");
    await database.db.insert(backofficeUsers).values([
      {
        email: "att-admin@backoffice.example",
        name: "Att Admin",
        role: "admin",
        passwordHash,
        mustChange: false,
      },
      {
        email: "att-manager@backoffice.example",
        name: "Att Manager",
        role: "manager",
        passwordHash,
        mustChange: false,
      },
      {
        email: "att-officer@backoffice.example",
        name: "Att Officer",
        role: "officer",
        passwordHash,
        mustChange: false,
      },
    ]);

    const clientId = randomUUID();
    await database.db.execute(
      `INSERT INTO sdk_clients (id, tenant, name, client_id, secret_hash, allowed_journeys, allowed_origins, status)
       VALUES ('${clientId}', 'rudra', 'Field Host', 'field-host', 'hash', ARRAY['attendance'], ARRAY['https://api.example.test'], 'active')`,
    );

    const [flaggedRow] = await database.db
      .insert(attendanceEvents)
      .values({
        clientId,
        subject: "agent-001",
        team: "north",
        eventType: "check_in",
        eventDate: "2026-12-23",
        livenessPassed: true,
        lat: 28.7,
        lon: 77.3,
        accuracy: 15,
        isMock: false,
        geofenceStatus: "outside_flagged",
        geofenceDistanceM: 8400,
        status: "recorded",
      })
      .returning({ id: attendanceEvents.id });
    eventIdFlagged = flaggedRow!.id;

    const [cleanRow] = await database.db
      .insert(attendanceEvents)
      .values({
        clientId,
        subject: "agent-002",
        team: "south",
        eventType: "check_out",
        eventDate: "2026-12-22",
        livenessPassed: true,
        lat: 28.6139,
        lon: 77.209,
        accuracy: 10,
        isMock: false,
        geofenceStatus: "inside",
        geofenceDistanceM: 25,
        status: "recorded",
      })
      .returning({ id: attendanceEvents.id });
    eventIdClean = cleanRow!.id;

    redis = createRedis(config);
    await redis.connect();
    app = await buildApp(config, { database, redis });

    const login = async (email: string) => {
      const res = await app.inject({
        method: "POST",
        url: "/admin/auth/v1/login",
        headers: { origin, "x-requested-with": "admin" },
        payload: { email, password: "FictionalPass!12345" },
      });
      expect(res.statusCode).toBe(200);
      return cookieFrom(res);
    };

    adminCookie = await login("att-admin@backoffice.example");
    managerCookie = await login("att-manager@backoffice.example");
    officerCookie = await login("att-officer@backoffice.example");
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await redisContainer?.stop();
    await pg?.stop();
  });

  it("filters daily attendance list and enforces read/correct/settings permissions", async () => {
    // Officer lacks admin.attendance.read
    const officerRes = await app.inject({
      method: "GET",
      url: "/admin/attendance/v1/events",
      headers: { cookie: officerCookie },
    });
    expect(officerRes.statusCode).toBe(403);

    // Manager has admin.attendance.read
    const flaggedRes = await app.inject({
      method: "GET",
      url: "/admin/attendance/v1/events?flagged=true&from=2026-12-23&to=2026-12-23",
      headers: { cookie: managerCookie },
    });
    expect(flaggedRes.statusCode).toBe(200);
    expect(flaggedRes.json().total).toBe(1);
    expect(flaggedRes.json().items[0].id).toBe(eventIdFlagged);

    // Manager cannot correct attendance (admin.attendance.correct is admin-only)
    const managerCorrect = await app.inject({
      method: "POST",
      url: `/admin/attendance/v1/events/${eventIdFlagged}/correct`,
      headers: { cookie: managerCookie, origin, "x-requested-with": "admin" },
      payload: { status: "voided", reason: "Manager attempt" },
    });
    expect(managerCorrect.statusCode).toBe(403);

    // Manager cannot update geofence settings (admin.attendance.settings is admin-only)
    const managerSettings = await app.inject({
      method: "PUT",
      url: "/admin/attendance/v1/geofence/settings",
      headers: { cookie: managerCookie, origin, "x-requested-with": "admin" },
      payload: {
        enabled: true,
        outsideAction: "flag",
        defaultRadiusM: 200,
        reason: "Manager attempt",
      },
    });
    expect(managerSettings.statusCode).toBe(403);
  });

  it("finds employees by name or code and leaves a matching partner subject anonymous", async () => {
    const subject = randomUUID();
    await database.db.execute(sql`
      insert into sales.employees(id,employee_code,full_name,mobile,email,level_id,role_id,date_of_joining,work_address,work_city,work_pincode)
      select ${subject},'ATT812','Field Example','9876543210','attendance@example.test',l.id,r.id,current_date,'HQ','Pune','411001'
      from sales.levels l, admin.backoffice_roles r where l.rank=1 and r.portal='sales' limit 1`);
    const [partner] = await database.db
      .select({ id: attendanceEvents.clientId })
      .from(attendanceEvents)
      .limit(1);
    const event = {
      subject,
      eventType: "check_in" as const,
      eventDate: "2026-12-20",
      status: "recorded" as const,
      geofenceStatus: "not_checked" as const,
      lat: 19,
      lon: 72,
      accuracy: 12,
    };
    const [employee, other] = await database.db
      .insert(attendanceEvents)
      .values([
        { ...event, clientId: "cf7006b3-bc17-4ac5-a872-bcc9cdb5e5eb" },
        { ...event, clientId: partner!.id },
      ])
      .returning({ id: attendanceEvents.id });
    const get = async (suffix: string) => {
      const response = await app.inject({
        method: "GET",
        url: "/admin/attendance/v1/events" + suffix,
        headers: { cookie: managerCookie },
      });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    const expected = { id: employee!.id, employeeCode: "ATT812", employeeName: "Field Example" };
    for (const query of ["att812", "field%20example"]) {
      expect(await get("?subject=" + query)).toMatchObject({ total: 1, items: [expected] });
    }
    expect(await get("/" + employee!.id)).toMatchObject(expected);
    expect(await get("/" + other!.id)).toMatchObject({
      subject,
      employeeCode: null,
      employeeName: null,
    });
  });

  it("audits attendance status correction with before/after", async () => {
    const detail = await app.inject({
      method: "GET",
      url: `/admin/attendance/v1/events/${eventIdClean}`,
      headers: { cookie: adminCookie },
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().subject).toBe("agent-002");

    const corrected = await app.inject({
      method: "POST",
      url: `/admin/attendance/v1/events/${eventIdFlagged}/correct`,
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: { status: "voided", reason: "Outside beat boundary confirmed by supervisor" },
    });
    expect(corrected.statusCode).toBe(200);
    expect(corrected.json()).toMatchObject({
      id: eventIdFlagged,
      status: "voided",
      correctedBy: "att-admin@backoffice.example",
      correctionReason: "Outside beat boundary confirmed by supervisor",
    });

    const [audit] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "admin.attendance.correct"))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(audit).toBeDefined();
    expect(audit!.meta).toMatchObject({
      before: { status: "recorded" },
      after: { status: "voided", correctedBy: "att-admin@backoffice.example" },
    });
  });

  it("validates geofence settings and manages geofence points CRUD", async () => {
    const invalidSettings = await app.inject({
      method: "PUT",
      url: "/admin/attendance/v1/geofence/settings",
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: {
        enabled: true,
        outsideAction: "reject",
        defaultRadiusM: 5, // below min 10
        reason: "Bad radius",
      },
    });
    expect(invalidSettings.statusCode).toBe(422);

    const updatedSettings = await app.inject({
      method: "PUT",
      url: "/admin/attendance/v1/geofence/settings",
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: {
        enabled: true,
        outsideAction: "reject",
        defaultRadiusM: 300,
        reason: "Enable strict office geofence",
      },
    });
    expect(updatedSettings.statusCode).toBe(200);
    expect(updatedSettings.json()).toMatchObject({
      enabled: true,
      outsideAction: "reject",
      defaultRadiusM: 300,
    });

    // Team-scoped point without scopeValue fails validation
    const badPoint = await app.inject({
      method: "POST",
      url: "/admin/attendance/v1/geofence/points",
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: {
        name: "North Beat",
        pointType: "beat",
        scopeType: "team",
        lat: 28.6,
        lon: 77.2,
        radiusM: 250,
      },
    });
    expect(badPoint.statusCode).toBe(422);

    const createdPoint = await app.inject({
      method: "POST",
      url: "/admin/attendance/v1/geofence/points",
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: {
        name: "North Beat",
        pointType: "beat",
        scopeType: "team",
        scopeValue: "north",
        lat: 28.6,
        lon: 77.2,
        radiusM: 250,
      },
    });
    expect(createdPoint.statusCode).toBe(201);
    const pointId = createdPoint.json().id;

    const patchedPoint = await app.inject({
      method: "PATCH",
      url: `/admin/attendance/v1/geofence/points/${pointId}`,
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: { status: "inactive", radiusM: 400 },
    });
    expect(patchedPoint.statusCode).toBe(200);
    expect(patchedPoint.json()).toMatchObject({ status: "inactive", radiusM: 400 });
  });

  it("reads and updates employee location trail settings with bounds and audit", async () => {
    const initial = await app.inject({
      method: "GET",
      url: "/admin/attendance/v1/tracking/settings",
      headers: { cookie: adminCookie },
    });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({
      trackingIntervalMinutes: 5,
      trackingEndTime: "20:00",
    });

    const badInterval = await app.inject({
      method: "PUT",
      url: "/admin/attendance/v1/tracking/settings",
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: {
        trackingIntervalMinutes: 0,
        trackingEndTime: "20:00",
        reason: "Invalid interval",
      },
    });
    expect(badInterval.statusCode).toBe(422);

    const badTime = await app.inject({
      method: "PUT",
      url: "/admin/attendance/v1/tracking/settings",
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: {
        trackingIntervalMinutes: 10,
        trackingEndTime: "25:99",
        reason: "Invalid time",
      },
    });
    expect(badTime.statusCode).toBe(422);

    const updated = await app.inject({
      method: "PUT",
      url: "/admin/attendance/v1/tracking/settings",
      headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
      payload: {
        trackingIntervalMinutes: 10,
        trackingEndTime: "19:30",
        reason: "Winter tracking hours",
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      trackingIntervalMinutes: 10,
      trackingEndTime: "19:30",
      updatedBy: "att-admin@backoffice.example",
    });

    const [audit] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "admin.attendance.tracking.settings.update"))
      .limit(1);
    expect(audit).toBeDefined();
    expect(audit!.meta).toMatchObject({
      before: { trackingIntervalMinutes: 5, trackingEndTime: "20:00" },
      after: { trackingIntervalMinutes: 10, trackingEndTime: "19:30" },
    });
  });
});
