import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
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
  agents,
  auditLog,
  entitlements,
  supportRemarks,
  supportTickets,
  transactions,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { seal, unseal } from "../src/platform/sealed.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP support integration: container runtime unavailable.");
}

describe.skipIf(!available)("Support tickets with PostgreSQL and Redis", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookie: string;
  let otherCookie: string;
  const [agentId, otherId] = [randomUUID(), randomUUID()];
  const config = testConfig();
  const route = "/portal/support/v1/tickets";
  const body = {
    subject: "Settlement was not credited",
    description: "The bank credit has not arrived.",
  };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-support-app'`;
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
    url.password = "fixture-support-app";
    database = createDatabase({ ...config, DATABASE_URL: url.href });
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000400", name: "Support fixture", status: "active" },
      { id: otherId, mobile: "9999000401", name: "Other fixture", status: "active" },
    ]);
    await owner.db.insert(agentCredentials).values(
      [agentId, otherId].map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
      })),
    );
    await owner.db
      .insert(entitlements)
      .values(
        [agentId, otherId].map((id) => ({ agentId: id, serviceCode: "settlement", enabled: true })),
      );
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `${sessionCookie}=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `${sessionCookie}=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const submit = (session: string) =>
    app.inject({
      method: "POST",
      url: route,
      payload: body,
      headers: { cookie: session, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
    });

  it("uses the restricted runtime role to store an encrypted complaint with an audit row and lists it only for its owner", async () => {
    const created = await submit(cookie);
    expect(created.statusCode).toBe(201);
    const ticket = created.json<{ reference: string }>();
    const [row] = await owner.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, ticket.reference));
    expect(row).toMatchObject({ agentId, status: "open" });
    expect(row!.subjectEnc).not.toContain(body.subject);
    expect(row!.descriptionEnc).not.toContain(body.description);
    expect(unseal(createKeyring(config), row!.descriptionEnc)).toBe(body.description);
    const [audit] = await owner.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.target, ticket.reference));
    expect(audit).toMatchObject({ actorId: agentId, action: "support.ticket.created", meta: {} });
    const list = await app.inject({ url: route, headers: { cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({ items: [created.json()], hasMore: false });
    const other = await app.inject({ url: route, headers: { cookie: otherCookie } });
    expect(other.statusCode).toBe(200);
    expect(other.json()).toEqual({ items: [], hasMore: false });
    expect((await app.inject({ url: route })).statusCode).toBe(401);
  });

  it("stores the owned transaction snapshot, appends ordered remarks, and rejects remarks after resolution", async () => {
    const transactionRef = randomUUID();
    await owner.db.insert(transactions).values({
      id: transactionRef,
      agentId,
      service: "settlement",
      amount: 12345,
      state: "pending",
      deadlineAt: new Date(),
    });
    const lookup = `/portal/support/v1/transactions/settlement/${transactionRef}`;
    expect((await app.inject({ url: lookup, headers: { cookie: otherCookie } })).statusCode).toBe(
      422,
    );
    // Switched off since: the agent can still get help with the earlier payment.
    await owner.db
      .update(entitlements)
      .set({ enabled: false })
      .where(eq(entitlements.agentId, agentId));
    expect((await app.inject({ url: lookup, headers: { cookie } })).json()).toMatchObject({
      serviceCode: "settlement",
      transactionRef,
      amount: 12345,
      status: "pending",
    });
    const post = (url: string, payload: object, session = cookie) =>
      app.inject({
        method: "POST",
        url,
        payload,
        headers: { cookie: session, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      });
    const creation = await post(route, { ...body, serviceCode: "settlement", transactionRef });
    expect(creation.statusCode).toBe(201);
    const { reference } = creation.json();
    const ticketUrl = `${route}/${reference}`;
    const remarksUrl = `${ticketUrl}/remarks`;
    expect(
      (await app.inject({ url: ticketUrl, headers: { cookie: otherCookie } })).statusCode,
    ).toBe(404);
    expect((await post(remarksUrl, { text: "Not mine" }, otherCookie)).statusCode).toBe(404);
    expect((await post(remarksUrl, { text: "Still waiting" })).statusCode).toBe(201);
    expect((await post(remarksUrl, { text: "Please update" })).statusCode).toBe(201);
    const stored = await owner.db
      .select()
      .from(supportRemarks)
      .where(eq(supportRemarks.ticketId, reference));
    expect(stored).toHaveLength(2);
    expect(stored[0]!.textEnc).not.toContain("Still waiting");
    await owner.db
      .update(transactions)
      .set({ state: "success" })
      .where(eq(transactions.id, transactionRef));
    await owner.db
      .update(supportTickets)
      .set({ status: "resolved" })
      .where(eq(supportTickets.id, reference));
    expect((await post(remarksUrl, { text: "Late remark" })).statusCode).toBe(409);
    const detail = await app.inject({ url: ticketUrl, headers: { cookie } });
    expect(detail.json()).toMatchObject({
      status: "resolved",
      transaction: { transactionRef, status: "pending", amount: 12345 },
      remarks: [
        { authorKind: "agent", staffName: null, text: "Still waiting" },
        { authorKind: "agent", staffName: null, text: "Please update" },
      ],
    });
  });

  it("backfills encrypted legacy replies once and restores the latest staff remark for rollback", async () => {
    const sql = postgres(config.DATABASE_URL, { max: 1 });
    const run = async (path: string) =>
      sql.unsafe(await readFile(new URL(path, import.meta.url), "utf8")).simple();
    const sealer = createKeyring(config);
    const id = randomUUID();
    const legacy = seal(sealer, "Legacy reply");
    const latest = seal(sealer, "Latest staff remark");
    const repliedAt = new Date("2026-11-22T12:30:00.000Z");
    try {
      await sql`insert into support_tickets (id, agent_id, subject_enc, description_enc, reply_enc, replied_at)
        values (${id}, ${agentId}, ${seal(sealer, body.subject)}, ${seal(sealer, body.description)}, ${legacy}, ${repliedAt})`;
      for (let i = 0; i < 2; i++) await run("../drizzle/0051_support_remarks.sql");
      const [migrated] =
        await sql`select text_enc, staff_name, created_at from support_remarks where ticket_id = ${id}`;
      expect(migrated).toMatchObject({ text_enc: legacy, staff_name: null, created_at: repliedAt });
      await sql`insert into support_remarks (ticket_id, author_kind, text_enc) values (${id}, 'staff', ${latest})`;
      await run("../drizzle/down/0051_support_remarks.sql");
      await run("../drizzle/0051_support_remarks.sql");
      const [rolledBack] = await sql`select reply_enc from support_tickets where id = ${id}`;
      expect(rolledBack?.reply_enc).toBe(latest);
      expect(await sql`select id from support_remarks where ticket_id = ${id}`).toHaveLength(2);
    } finally {
      await sql.end();
    }
  });

  it("limits concurrent writes per agent", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => submit(otherCookie)));
    expect(results.map((result) => result.statusCode).sort()).toEqual([
      201, 201, 201, 201, 201, 429,
    ]);
    expect(
      Number(results.find((result) => result.statusCode === 429)?.headers["retry-after"]),
    ).toBeGreaterThan(0);
  });
});
