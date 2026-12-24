import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agentIibfCertificates,
  agentProfiles,
  agentReferrals,
  agents,
  auditLog,
  termsAcceptances,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { unseal } from "../src/platform/sealed.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP profile integration: container runtime unavailable.");
}

describe.skipIf(!available)("Agent profile with PostgreSQL and Redis", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookie: string;
  let otherCookie: string;
  const [agentId, otherId, referredId] = [randomUUID(), randomUUID(), randomUUID()];
  const config = testConfig();
  const base = "/portal/profile/v1/me/profile";
  const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");
  const details = {
    businessName: "Fixture Traders",
    email: "agent@example.test",
    line1: "12 Market Road",
    line2: "Near the temple",
    pinCode: "110001",
    postOffice: "Connaught Place",
  };

  beforeAll(async () => {
    await Promise.all([
      new PostgreSqlContainer("postgres:16").start().then((c) => {
        pg = c;
      }),
      new GenericContainer("redis:7")
        .withExposedPorts(6379)
        .start()
        .then((c) => {
          cache = c;
        }),
    ]);
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-profile-app'`;
      await setup
        .unsafe(
          await readFile(new URL("../../deploy/sql/runtime-grants.sql", import.meta.url), "utf8"),
        )
        .simple();
    } finally {
      await setup.end();
    }
    const url = new URL(config.DATABASE_URL);
    url.username = "app";
    url.password = "fixture-profile-app";
    database = createDatabase({ ...config, DATABASE_URL: url.href });
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000500", name: "Profile fixture", status: "active" },
      { id: otherId, mobile: "9999000501", name: "Other fixture", status: "active" },
      { id: referredId, mobile: "9999000502", name: "Referred fixture", status: "applied" },
    ]);
    await owner.db.insert(agentCredentials).values(
      [agentId, otherId].map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
      })),
    );
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `${sessionCookie}=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `${sessionCookie}=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const write = (
    method: "PUT" | "POST",
    url: string,
    session: string,
    payload: object | Buffer,
    type?: string,
  ) =>
    app.inject({
      method,
      url: `${base}${url}`,
      payload,
      headers: {
        cookie: session,
        origin: config.PORTAL_ORIGIN,
        "x-requested-with": "portal",
        ...(type ? { "content-type": type } : {}),
      },
    });
  const read = (url: string, session = cookie) =>
    app.inject({ url: `${base}${url}`, headers: { cookie: session } });

  it("looks up the seeded postal directory", async () => {
    const found = await read("/postal/110001");
    expect(found.json().offices.map((office: { postOffice: string }) => office.postOffice)).toEqual(
      ["Connaught Place", "Parliament Street"],
    );
    expect((await read("/postal/999999")).statusCode).toBe(404);
  });

  it("stores sealed details with a server-derived location, audits without PII and isolates agents", async () => {
    expect((await read("/details")).json()).toMatchObject({ businessName: null, address: null });
    expect(
      (await write("PUT", "/details", cookie, { ...details, postOffice: "Nowhere" })).statusCode,
    ).toBe(422);
    const saved = await write("PUT", "/details", cookie, details);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({
      ownerName: "Profile fixture",
      mobileLast4: "0500",
      email: "agent@example.test",
      address: {
        line1: details.line1,
        line2: details.line2,
        district: "New Delhi",
        state: "Delhi",
      },
    });
    const [row] = await owner.db
      .select()
      .from(agentProfiles)
      .where(eq(agentProfiles.agentId, agentId));
    expect(row!.line1Enc).not.toContain("Market");
    expect(row!.emailEnc).not.toContain("example");
    expect(unseal(createKeyring(config), row!.line1Enc)).toBe(details.line1);
    const audits = await owner.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, agentId), eq(auditLog.action, "profile.details.updated")));
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits[0]!.meta)).not.toMatch(/Market|example/);
    expect((await read("/details", otherCookie)).json()).toMatchObject({
      businessName: null,
      address: null,
    });
    const second = await write("PUT", "/details", cookie, { ...details, line2: null, email: null });
    expect(second.json()).toMatchObject({ email: null, address: { line2: null } });
  });

  it("stores the IIBF certificate by magic bytes, replaces it until approved and serves an attachment", async () => {
    expect((await read("/iibf")).json()).toMatchObject({ status: "not_uploaded" });
    expect(
      (await write("POST", "/iibf", cookie, Buffer.from("<html>"), "application/pdf")).statusCode,
    ).toBe(422);
    expect((await write("POST", "/iibf", cookie, pdf, "text/html")).statusCode).toBe(415);
    const uploaded = await write("POST", "/iibf", cookie, pdf, "application/pdf");
    expect(uploaded.statusCode).toBe(201);
    expect(uploaded.json()).toMatchObject({
      status: "pending_review",
      contentType: "application/pdf",
      size: pdf.length,
    });
    const file = await read("/iibf/file");
    expect(file.headers).toMatchObject({
      "content-disposition": 'attachment; filename="iibf-certificate.pdf"',
      "x-content-type-options": "nosniff",
    });
    expect(file.rawPayload.equals(pdf)).toBe(true);
    expect((await read("/iibf/file", otherCookie)).statusCode).toBe(404);
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("png"),
    ]);
    expect((await write("POST", "/iibf", cookie, png, "image/png")).json()).toMatchObject({
      contentType: "image/png",
    });
    await owner.db
      .update(agentIibfCertificates)
      .set({ status: "rejected", reviewReason: "Image is blurred" })
      .where(eq(agentIibfCertificates.agentId, agentId));
    expect((await read("/iibf")).json()).toMatchObject({
      status: "rejected",
      reviewReason: "Image is blurred",
    });
    expect((await write("POST", "/iibf", cookie, png, "image/png")).json()).toMatchObject({
      status: "pending_review",
      reviewReason: null,
    });
    await owner.db
      .update(agentIibfCertificates)
      .set({ status: "approved" })
      .where(eq(agentIibfCertificates.agentId, agentId));
    const blocked = await write("POST", "/iibf", cookie, pdf, "application/pdf");
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().code).toBe("IIBF_APPROVED");
    expect((await read("/iibf")).json()).toMatchObject({
      status: "approved",
      contentType: "image/png",
    });
  });

  it("allocates one stable referral code per agent and lists only that agent's referrals", async () => {
    const first = (await read("/referrals")).json();
    expect(first.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(first).toMatchObject({ total: 0, items: [], hasMore: false });
    const concurrent = await Promise.all([read("/referrals"), read("/referrals")]);
    expect(concurrent.map((result) => result.json().code)).toEqual([first.code, first.code]);
    expect((await read("/referrals", otherCookie)).json().code).not.toBe(first.code);
    await owner.db
      .insert(agentReferrals)
      .values({ referredAgentId: referredId, referrerId: agentId });
    const listed = (await read("/referrals")).json();
    expect(listed).toMatchObject({
      total: 1,
      items: [{ name: "Referred fixture", mobileLast4: "0502", status: "applied" }],
    });
    expect(JSON.stringify(listed)).not.toContain("9999000502");
    expect((await read("/referrals", otherCookie)).json().items).toEqual([]);
  });

  it("records terms acceptance once per version and rejects stale versions", async () => {
    const current = (await read("/terms")).json().documents;
    expect(current).toEqual([
      expect.objectContaining({ document: "terms", acceptedAt: null }),
      expect.objectContaining({ document: "referral_terms", acceptedAt: null }),
    ]);
    const { currentVersion } = current[0];
    expect(
      (await write("POST", "/terms", cookie, { document: "terms", version: "1999-01" })).statusCode,
    ).toBe(409);
    for (let attempt = 0; attempt < 2; attempt += 1)
      expect(
        (await write("POST", "/terms", cookie, { document: "terms", version: currentVersion }))
          .statusCode,
      ).toBe(200);
    const accepted = (await read("/terms")).json().documents[0];
    expect(accepted).toMatchObject({ acceptedVersion: currentVersion });
    expect(accepted.acceptedAt).toEqual(expect.any(String));
    expect(
      await owner.db.select().from(termsAcceptances).where(eq(termsAcceptances.agentId, agentId)),
    ).toHaveLength(1);
    const audits = await owner.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, agentId), eq(auditLog.action, "profile.terms.accepted")));
    expect(audits).toHaveLength(1);
    expect((await read("/terms", otherCookie)).json().documents[0].acceptedAt).toBeNull();
  });

  it("requires a session and limits IIBF uploads per agent", async () => {
    expect((await app.inject({ url: `${base}/details` })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${base}/iibf`,
          payload: pdf,
          headers: { "content-type": "application/pdf" },
        })
      ).statusCode,
    ).toBe(401);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => write("POST", "/iibf", otherCookie, pdf, "application/pdf")),
    );
    expect(results.map((result) => result.statusCode).sort()).toEqual([
      201, 201, 201, 201, 201, 429,
    ]);
  });
});
