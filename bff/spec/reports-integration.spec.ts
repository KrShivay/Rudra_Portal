import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, inArray, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { reportPageSchema, type ReportQuery } from "../src/modules/reports/types.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  aepsReceipts,
  agentCredentials,
  agents,
  bbpsReceipts,
  creditAccounts,
  creditRequests,
  dmtReceipts,
  rechargeReceipts,
  transactions,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { seal } from "../src/platform/sealed.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP reports integration: container runtime unavailable.");
}

describe.skipIf(!available)("service reports with PostgreSQL and Redis", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookie: string;
  let otherCookie: string;

  const config = testConfig();
  const keyring = createKeyring(config);
  const agentId = randomUUID();
  const otherId = randomUUID();
  const rechargeIds = Array.from(
    { length: 13 },
    (_, index) => `00000000-0000-4000-8000-${String(1200 - index).padStart(12, "0")}`,
  );
  const otherRecharge = randomUUID();
  const bbpsId = randomUUID();
  const legacyBbpsId = randomUUID();
  const transferId = randomUUID();
  const verifyId = randomUUID();
  const aepsId = randomUUID();
  const creditId = randomUUID();
  const otherCredit = randomUUID();
  const at = new Date("2026-11-19T08:00:00.123Z");
  const start = new Date("2026-11-18T18:30:00.000Z");
  const end = new Date("2026-11-19T18:30:00.000Z");

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-reports-app'`;
      await setup
        .unsafe(
          await readFile(new URL("../../deploy/sql/runtime-grants.sql", import.meta.url), "utf8"),
        )
        .simple();
    } finally {
      await setup.end();
    }
    const bffUrl = new URL(config.DATABASE_URL);
    bffUrl.username = "app";
    bffUrl.password = "fixture-reports-app";
    database = createDatabase({ ...config, DATABASE_URL: bffUrl.href });
    redis = createRedis(config);
    await redis.connect();

    const db = owner.db;
    await db.insert(agents).values([
      { id: agentId, mobile: "9999000090", name: "Report agent", status: "active" },
      { id: otherId, mobile: "9999000091", name: "Other report agent", status: "active" },
    ]);
    await db.insert(agentCredentials).values(
      [agentId, otherId].map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
        mustChange: false,
      })),
    );
    const common = {
      agentId,
      amount: 25_000,
      state: "success",
      createdAt: at,
      completedAt: at,
      deadlineAt: end,
      partnerRef: "REPORT-REF",
    };
    await db.insert(transactions).values([
      ...rechargeIds.map((id, index) => ({
        ...common,
        id,
        service: "recharge",
        ...(index === 0 && {
          createdAt: new Date(end.getTime() - 1),
          completedAt: new Date(end.getTime() - 1),
        }),
        ...(index === 12 && {
          createdAt: start,
          state: "pending",
          completedAt: null,
          partnerRef: null,
        }),
      })),
      { ...common, id: otherRecharge, agentId: otherId, service: "recharge" },
      {
        ...common,
        id: randomUUID(),
        service: "recharge",
        createdAt: new Date(start.getTime() - 1),
      },
      { ...common, id: randomUUID(), service: "recharge", createdAt: end },
      { ...common, id: bbpsId, service: "bbps", partnerRef: "BBPS-REF" },
      { ...common, id: legacyBbpsId, service: "bbps", partnerRef: "LEGACY-BBPS-REF" },
      { ...common, id: transferId, service: "bc", amount: 101_000, partnerRef: "BANK-REF" },
      { ...common, id: verifyId, service: "bc", amount: 100, partnerRef: "VERIFY-REF" },
      { ...common, id: aepsId, service: "aeps", amount: 0, partnerRef: "RRN-REF" },
    ]);
    await db
      .update(transactions)
      .set({ createdAt: sql`'2026-11-19T08:00:00.123456Z'::timestamptz` })
      .where(inArray(transactions.id, rechargeIds.slice(1, 11)));
    await db
      .update(transactions)
      .set({ createdAt: sql`'2026-11-19T08:00:00.123455Z'::timestamptz` })
      .where(eq(transactions.id, rechargeIds[11]!));
    await db.insert(rechargeReceipts).values([
      {
        transactionId: rechargeIds[0]!,
        kind: "prepaid",
        operatorName: "Example Mobile",
        circleName: "Karnataka",
        numberLast4: "1234",
        numberEnc: seal(keyring, "9876541234"),
      },
      {
        transactionId: rechargeIds[10]!,
        kind: "prepaid",
        operatorName: "Example Mobile",
        numberLast4: "5678",
        numberEnc: null,
      },
    ]);
    await db.insert(bbpsReceipts).values([
      {
        transactionId: bbpsId,
        billerName: "Cedar Power",
        category: "electricity",
        paramsMasked: { account: "••••4567", serviceZone: "••••2345" },
        paramsEnc: seal(
          keyring,
          JSON.stringify({ account: "ABC1234567", serviceZone: "ZONE2345" }),
        ),
        customerName: "Fictional Customer",
        billNumber: "BILL-5432",
      },
      {
        transactionId: legacyBbpsId,
        billerName: "Cedar Power",
        category: "electricity",
        paramsMasked: { account: "••••9876" },
        paramsEnc: null,
      },
    ]);
    const dmt = {
      senderMobileEnc: seal(keyring, "9999001122"),
      beneficiaryName: "Fictional Beneficiary",
      bankName: "Example Bank",
      ifsc: "EXAM0000001",
    };
    await db.insert(dmtReceipts).values([
      {
        ...dmt,
        transactionId: transferId,
        kind: "transfer",
        accountNumberEnc: seal(keyring, "123456783344"),
        fee: 1_000,
        mode: "imps",
      },
      {
        ...dmt,
        transactionId: verifyId,
        kind: "verify",
        accountNumberEnc: seal(keyring, "XXXX5566"),
        fee: 100,
        verificationRefEnc: seal(keyring, "SEALED-VERIFY-26"),
        verificationRefHash: keyring.reportReferenceHash(agentId, "SEALED-VERIFY-26"),
      },
    ]);
    await db.insert(aepsReceipts).values({
      transactionId: aepsId,
      kind: "mini_statement",
      bankName: "Example Bank",
      iin: "900001",
      customerMobileEnc: seal(keyring, "9876504321"),
    });
    const accountId = randomUUID();
    await db.insert(creditAccounts).values({
      id: accountId,
      bankName: "Example Bank",
      accountLast4: "0001",
      ifsc: "EXAM0000001",
      accountRef: "report-account",
      modes: ["neft", "cash"],
      active: false,
    });
    await db.insert(creditRequests).values([
      {
        id: creditId,
        agentId,
        accountId,
        mode: "neft",
        amount: 50_000,
        utr: "EXAMPLEDPS6789",
        depositDate: "2026-11-18",
        createdAt: at,
        decidedAt: at,
        state: "failed",
        reasonCode: "PARTNER_DECLINED",
      },
      {
        id: otherCredit,
        agentId: otherId,
        accountId,
        mode: "cash",
        amount: 40_000,
        depositDate: "2026-11-19",
        createdAt: at,
      },
    ]);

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

  async function report(
    service: ReportQuery["service"],
    filters: Record<string, string> = {},
    session = cookie,
  ) {
    const response = await app.inject({
      url: "/v1/reports",
      query: { service, from: "2026-11-19", to: "2026-11-19", ...filters },
      headers: { cookie: session },
    });
    expect(response.statusCode, response.body).toBe(200);
    return { page: reportPageSchema.parse(response.json()), body: response.body };
  }

  it("filters the inclusive IST day and pages by exact timestamp and ID", async () => {
    const first = await report("recharge", { limit: "10" });
    expect(first.page.items.map(({ id }) => id)).toEqual(rechargeIds.slice(0, 10));
    expect(first.page.items[0]).toMatchObject({
      service: "recharge",
      kind: "prepaid",
      operator: "Example Mobile",
      circle: "Karnataka",
      number: "9876541234",
      amount: 25_000,
      total: 25_000,
      reference: "REPORT-REF",
      createdAt: "2026-11-19T18:29:59.999Z",
    });
    expect(first.page.nextCursor).toBeTypeOf("string");
    const { page: second } = await report("recharge", {
      limit: "10",
      cursor: first.page.nextCursor!,
    });
    expect(second.items.map(({ id }) => id)).toEqual(rechargeIds.slice(10));
    expect(second.items[0]).toMatchObject({ number: "••••5678" });
    expect(second.nextCursor).toBeNull();
    expect(second.items.at(-1)).toEqual({
      id: rechargeIds.at(-1),
      service: "recharge",
      createdAt: start.toISOString(),
      completedAt: null,
      amount: 25_000,
      total: 25_000,
      state: "pending",
      reasonCode: null,
      reference: null,
    });
    const pending = await report("recharge", { state: "pending" });
    expect(pending.page.items).toEqual([second.items.at(-1)]);
    const other = await report("recharge", {}, otherCookie);
    expect(other.page.items.map(({ id }) => id)).toEqual([otherRecharge]);
  });

  it.each(["date", "amount", "status"])(
    "sorts by %s before paging and counts all matches",
    async (sort) => {
      const filter = { limit: "10", search: "report-ref", sort, direction: "asc" };
      const expected = [...rechargeIds.slice(0, -1)].reverse();
      const { page: first } = await report("recharge", filter);
      const { page: second } = await report("recharge", { ...filter, cursor: first.nextCursor! });
      expect(first.items.map(({ id }) => id)).toEqual(expected.slice(0, 10));
      expect(second.items.map(({ id }) => id)).toEqual(expected.slice(10));
      expect(first.counts).toEqual({ pending: 0, success: 12, failed: 0, reversed: 0 });
      expect(second.counts).toEqual(first.counts);
      expect(second.nextCursor).toBeNull();
    },
  );

  it("finds later-page references and matches sealed references only by exact hash", async () => {
    const later = rechargeIds[11]!;
    expect(
      (await report("recharge", { limit: "10", search: later })).page.items.map(({ id }) => id),
    ).toEqual([later]);
    expect((await report("recharge", { search: later }, otherCookie)).page.items).toEqual([]);
    expect(
      (await report("bc", { search: "sealed-verify-26" })).page.items.map(({ id }) => id),
    ).toEqual([verifyId]);
    expect((await report("bc", { search: "sealed-verify" })).page.items).toEqual([]);
    expect((await report("bbps", { search: "bill-5432" })).page.items.map(({ id }) => id)).toEqual([
      bbpsId,
    ]);
    expect((await report("credit", { search: "dps6789" })).page.items.map(({ id }) => id)).toEqual([
      creditId,
    ]);
  });

  it("exports the full authorized result set with the same filters and order", async () => {
    const response = await app.inject({
      url: "/v1/reports/export",
      query: {
        service: "recharge",
        from: "2026-11-19",
        to: "2026-11-19",
        state: "success",
        search: "report-ref",
        sort: "amount",
        direction: "asc",
      },
      headers: { cookie },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    const [header, ...lines] = response.body.split("\r\n");
    expect(header).toContain('"createdAt (IST)"');
    expect(lines.map((line) => line.split(",")[0])).toEqual(
      [...rechargeIds.slice(0, -1)].reverse().map((id) => `"${id}"`),
    );
    expect(response.body).not.toContain(otherRecharge);
  });

  it("reports the first BBPS parameter and falls back for an older receipt", async () => {
    const { page, body } = await report("bbps");
    expect(page.items).toHaveLength(2);
    expect(page.items.find(({ id }) => id === bbpsId)).toMatchObject({
      biller: "Cedar Power",
      category: "electricity",
      customerName: "Fictional Customer",
      billNumber: "BILL-5432",
      account: "ABC1234567",
      reference: "BBPS-REF",
    });
    expect(page.items.find(({ id }) => id === legacyBbpsId)).toMatchObject({
      account: "••••9876",
    });
    expect(body).not.toContain("ZONE2345");
  });

  it("uses the DMT receipt amounts and shows the full sender and account numbers", async () => {
    const { page } = await report("bc");
    expect(page.items).toHaveLength(2);
    expect(page.items.find(({ id }) => id === transferId)).toMatchObject({
      kind: "transfer",
      amount: 100_000,
      fee: 1_000,
      total: 101_000,
      reference: "BANK-REF",
      senderMobile: "9999001122",
      senderName: null,
      beneficiaryName: "Fictional Beneficiary",
      bankName: "Example Bank",
      accountNumber: "123456783344",
      ifsc: "EXAM0000001",
      mode: "imps",
    });
    expect(page.items.find(({ id }) => id === verifyId)).toMatchObject({
      kind: "verify",
      amount: 0,
      fee: 100,
      total: 100,
      mode: null,
      accountNumber: "XXXX5566",
    });
  });

  it("reports the stored AePS kind, bank and full mobile number", async () => {
    const { page, body } = await report("aeps");
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: aepsId,
      kind: "mini_statement",
      bankName: "Example Bank",
      iin: "900001",
      customerMobile: "9876504321",
      amount: 0,
      reference: "RRN-REF",
    });
    expect(body.toLowerCase()).not.toContain("aadhaar");
  });

  it("joins credit accounts, shows full UTRs and isolates credit requests by agent", async () => {
    const { page } = await report("credit", { state: "failed" });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: creditId,
      companyAccount: "Example Bank ••0001",
      mode: "neft",
      utr: "EXAMPLEDPS6789",
      depositDate: "2026-11-18",
      decidedAt: at.toISOString(),
      completedAt: at.toISOString(),
      amount: 50_000,
      total: 50_000,
      state: "failed",
      reasonCode: "PARTNER_DECLINED",
      reference: null,
    });
    const other = await report("credit", {}, otherCookie);
    expect(other.page.items.map(({ id }) => id)).toEqual([otherCredit]);
    expect(other.page.items[0]).toMatchObject({ mode: "cash", utr: null, decidedAt: null });
  });
});
