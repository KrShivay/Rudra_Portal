import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { accessKey } from "../src/modules/app-auth/auth.js";
import { termsVersions } from "../src/modules/profile/schemas.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  appDevices,
  appRefreshTokens,
  entitlements,
  idempotencyKeys,
  serviceCatalogue,
  termsAcceptances,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { requestHash } from "../src/platform/idempotency.js";
import { createRedis } from "../src/platform/redis.js";
import { seal } from "../src/platform/sealed.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP terms enforcement integration: Docker unavailable");
}

function geoHeader() {
  return `19.076,72.8777,10,${Date.now()},precise,real`;
}

function sha256Hex(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

describe.skipIf(!available)("TNC-1 server terms enforcement on portal and app", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let portalCookie: string;
  let appBearer: string;
  const agentId = randomUUID();
  const deviceId = randomUUID();
  const familyId = randomUUID();
  const baseConfig = testConfig();

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    const dbUrl = pg.getConnectionUri();
    const redisUrl = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    baseConfig.DATABASE_URL = dbUrl;
    baseConfig.REDIS_URL = redisUrl;

    const ownerSql = postgres(dbUrl, { max: 1 });
    owner = createDatabase(baseConfig);
    await migrate(owner.db, { migrationsFolder: join(process.cwd(), "drizzle") });
    await ownerSql.end();

    database = createDatabase(baseConfig);
    redis = createRedis(baseConfig);
    await redis.connect();

    const tpinHash = await hashPassword("246810");
    await owner.db.insert(agents).values({
      id: agentId,
      agentCode: 10000001n,
      mobile: "9876543210",
      name: "Terms Agent",
      role: "agent",
      status: "active",
    });
    await owner.db.insert(agentCredentials).values({
      agentId,
      passwordHash: await hashPassword("Correct#Horse9"),
      pinHash: tpinHash,
      tpinHash,
      generation: 0,
      mustChange: false,
    });
    await owner.db.update(serviceCatalogue).set({ enabled: true });
    await owner.db.insert(entitlements).values([
      { agentId, serviceCode: "aeps", enabled: true },
      { agentId, serviceCode: "pg", enabled: true },
    ]);
    await owner.db.insert(appDevices).values({
      id: deviceId,
      agentId,
      installId: "install-terms-1",
      publicKey: "pub-terms-1",
      model: "Pixel",
      appVersion: "1.0.0",
      status: "active",
    });
    await owner.db.insert(appRefreshTokens).values({
      familyId,
      agentId,
      deviceId,
      generation: 0,
      tokenHash: sha256Hex("refresh-terms-1"),
      status: "active",
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const sessions = createSessionStore(redis, baseConfig);
    const session = await sessions.create(agentId, "active");
    portalCookie = `${sessionCookie}=${session.id}`;

    const appToken = `app_${randomBytes(32).toString("base64url")}`;
    await redis.set(
      accessKey(appToken),
      JSON.stringify({
        agentId,
        deviceId,
        familyId,
        generation: 0,
      }),
      "EX",
      300,
    );
    appBearer = `Bearer ${appToken}`;
  }, 120_000);

  afterAll(async () => {
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  async function buildWithEnforced(enforced: boolean) {
    return buildApp(
      { ...baseConfig, TERMS_ENFORCED: enforced },
      {
        database,
        redis,
        authAudit: async () => {},
      },
    );
  }

  it("exposes termsAccepted on /me and /session, and blocks new money submissions when TERMS_ENFORCED=true while allowing retries, reads, and acceptance", async () => {
    expect(baseConfig.TERMS_ENFORCED).toBe(false);

    // 1. Default TERMS_ENFORCED=false: /me and /session report termsAccepted=false; money route reaches Core (not 403 TERMS_NOT_ACCEPTED)
    const bookingInput = {
      modelId: "mantra-l1",
      quantity: 1,
      address: {
        recipient: "Terms Agent",
        line1: "12 Market Road",
        city: "Mumbai",
        state: "Maharashtra",
        postalCode: "400001",
      },
      total: 250000,
    };
    const appUnenforced = await buildWithEnforced(false);
    try {
      const me = await appUnenforced.inject({
        url: "/portal/auth/v1/me",
        headers: { cookie: portalCookie, "x-geo": geoHeader() },
      });
      expect(me.statusCode, me.body).toBe(200);
      expect(me.json().termsAccepted).toBe(false);

      const sess = await appUnenforced.inject({
        url: "/app/auth/v1/session",
        headers: { authorization: appBearer, "x-geo": geoHeader() },
      });
      expect(sess.statusCode).toBe(200);
      expect(sess.json().termsAccepted).toBe(false);

      // With wrong TPIN when TERMS_ENFORCED=false, it fails on TPIN (422), NOT 403 TERMS_NOT_ACCEPTED
      const unblocked = await appUnenforced.inject({
        method: "POST",
        url: "/portal/devices/v1/bookings",
        headers: {
          cookie: portalCookie,
          origin: baseConfig.PORTAL_ORIGIN,
          "x-requested-with": "portal",
          "x-geo": geoHeader(),
          "idempotency-key": randomUUID(),
        },
        payload: { ...bookingInput, tpin: "135790" },
      });
      expect(unblocked.statusCode, unblocked.body).toBe(422);
      expect(unblocked.json().code).toBe("TPIN_INVALID");
    } finally {
      await appUnenforced.close();
    }

    // 2. TERMS_ENFORCED=true: NEW money submissions get 403 TERMS_NOT_ACCEPTED before TPIN & idempotency
    const appEnforced = await buildWithEnforced(true);
    try {
      const newKeyPortal = randomUUID();
      const portalBlocked = await appEnforced.inject({
        method: "POST",
        url: "/portal/devices/v1/bookings",
        headers: {
          cookie: portalCookie,
          origin: baseConfig.PORTAL_ORIGIN,
          "x-requested-with": "portal",
          "x-geo": geoHeader(),
          "idempotency-key": newKeyPortal,
        },
        // Even with wrong/missing TPIN, terms check runs BEFORE TPIN
        payload: { ...bookingInput, tpin: "135790" },
      });
      expect(portalBlocked.statusCode).toBe(403);
      expect(portalBlocked.json().code).toBe("TERMS_NOT_ACCEPTED");

      const newKeyApp = randomUUID();
      const appBlocked = await appEnforced.inject({
        method: "POST",
        url: "/app/devices/v1/bookings",
        headers: {
          authorization: appBearer,
          "x-geo": geoHeader(),
          "x-integrity": "simulated-ok",
          "idempotency-key": newKeyApp,
        },
        payload: { ...bookingInput, tpin: "135790" },
      });
      expect(appBlocked.statusCode).toBe(403);
      expect(appBlocked.json().code).toBe("TERMS_NOT_ACCEPTED");

      // Idempotency key must NOT be reserved
      const reserved = await owner.db
        .select()
        .from(idempotencyKeys)
        .where(eq(idempotencyKeys.agentId, agentId));
      expect(reserved).toHaveLength(0);

      // Reads are never blocked
      const readRes = await appEnforced.inject({
        url: "/portal/profile/v1/me/profile/terms",
        headers: { cookie: portalCookie, "x-geo": geoHeader() },
      });
      expect(readRes.statusCode).toBe(200);

      // Retry of an EXISTING submission (same idempotency key in idempotency_keys) goes through
      const existingKey = randomUUID();
      const keyring = createKeyring(baseConfig);
      const cachedBooking = {
        id: randomUUID(),
        model: {
          id: "mantra-l1",
          name: "Mantra L1",
          kind: "rd" as const,
          price: 250000,
          deposit: 0,
          subscription: null,
          gst: 0,
          total: 250000,
          available: true,
        },
        quantity: 1,
        total: 250000,
        status: "booked" as const,
        createdAt: "2026-11-21T09:00:00.000Z",
        courier: null,
        trackingNumber: null,
        dispatchedAt: null,
        deliveredAt: null,
        payment: { id: randomUUID(), state: "success" as const, reason: null },
        address: bookingInput.address,
        events: [{ status: "booked" as const, at: "2026-11-21T09:00:00.000Z" }],
      };
      const hash = requestHash(bookingInput);
      await owner.db.insert(idempotencyKeys).values({
        agentId,
        key: existingKey,
        operation: "device.booking.created",
        requestHash: hash,
        resourceId: cachedBooking.id,
        responseStatus: 201,
        responseEnc: seal(keyring, JSON.stringify(cachedBooking)),
        expiresAt: new Date(Date.now() + 600_000),
      });
      const retryRes = await appEnforced.inject({
        method: "POST",
        url: "/portal/devices/v1/bookings",
        headers: {
          cookie: portalCookie,
          origin: baseConfig.PORTAL_ORIGIN,
          "x-requested-with": "portal",
          "x-geo": geoHeader(),
          "idempotency-key": existingKey,
        },
        payload: { ...bookingInput, tpin: "246810" },
      });
      expect(retryRes.statusCode).toBe(200);
      expect(retryRes.json().id).toBe(cachedBooking.id);

      // Accept route is never blocked
      const acceptRes = await appEnforced.inject({
        method: "POST",
        url: "/portal/profile/v1/me/profile/terms",
        headers: {
          cookie: portalCookie,
          origin: baseConfig.PORTAL_ORIGIN,
          "x-requested-with": "portal",
          "x-geo": geoHeader(),
        },
        payload: { document: "terms", version: termsVersions.terms },
      });
      expect(acceptRes.statusCode).toBe(200);

      // /me and /session now report termsAccepted: true
      const meAfter = await appEnforced.inject({
        url: "/portal/auth/v1/me",
        headers: { cookie: portalCookie, "x-geo": geoHeader() },
      });
      expect(meAfter.json().termsAccepted).toBe(true);
      const sessAfter = await appEnforced.inject({
        url: "/app/auth/v1/session",
        headers: { authorization: appBearer, "x-geo": geoHeader() },
      });
      expect(sessAfter.json().termsAccepted).toBe(true);

      // New submission now passes terms check and reaches TPIN check (422 TPIN_INVALID for wrong TPIN)
      const afterAccept = await appEnforced.inject({
        method: "POST",
        url: "/portal/devices/v1/bookings",
        headers: {
          cookie: portalCookie,
          origin: baseConfig.PORTAL_ORIGIN,
          "x-requested-with": "portal",
          "x-geo": geoHeader(),
          "idempotency-key": randomUUID(),
        },
        payload: { ...bookingInput, tpin: "135790" },
      });
      expect(afterAccept.statusCode).toBe(422);
      expect(afterAccept.json().code).toBe("TPIN_INVALID");

      const acceptedRows = await owner.db
        .select()
        .from(termsAcceptances)
        .where(
          and(
            eq(termsAcceptances.agentId, agentId),
            eq(termsAcceptances.document, "terms"),
            eq(termsAcceptances.version, termsVersions.terms),
          ),
        );
      expect(acceptedRows).toHaveLength(1);
    } finally {
      await appEnforced.close();
    }
  });

  it("proves every TPIN-protected money submission module routes through verifyTpin", async () => {
    const modulesWithVerifyTpin = [
      "src/modules/transactions/routes.ts",
      "src/modules/devices/routes.ts",
      "src/modules/devices/dispatch-routes.ts",
      "src/modules/pg/routes.ts",
      "src/modules/pg/transfer-routes.ts",
      "src/modules/pg/credit-routes.ts",
      "src/modules/pg/parity-routes.ts",
      "src/modules/upi/routes.ts",
      "src/modules/cms/deposition-routes.ts",
      "src/modules/bill-collect/routes.ts",
      "src/modules/network/routes.ts",
      "src/modules/credit/routes.ts",
      "src/modules/settlement/routes.ts",
      "src/modules/subagents/routes.ts",
    ];
    for (const rel of modulesWithVerifyTpin) {
      const source = await readFile(join(process.cwd(), rel), "utf8");
      expect(source, rel).toContain("verifyTpin(");
    }
  });
});
