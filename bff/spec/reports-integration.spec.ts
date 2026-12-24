import { hashPassword } from "@rd/server-kit/password";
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
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";
import {
  reportPageSchema,
  reportServices,
  type ReportQuery,
} from "../src/modules/reports/types.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  aepsReceipts,
  agentCredentials,
  agents,
  bbpsReceipts,
  creditAccounts,
  creditRequests,
  dmtReceipts,
  entitlements,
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
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  let store: ReturnType<typeof createSimulatorStore>;
  let cookie: string;
  let otherCookie: string;
  let losePickupReply = false;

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
  const upiIds = Array.from(
    { length: 12 },
    (_, index) => `00000000-0000-4000-8100-${String(1200 - index).padStart(12, "0")}`,
  );
  const pgCardSuccessId = randomUUID();
  const pgCardExpiredId = randomUUID();
  const pgNetBankingId = randomUUID();
  const licSuccessId = randomUUID();
  const licFailedId = randomUUID();
  const cmsSuccessId = randomUUID();
  const cmsPendingId = randomUUID();
  const networkSentId = randomUUID();
  const networkReceivedId = randomUUID();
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
    await owner.db.execute(sql`CREATE DATABASE reports_sim`);
    const simUrl = new URL(config.DATABASE_URL);
    simUrl.pathname = "/reports_sim";
    await migrateSimulator(simUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simUrl.href,
      LOG_LEVEL: "silent",
      DEPLOY_ENV: "test",
      SIM_RESOLVE_INTERVAL_MS: 600_000,
    });
    store = createSimulatorStore(simConfig);
    simulator = await buildSimulator(simConfig, { store });
    const core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const result = await simulator.inject({
          url: url.pathname + url.search,
          method: init?.method as "GET" | "POST" | undefined,
          ...(typeof init?.body === "string" && { payload: init.body }),
          headers: Object.fromEntries(new Headers(init?.headers)),
        });
        if (
          losePickupReply &&
          url.pathname.endsWith("/cms/depositions") &&
          result.statusCode === 201
        ) {
          losePickupReply = false;
          throw new Error("Simulated disconnect after Core commit");
        }
        return new Response(result.body, {
          status: result.statusCode,
          headers: result.headers as HeadersInit,
        });
      },
    });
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
    await db
      .insert(entitlements)
      .values([
        ...reportServices
          .filter((serviceCode) => serviceCode !== "credit")
          .map((serviceCode) => ({ agentId, serviceCode, enabled: true })),
        { agentId: otherId, serviceCode: "recharge", enabled: true },
        { agentId: otherId, serviceCode: "upi", enabled: true },
        { agentId: otherId, serviceCode: "aeps", enabled: false },
      ]);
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
        state: "success",
        reasonCode: null,
      },
      {
        id: otherCredit,
        agentId: otherId,
        accountId,
        mode: "cash",
        amount: 40_000,
        depositDate: "2026-11-19",
        createdAt: at,
        state: "success",
      },
    ]);

    const sim = store.sql;
    const futureExpiry = new Date(Date.now() + 86_400_000);
    for (let index = 0; index < upiIds.length; index++) {
      const id = upiIds[index]!;
      const created = new Date(at.getTime() + (upiIds.length - index) * 1000);
      const status =
        index === 10
          ? "late_refunded"
          : index === 11
            ? "pending"
            : index === 9
              ? "late_credited"
              : "success";
      const utr = status === "pending" ? null : `UPI${String(index + 1).padStart(12, "0")}`;
      await sim`insert into upi_collections (id,client_ref,agent_id,request_hash,customer_mobile,amount,fee,commission,
        status,scenario,expires_at,qr_payload,utr,wallet_credit,paid_at,created_at,updated_at,completed_at)
        values (${id},${id},${agentId},'hash','9876543210',${10_000 + index * 1_000},50,30,
        ${status},'success',${status === "pending" ? futureExpiry : end},'upi://pay?tr=1',${utr},${status === "success" ? 10_080 : null},
        ${status === "pending" ? null : created},${created},${created},${status === "pending" ? null : created})`;
    }
    const outOfRangeUpi = randomUUID();
    await sim`insert into upi_collections (id,client_ref,agent_id,request_hash,customer_mobile,amount,fee,commission,
      status,scenario,expires_at,qr_payload,created_at,updated_at)
      values (${outOfRangeUpi},${outOfRangeUpi},${agentId},'hash','9876543211',10000,50,30,
      'success','success',${end},'upi://pay?tr=2',${new Date(start.getTime() - 1000)},${start})`;

    await sim`insert into pg_payments (id,agent_id,client_ref,request_hash,checkout_token,account_last4,quote,
      status,reason,provider_ref,return_url,created_at,expires_at,completed_at)
      values
      (${pgCardSuccessId},${agentId},${pgCardSuccessId},'h1',${randomUUID()},'4321',
       ${sim.json({ method: "card", amount: 50_000, fee: 250, settlementAmount: 49_750, card: { type: "debit", network: "Visa" } })},
       'success',null,'PG-REF-1','https://portal.v2.localhost/pg/return',${at},${end},${at}),
      (${pgCardExpiredId},${agentId},${pgCardExpiredId},'h2',${randomUUID()},null,
       ${sim.json({ method: "card", amount: 20_000, fee: 400, settlementAmount: 19_600, card: { type: "credit", network: "Mastercard" } })},
       'expired','SESSION_EXPIRED',null,'https://portal.v2.localhost/pg/return',${new Date(at.getTime() + 1000)},${end},${new Date(at.getTime() + 1000)}),
      (${pgNetBankingId},${agentId},${pgNetBankingId},'h3',${randomUUID()},null,
       ${sim.json({ method: "net_banking", amount: 30_000, fee: 300, settlementAmount: 29_700, card: null })},
       'pending',null,null,'https://portal.v2.localhost/pg/return',${new Date(at.getTime() + 2000)},${futureExpiry},null)`;

    await sim`insert into lic_payments (id,agent_id,client_ref,fetch_ref,policy_number,amount,fee,status,reason,created_at,completed_at)
      values
      (${licSuccessId},${agentId},${licSuccessId},${randomUUID()},'910000123',125_000,500,'success',null,${at},${at}),
      (${licFailedId},${agentId},${licFailedId},${randomUUID()},'910000101',80_000,500,'failed','PARTNER_DECLINED',${new Date(at.getTime() + 1000)},${new Date(at.getTime() + 1000)})`;

    await sim`insert into cms_payments (id,agent_id,client_ref,fetch_ref,biller_id,biller_name,reference,amount,fee,status,reason,created_at,completed_at)
      values
      (${cmsSuccessId},${agentId},${cmsSuccessId},${randomUUID()},'loan','Example Finance','LOAN-9988',125_000,500,'success',null,${at},${at}),
      (${cmsPendingId},${agentId},${cmsPendingId},${randomUUID()},'company','Example Company','9876500111',40_000,200,'pending',null,${new Date(at.getTime() + 1000)},null)`;

    await sim`insert into network_transfers (id,client_ref,quote_id,sender_id,recipient_id,recipient_name,recipient_mobile,
      sender_name,sender_mobile,kind,amount,fee,remarks,status,reason,created_at,completed_at)
      values
      (${networkSentId},${networkSentId},${randomUUID()},${agentId},${otherId},'Other report agent','9999000091',
       'Report agent','9999000090','credit',50_000,0,'Sent credit','success',null,${at},${at}),
      (${networkReceivedId},${networkReceivedId},${randomUUID()},${otherId},${agentId},'Report agent','9999000090',
       'Other report agent','9999000091','inter_network',25_000,200,'Received transfer','success',null,${new Date(at.getTime() + 1000)},${new Date(at.getTime() + 1000)})`;

    const sessions = createSessionStore(redis, config);
    cookie = `${sessionCookie}=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `${sessionCookie}=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis, core });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await simulator?.close();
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
      url: "/portal/reports/v1/reports",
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
    expect(second.items.map(({ id }) => id)).toEqual(rechargeIds.slice(10, -1));
    expect(second.items[0]).toMatchObject({ number: "••••5678" });
    expect(second.nextCursor).toBeNull();
    expect(second.items.map(({ id }) => id)).not.toContain(rechargeIds.at(-1));
    const other = await report("recharge", {}, otherCookie);
    expect(other.page.items.map(({ id }) => id)).toEqual([otherRecharge]);
  });

  it.each(["date", "amount"])("sorts by %s before paging and counts all matches", async (sort) => {
    const filter = { limit: "10", search: "report-ref", sort, direction: "asc" };
    const expected = [...rechargeIds.slice(0, -1)].reverse();
    const { page: first } = await report("recharge", filter);
    const { page: second } = await report("recharge", { ...filter, cursor: first.nextCursor! });
    expect(first.items.map(({ id }) => id)).toEqual(expected.slice(0, 10));
    expect(second.items.map(({ id }) => id)).toEqual(expected.slice(10));
    expect(first.counts).toEqual({ success: 12 });
    expect(second.counts).toEqual(first.counts);
    expect(second.nextCursor).toBeNull();
  });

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
      url: "/portal/reports/v1/reports/export",
      query: {
        service: "recharge",
        from: "2026-11-19",
        to: "2026-11-19",
        search: "report-ref",
        sort: "amount",
        direction: "asc",
      },
      headers: { cookie },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    const [header, ...lines] = response.body.split("\r\n");
    expect(header).toBe(
      '\uFEFF"Date & time (IST)","Number","Amount","Operator","Type","Transaction ID","Operator ref."',
    );
    expect(lines.map((line) => line.split(",").at(-2))).toEqual(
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
    const { page } = await report("aeps");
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
    const serializedItems = JSON.stringify(page.items).toLowerCase();
    expect(serializedItems).not.toContain("aadhaar");
    expect(serializedItems).not.toContain("pid");
  });

  it("joins credit accounts, shows full UTRs and isolates credit requests by agent", async () => {
    const { page } = await report("credit");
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
      state: "success",
      reasonCode: null,
      reference: null,
    });
    const other = await report("credit", {}, otherCookie);
    expect(other.page.items.map(({ id }) => id)).toEqual([otherCredit]);
    expect(other.page.items[0]).toMatchObject({ mode: "cash", utr: null, decidedAt: null });
  });

  it("rejects services the agent is not entitled to", async () => {
    const response = await app.inject({
      url: "/portal/reports/v1/reports",
      query: { service: "aeps", from: "2026-11-19", to: "2026-11-19" },
      headers: { cookie: otherCookie },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: "SERVICE_NOT_ENABLED" });
  });

  it("applies service-specific filters for recharge, aeps, bbps and credit", async () => {
    const recharge = await report("recharge", { kind: "prepaid" });
    expect(recharge.page.items).toHaveLength(2);
    expect(recharge.page.filters).toEqual([
      {
        key: "kind",
        label: "Type",
        options: [
          { value: "prepaid", label: "Prepaid" },
          { value: "postpaid", label: "Postpaid" },
          { value: "dth", label: "DTH" },
        ],
      },
    ]);
    expect((await report("recharge", { kind: "dth" })).page.items).toEqual([]);

    expect(
      (await report("aeps", { kind: "mini_statement" })).page.items.map(({ id }) => id),
    ).toEqual([aepsId]);
    expect((await report("aeps", { kind: "withdrawal" })).page.items).toEqual([]);

    const bbps = await report("bbps", { category: "electricity" });
    expect(bbps.page.items).toHaveLength(2);
    expect(bbps.page.filters).toEqual([
      {
        key: "category",
        label: "Category",
        options: [{ value: "electricity", label: "Electricity" }],
      },
    ]);

    expect((await report("credit", { mode: "neft" })).page.items.map(({ id }) => id)).toEqual([
      creditId,
    ]);
    expect((await report("credit", { mode: "imps" })).page.items).toEqual([]);
  });

  it("supports upi collections with IST range, search, sort, pagination and CSV export", async () => {
    const first = await report("upi", { limit: "10" });
    expect(first.page.items.map(({ id }) => id)).toEqual(upiIds.slice(0, 10));
    expect(first.page.items[0]).toMatchObject({
      service: "upi",
      customerMobile: "9876543210",
      utr: "UPI000000000001",
      state: "success",
    });
    expect(first.page.counts).toEqual({ success: 10 });
    expect(first.page.nextCursor).toBeNull();

    expect(
      (await report("upi", { search: "UPI000000000001" })).page.items.map(({ id }) => id),
    ).toEqual([upiIds[0]]);
    expect((await report("upi", { sort: "amount", direction: "desc" })).page.items[0]?.id).toBe(
      upiIds[9],
    );

    const exported = await app.inject({
      url: "/portal/reports/v1/reports/export",
      query: { service: "upi", from: "2026-11-19", to: "2026-11-19" },
      headers: { cookie },
    });
    expect(exported.statusCode).toBe(200);
    expect(exported.body).toContain("9876543210");
    expect(exported.body).toContain("UPI000000000001");
  });

  it("recovers a lost pickup initiation, requires fresh TPIN on replay and reports the settled debit", async () => {
    const tpin = "246810";
    await owner.db
      .update(agentCredentials)
      .set({ tpinHash: await hashPassword(tpin) })
      .where(eq(agentCredentials.agentId, agentId));
    await simulator.inject({
      method: "POST",
      url: "/_sim/wallets",
      payload: { agentId, balance: 500000 },
    });
    const key = randomUUID();
    const postHeaders = {
      cookie,
      origin: "http://localhost:3000",
      "x-requested-with": "portal",
      "idempotency-key": key,
    };
    const input = { employeeCode: "1234567", rupees: 250, expectedTotal: 25000 };
    const start = (proof?: string) =>
      app.inject({
        method: "POST",
        url: "/portal/cms/v1/depositions",
        headers: postHeaders,
        payload: { ...input, tpin: proof },
      });
    losePickupReply = true;
    expect((await start(tpin)).statusCode).toBe(202);
    const tracked = await app.inject({
      url: `/portal/cms/v1/depositions/by-key/${key}`,
      headers: { cookie },
    });
    const { deposition } = tracked.json();
    expect(deposition).toMatchObject({
      kind: "cash_pickup",
      status: "pending",
      challenge: { attemptsLeft: 3 },
    });
    expect((await start()).json().code).toBe("TPIN_REQUIRED");
    expect((await start(tpin)).json()).toMatchObject({
      id: deposition.id,
      challenge: deposition.challenge,
    });
    const result = await app.inject({
      method: "POST",
      url: `/portal/cms/v1/depositions/${deposition.id}/verify`,
      headers: postHeaders,
      payload: { challengeId: deposition.challenge.challengeId, attemptsLeft: 3, otp: "123456" },
    });
    expect(result.json()).toMatchObject({ id: deposition.id, status: "success" });
    const day = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
    expect((await report("cms", { from: day, to: day })).page.items).toContainEqual(
      expect.objectContaining({ id: deposition.id, cmsKind: "cash_pickup", amount: 25000 }),
    );
  });

  it("supports pg, insurance, cms and network reports with filters, search and masking rules", async () => {
    const pgAll = await report("pg");
    expect(pgAll.page.counts).toEqual({ success: 1 });
    expect(pgAll.page.filters).toEqual([
      {
        key: "cardType",
        label: "Card type",
        options: [
          { value: "debit", label: "Debit card" },
          { value: "credit", label: "Credit card" },
        ],
      },
      {
        key: "cardNetwork",
        label: "Card network",
        options: [{ value: "Visa", label: "Visa" }],
      },
    ]);
    const pgFiltered = await report("pg", { cardType: "credit", cardNetwork: "Mastercard" });
    expect(pgFiltered.page.items).toEqual([]);
    expect((await report("pg", { search: "PG-REF-1" })).page.items[0]).toMatchObject({
      id: pgCardSuccessId,
      accountNumber: "••••4321",
    });
    const destination = {
      accountNumber: "012345674321",
      holderName: "RAVI FICTIONAL",
      bankName: "Fictional Bank",
      ifsc: "FICT0000001",
      accountType: "savings",
    };
    const sim = store.sql;
    await sim`update pg_payments set destination=${sim.json(destination)} where id=${pgCardSuccessId}`;
    expect((await report("pg", { search: "PG-REF-1" })).page.items[0]).toMatchObject(destination);
    const pgCsv = await app.inject({
      url: "/portal/reports/v1/reports/export",
      query: { service: "pg", from: "2026-11-19", to: "2026-11-19" },
      headers: { cookie },
    });
    expect(pgCsv.statusCode).toBe(200);
    expect(pgCsv.body).toContain(destination.accountNumber);

    const lic = await report("insurance", { search: "910000123" });
    expect(lic.page.items).toHaveLength(1);
    expect(lic.page.items[0]).toMatchObject({
      id: licSuccessId,
      policyNumber: "910000123",
      reference: `LIC-${licSuccessId}`,
      total: 125_500,
    });

    const cms = await report("cms", { search: "LOAN-9988" });
    expect(cms.page.items).toHaveLength(1);
    expect(cms.page.items[0]).toMatchObject({
      id: cmsSuccessId,
      biller: "Example Finance",
      account: "LOAN-9988",
      reference: `CMS-${cmsSuccessId}`,
    });

    const netSent = await report("network", { transferDirection: "sent" });
    expect(netSent.page.items.map(({ id }) => id)).toEqual([networkSentId]);
    expect(netSent.page.items[0]).toMatchObject({
      kind: "credit",
      transferDirection: "sent",
      counterpartyMobile: "9999000091",
      remarks: "Sent credit",
    });
    const netReceived = await report("network", { transferDirection: "received" });
    expect(netReceived.page.items.map(({ id }) => id)).toEqual([networkReceivedId]);
    expect(netReceived.page.items[0]).toMatchObject({
      kind: "inter_network",
      transferDirection: "received",
      fee: 0,
      total: 25_000,
      counterpartyMobile: "9999000091",
    });
  });
});
