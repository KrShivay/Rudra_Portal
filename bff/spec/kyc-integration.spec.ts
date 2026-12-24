import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";
import { createDatabase } from "../src/platform/db.js";
import { agentCredentials, agents, auditLog } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP KYC integration: container runtime unavailable.");
}

describe.skipIf(!available)("Agent KYC through the BFF and the Core simulator", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  const agentId = randomUUID();
  const otherId = randomUUID();
  const distributorId = randomUUID();
  const config = testConfig();
  const cookies = new Map<string, string>();
  const aadhaar = "234567890124";
  const capture = {
    pidData: "<PidData><Resp qScore='80'/></PidData>",
    deviceInfo: { dpId: "a", rdsId: "b", mi: "c", dc: "d" },
  };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await database.db.execute(sql`CREATE DATABASE kyc_sim`);
    const simUrl = new URL(config.DATABASE_URL);
    simUrl.pathname = "/kyc_sim";
    await migrateSimulator(simUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simUrl.href,
      LOG_LEVEL: "silent",
      DEPLOY_ENV: "test",
      SIM_RESOLVE_INTERVAL_MS: 3_600_000,
    });
    simulator = await buildSimulator(simConfig, { store: createSimulatorStore(simConfig) });
    const core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const result = await simulator.inject({
          url: url.pathname + url.search,
          method: (init?.method ?? "GET") as "GET" | "POST",
          headers: Object.fromEntries(new Headers(init?.headers)),
          payload: typeof init?.body === "string" ? init.body : undefined,
        });
        return new Response(result.body, {
          status: result.statusCode,
          headers: {
            "content-type": "application/json",
            ...(result.headers["retry-after"]
              ? { "retry-after": String(result.headers["retry-after"]) }
              : {}),
          },
        });
      },
    });
    const ids = [agentId, otherId, distributorId];
    await database.db.insert(agents).values(
      ids.map((id, index) => ({
        id,
        mobile: `999900004${index}`,
        name: `KYC agent ${index}`,
        status: "active" as const,
        role: id === distributorId ? "distributor" : "agent",
      })),
    );
    await database.db.insert(agentCredentials).values(
      ids.map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
        mustChange: false,
      })),
    );
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    for (const id of ids) cookies.set(id, `__Host-sid=${(await sessions.create(id, "active")).id}`);
    app = await buildApp(config, { database, redis, core });
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    await simulator?.close();
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const headers = (id: string) => ({
    cookie: cookies.get(id)!,
    origin: config.PORTAL_ORIGIN,
    "x-requested-with": "portal",
  });
  const get = (url: string, id = agentId) => app.inject({ url, headers: headers(id) });
  const post = (url: string, payload: object, id = agentId) =>
    app.inject({ method: "POST", url, headers: headers(id), payload });

  it("requires a session", async () => {
    expect((await app.inject("/portal/kyc/v1")).statusCode).toBe(401);
  });

  it("runs eKYC end to end and audits without PII", async () => {
    const first = await get("/portal/kyc/v1");
    expect([first.statusCode, first.json().status]).toEqual([200, "not_started"]);
    const started = await post("/portal/kyc/v1/otp", { aadhaar, consent: true });
    expect(started.statusCode).toBe(200);
    const { sessionRef } = started.json();
    const wrong = await post("/portal/kyc/v1/otp/verify", { sessionRef, otp: "000000" });
    expect([wrong.statusCode, wrong.json().code]).toEqual([422, "KYC_OTP_INVALID"]);
    const cooldown = await post("/portal/kyc/v1/otp/resend", { sessionRef });
    expect([cooldown.statusCode, cooldown.json().code]).toEqual([429, "KYC_OTP_COOLDOWN"]);
    expect(Number(cooldown.headers["retry-after"])).toBeGreaterThan(0);
    const verified = await post("/portal/kyc/v1/otp/verify", { sessionRef, otp: "123456" });
    expect(verified.json().step).toBe("biometric");
    const resumed = await get("/portal/kyc/v1");
    expect([resumed.json().status, resumed.json().session.step]).toEqual([
      "in_progress",
      "biometric",
    ]);
    const done = await post("/portal/kyc/v1/biometric", { sessionRef, ...capture });
    expect([done.statusCode, done.json().status]).toEqual([200, "verified"]);
    const again = await post("/portal/kyc/v1/otp", { aadhaar, consent: true });
    expect([again.statusCode, again.json().code]).toEqual([409, "KYC_ALREADY_VERIFIED"]);
    const rows = await database.db.select().from(auditLog).where(eq(auditLog.actorId, agentId));
    const actions = rows.map(({ action }) => action);
    expect(actions).toEqual(
      expect.arrayContaining(["kyc.otp.sent", "kyc.otp.verified", "kyc.biometric.submitted"]),
    );
    const text = JSON.stringify(rows);
    for (const secret of [aadhaar, "123456", "PidData", sessionRef])
      expect(text).not.toContain(secret);
  });

  it("keeps sessions private and maps bank and device errors", async () => {
    const started = await post("/portal/kyc/v1/otp", { aadhaar, consent: true }, otherId);
    const { sessionRef } = started.json();
    const stolen = await post("/portal/kyc/v1/otp/verify", { sessionRef, otp: "123456" }, agentId);
    expect([stolen.statusCode, stolen.json().code]).toEqual([404, "KYC_SESSION_NOT_FOUND"]);
    const down = await post(
      "/portal/kyc/v1/otp",
      { aadhaar: "234567890013", consent: true },
      distributorId,
    );
    expect([down.statusCode, down.json().code]).toEqual([503, "SERVICE_UNAVAILABLE"]);
    const missing = await post(
      "/portal/kyc/v1/otp/verify",
      { sessionRef, otp: "123456" },
      distributorId,
    );
    expect([missing.statusCode, missing.json().code]).toEqual([404, "KYC_SESSION_NOT_FOUND"]);
    await post("/portal/kyc/v1/otp/verify", { sessionRef, otp: "123456" }, otherId);
    const unregistered = await post(
      "/portal/kyc/v1/biometric",
      { sessionRef, ...capture, deviceInfo: { ...capture.deviceInfo, dc: "UNREG-9" } },
      otherId,
    );
    expect([unregistered.statusCode, unregistered.json().code]).toEqual([
      422,
      "KYC_DEVICE_NOT_REGISTERED",
    ]);
  });

  it("runs re-KYC after Core marks it due", async () => {
    await simulator.inject({
      method: "POST",
      url: simulatorControlPaths.kycState,
      payload: { agentIds: [agentId], state: "rekyc_due" },
    });
    expect((await get("/portal/kyc/v1")).json().status).toBe("rekyc_due");
    const started = (await post("/portal/kyc/v1/otp", { aadhaar, consent: true })).json();
    expect(started.mode).toBe("rekyc");
    await post("/portal/kyc/v1/otp/verify", { sessionRef: started.sessionRef, otp: "123456" });
    const done = await post("/portal/kyc/v1/biometric", {
      sessionRef: started.sessionRef,
      ...capture,
    });
    expect(done.json().status).toBe("verified");
  });

  it("lists partner KYC for distributors only", async () => {
    await simulator.inject({
      method: "POST",
      url: simulatorControlPaths.kycPartners,
      payload: { agentId: distributorId },
    });
    const denied = await get("/portal/kyc/v1/partners");
    expect([denied.statusCode, denied.json().code]).toEqual([403, "KYC_PARTNER_NOT_ALLOWED"]);
    const list = await get("/portal/kyc/v1/partners?limit=10", distributorId);
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map(({ status }: { status: string }) => status)).toEqual([
      "not_started",
      "in_progress",
      "rejected",
    ]);
  });

  it("serves the KYC record and documents, for partners only when managed", async () => {
    const record = await get("/portal/kyc/v1/record");
    expect(record.statusCode).toBe(200);
    const { captured, documents } = record.json();
    expect(JSON.stringify(captured)).not.toContain(aadhaar);
    expect(documents.map(({ type }: { type: string }) => type)).toContain("shop_photo_night");
    for (const doc of documents) {
      const file = await get(`/portal/kyc/v1/documents/${doc.documentId}`);
      expect([file.statusCode, file.headers["content-type"]]).toEqual([200, doc.contentType]);
      expect(file.headers["x-content-type-options"]).toBe("nosniff");
      expect(file.headers["content-disposition"]).toMatch(/^inline; filename="[\w-]+\.\w+"$/);
      expect(file.rawPayload.length).toBe(doc.sizeBytes);
    }
    const missing = await get(`/portal/kyc/v1/documents/dnotarealdocument000000`);
    expect([missing.statusCode, missing.json().code]).toEqual([404, "KYC_DOCUMENT_NOT_FOUND"]);

    const [{ id: partnerId }] = (await get("/portal/kyc/v1/partners?limit=1", distributorId)).json()
      .items;
    const partnerRecord = await get(`/portal/kyc/v1/partners/${partnerId}/record`, distributorId);
    expect(partnerRecord.statusCode).toBe(200);
    const partnerDoc = partnerRecord.json().documents[0].documentId;
    expect(
      (await get(`/portal/kyc/v1/partners/${partnerId}/documents/${partnerDoc}`, distributorId))
        .statusCode,
    ).toBe(200);
    const notManaged = await get(`/portal/kyc/v1/partners/${randomUUID()}/record`, distributorId);
    expect([notManaged.statusCode, notManaged.json().code]).toEqual([
      403,
      "KYC_PARTNER_NOT_ALLOWED",
    ]);
    const notDistributor = await get(`/portal/kyc/v1/partners/${partnerId}/record`);
    expect(notDistributor.statusCode).toBe(403);

    const rows = await database.db.select().from(auditLog).where(eq(auditLog.actorId, agentId));
    expect(rows.some(({ action }) => action === "kyc.document.viewed")).toBe(true);
    const text = JSON.stringify(rows);
    for (const doc of documents) expect(text).not.toContain(doc.documentId);
  });
});
