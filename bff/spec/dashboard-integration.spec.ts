import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  backofficeUsers,
  banners,
  entitlements,
  notices,
  serviceCatalogue,
  serviceIncidents,
  transactions,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Dashboard integration requires Docker in CI");
  available = false;
  console.warn("SKIP dashboard integration: Docker unavailable");
}

describe.skipIf(!available)("dashboard routes as the app role", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let cache: StartedTestContainer | undefined;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let sessions: ReturnType<typeof createSessionStore>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookie: string;
  let agent: typeof agents.$inferSelect;
  let other: typeof agents.$inferSelect;
  let updatedBy: string;
  const now = Date.now();
  const tpinChangedAt = new Date(now - 60_000);
  const moneyBlockedUntil = new Date(now + 3_600_000);
  const get = (path: string) => app.inject({ url: `/v1/${path}`, headers: { cookie } });

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    const uri = new URL(pg.getConnectionUri());
    const config = {
      ...testConfig(),
      DATABASE_URL: uri.href,
      REDIS_URL: `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`,
    };
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const connection = postgres(uri.href, { max: 1 });
    try {
      await connection`CREATE ROLE app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'fake-portal'`;
      await connection
        .unsafe(
          await readFile(new URL("../../deploy/sql/runtime-grants.sql", import.meta.url), "utf8"),
        )
        .simple();
    } finally {
      await connection.end();
    }
    const rows = await owner.db
      .insert(agents)
      .values([
        { name: "Fictional Agent", mobile: "9999000001", status: "active" },
        { name: "Another Agent", mobile: "9999000002", status: "active" },
      ])
      .returning();
    [agent, other] = [rows[0]!, rows[1]!];
    await owner.db.insert(agentCredentials).values({
      agentId: agent.id,
      passwordHash: "fake-password-hash",
      pinHash: "fake-pin-hash",
      tpinHash: "fake-tpin-hash",
      tpinChangedAt,
      moneyBlockedUntil,
    });
    await owner.db.insert(entitlements).values([
      { agentId: agent.id, serviceCode: "recharge", enabled: true },
      { agentId: agent.id, serviceCode: "bbps", enabled: false },
      { agentId: other.id, serviceCode: "bbps", enabled: true },
      { agentId: agent.id, serviceCode: "aeps", enabled: true },
    ]);
    await owner.db
      .update(serviceCatalogue)
      .set({ enabled: false })
      .where(eq(serviceCatalogue.code, "aeps"));
    const [editor] = await owner.db
      .insert(backofficeUsers)
      .values({
        name: "Fictional Editor",
        email: "editor@example.test",
        passwordHash: "fake",
        role: "manager",
      })
      .returning({ id: backofficeUsers.id });
    updatedBy = editor!.id;
    uri.username = "app";
    uri.password = "fake-portal";
    database = createDatabase({ ...config, DATABASE_URL: uri.href });
    redis = createRedis(config);
    await redis.connect();
    app = await buildApp(config, { database, redis });
    sessions = createSessionStore(redis, config);
    const { id } = await sessions.create(agent.id, "active");
    cookie = `__Host-sid=${id}`;
  });
  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("requires a session for home, summary and profile and disables caching", async () => {
    for (const path of ["home", "dashboard/summary", "profile"]) {
      const response = await app.inject(`/v1/${path}`);
      expect(response.statusCode).toBe(401);
      expect(response.json().code).toBe("SESSION_EXPIRED");
      expect(response.headers["cache-control"]).toBe("no-store");
    }
  });

  it("summarizes only the agent's payment transactions across seven IST days", async () => {
    const [summaryAgent] = await owner.db
      .insert(agents)
      .values({ name: "Summary Agent", mobile: "9999000003", status: "active" })
      .returning({ id: agents.id });
    await owner.db.insert(agentCredentials).values({
      agentId: summaryAgent!.id,
      passwordHash: "fake-password-hash",
      pinHash: "fake-pin-hash",
      tpinHash: "fake-tpin-hash",
    });
    const session = await sessions.create(summaryAgent!.id, "active");
    const getSummary = () =>
      app.inject({ url: "/v1/dashboard/summary", headers: { cookie: `__Host-sid=${session.id}` } });
    const asOf = new Date("2026-11-20T06:30:00.000Z");
    const row = (
      service: string,
      amount: number,
      state: string,
      at: string,
      agentId = summaryAgent!.id,
    ) => ({
      id: randomUUID(),
      agentId,
      service,
      amount,
      state,
      createdAt: new Date(at),
      deadlineAt: asOf,
    });
    const emptyDays = Array.from({ length: 7 }, (_, index) => ({
      date: `2026-11-${14 + index}`,
      volume: 0,
      count: 0,
      success: 0,
      failed: 0,
    }));

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(asOf);
    try {
      const empty = await getSummary();
      expect(empty.statusCode).toBe(200);
      expect(empty.headers["cache-control"]).toBe("no-store");
      expect(empty.json()).toEqual({
        asOf: asOf.toISOString(),
        today: {
          volume: 0,
          count: 0,
          success: 0,
          pending: 0,
          failed: 0,
          reversed: 0,
          successRate: null,
        },
        yesterday: { volume: 0, count: 0 },
        last7Days: emptyDays,
        serviceMix: [],
        todayReview: [],
      });

      await owner.db
        .insert(transactions)
        .values([
          row("recharge", 900, "success", "2026-11-13T23:59:59+05:30"),
          row("aeps", 3000, "success", "2026-11-14T00:00:00+05:30"),
          row("bbps", 2000, "success", "2026-11-19T23:59:00+05:30"),
          row("bbps", 1000, "success", "2026-11-20T00:01:00+05:30"),
          row("recharge", 500, "success", "2026-11-20T00:02:00+05:30"),
          row("bc", 2500, "failed", "2026-11-20T00:03:00+05:30"),
          row("settlement", 4000, "pending", "2026-11-20T00:04:00+05:30"),
          row("aeps", 2000, "reversed", "2026-11-20T00:05:00+05:30"),
          row("aeps", 0, "success", "2026-11-20T00:06:00+05:30"),
          row("credit", 30_000, "success", "2026-11-20T00:07:00+05:30"),
          row("recharge", 800, "success", "2026-11-20T00:08:00+05:30", other.id),
          row("recharge", 700, "success", "2026-11-21T00:00:00+05:30"),
        ]);

      const response = await getSummary();
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        asOf: asOf.toISOString(),
        today: {
          volume: 10_000,
          count: 5,
          success: 2,
          pending: 1,
          failed: 1,
          reversed: 1,
          successRate: 2 / 3,
        },
        yesterday: { volume: 2000, count: 1 },
        last7Days: [
          { date: "2026-11-14", volume: 3000, count: 1, success: 1, failed: 0 },
          ...emptyDays.slice(1, 5),
          { date: "2026-11-19", volume: 2000, count: 1, success: 1, failed: 0 },
          { date: "2026-11-20", volume: 10_000, count: 5, success: 2, failed: 1 },
        ],
        todayReview: [
          { service: "bc", pending: 0, failed: 1 },
          { service: "settlement", pending: 1, failed: 0 },
        ],
        serviceMix: [
          { service: "aeps", volume: 5000, count: 2 },
          { service: "settlement", volume: 4000, count: 1 },
          { service: "bbps", volume: 3000, count: 2 },
          { service: "bc", volume: 2500, count: 1 },
          { service: "recharge", volume: 500, count: 1 },
        ],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns enabled catalogue tiles in order, marking only own enabled entitlements available", async () => {
    const response = await get("home");
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json().tiles).toEqual(
      [
        ["recharge", "smartphone"],
        ["bbps", "receipt"],
        ["bc", "bank"],
        ["settlement", "swap"],
        ["upi", "qr"],
        ["pg", "card"],
        ["insurance", "shield"],
        ["cms", "payments"],
        ["network", "hub"],
      ].map(([code, icon]) => ({
        code,
        icon,
        titleKey: `services.${code}`,
        route: code === "bc" ? "/dmt" : `/${code}`,
        remote: code === "bc" ? "dmt" : code,
        available: code === "recharge",
        incident: null,
      })),
    );
  });

  it("reads published banners and notices with the specified priority, recency and limits", async () => {
    const common = { body: "Example", startsAt: new Date(now - 60_000), updatedBy };
    const entries = Array.from({ length: 7 }, (_, index) => ({
      ...common,
      title: `published-${index}`,
      updatedAt: new Date(now - (index + 1) * 1000),
    }));
    const excluded = [
      { ...common, title: "expired", endsAt: new Date(now) },
      { ...common, title: "future", startsAt: new Date(now + 3_600_000) },
      { ...common, title: "inactive", active: false },
    ];
    await owner.db
      .insert(banners)
      .values([
        ...entries.map((entry, index) => ({ ...entry, sortOrder: index === 6 ? 0 : 1 })),
        ...excluded.map((entry) => ({ ...entry, sortOrder: -1 })),
      ]);
    await owner.db.insert(notices).values([
      ...entries.map((entry, index) => ({
        ...entry,
        severity:
          index === 6 || index === 5
            ? ("critical" as const)
            : index === 3 || index === 4
              ? ("warning" as const)
              : ("info" as const),
      })),
      ...excluded.map((entry) => ({ ...entry, severity: "critical" as const })),
    ]);
    const response = await get("home");
    expect(response.statusCode).toBe(200);
    const payload = response.json();
    expect(payload.banners.map(({ title }: { title: string }) => title)).toEqual(
      [6, 0, 1, 2, 3].map((index) => `published-${index}`),
    );
    expect(payload.notices.map(({ title }: { title: string }) => title)).toEqual(
      [5, 6, 3, 4, 0].map((index) => `published-${index}`),
    );
    expect(payload.banners[0]).toEqual({
      id: expect.any(String),
      title: "published-6",
      body: "Example",
      linkRoute: null,
    });
    expect(payload.notices[0]).toEqual({
      id: expect.any(String),
      title: "published-5",
      body: "Example",
      severity: "critical",
      publishedAt: common.startsAt.toISOString(),
    });
  });

  it("preserves tiles and transactions when a content read fails", async () => {
    await owner.db.execute(sql`revoke select on admin.banners from app`);
    try {
      const response = await get("home");
      expect(response.statusCode).toBe(200);
      expect(response.json().tiles).toHaveLength(9);
      expect(response.json().banners).toEqual([]);
    } finally {
      await owner.db.execute(sql`grant select on admin.banners to app`);
    }
  });

  it("returns just the agent's five most recent transaction views in paise", async () => {
    const rows = Array.from({ length: 7 }, (_, index) => ({
      id: randomUUID(),
      agentId: agent.id,
      service: "bbps",
      amount: 1000 + index,
      state: "success",
      deadlineAt: new Date(now + 60_000),
      createdAt: new Date(now - (index + 1) * 1_000),
    }));
    await owner.db
      .insert(transactions)
      .values([
        ...rows,
        { ...rows[0]!, id: randomUUID(), agentId: other.id, createdAt: new Date(now) },
      ]);
    const response = await get("home");
    expect(response.statusCode).toBe(200);
    expect(response.json().recentTransactions).toEqual(
      rows.slice(0, 5).map(({ id, service, amount, state, createdAt }) => ({
        id,
        service,
        amount,
        state,
        createdAt: createdAt.toISOString(),
      })),
    );
  });

  it("returns only the current agent's public profile, factors and enabled entitlements", async () => {
    const response = await get("profile");
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      id: agent.id,
      name: agent.name,
      mobile: agent.mobile,
      status: "active",
      role: "agent",
      createdAt: agent.createdAt.toISOString(),
      entitlements: ["aeps", "recharge"],
      factors: { pinSet: true, tpinSet: true, tpinChangedAt: tpinChangedAt.toISOString() },
      moneyBlockedUntil: moneyBlockedUntil.toISOString(),
    });
  });

  it("grants the app role catalogue and published-content table reads", async () => {
    const [grants] = await database.db.execute(sql`select
      has_table_privilege('public.service_catalogue', 'SELECT') as catalogue,
      has_table_privilege('admin.banners', 'SELECT') as banners,
      has_table_privilege('admin.notices', 'SELECT') as notices,
      has_table_privilege('admin.backoffice_users', 'SELECT') as staff`);
    expect(grants).toEqual({ catalogue: true, banners: true, notices: true, staff: false });
  });

  it("maps active incidents onto matching tiles, ignores expired/future rows, and tolerates incident read failure", async () => {
    await owner.db.insert(serviceIncidents).values([
      {
        serviceCode: "recharge",
        status: "down",
        message: "Operator outage",
        startsAt: new Date(now - 60_000),
        endsAt: new Date(now + 60_000),
        updatedBy,
      },
      {
        serviceCode: "bbps",
        status: "degraded",
        message: "Expired",
        startsAt: new Date(now - 120_000),
        endsAt: new Date(now - 1_000),
        updatedBy,
      },
      {
        serviceCode: "bc",
        status: "down",
        message: "Future",
        startsAt: new Date(now + 3_600_000),
        endsAt: null,
        updatedBy,
      },
    ]);
    try {
      const ok = await get("home");
      expect(ok.statusCode).toBe(200);
      const byCode = new Map(
        ok
          .json()
          .tiles.map((tile: { code: string; incident: unknown }) => [tile.code, tile.incident]),
      );
      expect(byCode.get("recharge")).toEqual({ status: "down", message: "Operator outage" });
      expect(byCode.get("bbps")).toBeNull();
      expect(byCode.get("bc")).toBeNull();

      await owner.db.execute(sql`revoke select on public.service_incidents from app`);
      try {
        const degraded = await get("home");
        expect(degraded.statusCode).toBe(200);
        expect(degraded.json().tiles).toHaveLength(9);
        expect(
          degraded.json().tiles.every((tile: { incident: unknown }) => tile.incident === null),
        ).toBe(true);
      } finally {
        await owner.db.execute(sql`grant select on public.service_incidents to app`);
      }
    } finally {
      await owner.db.delete(serviceIncidents);
    }
  });
});
