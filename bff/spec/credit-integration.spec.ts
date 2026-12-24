import { createHash, randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { hash } from "@node-rs/argon2";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { CoreClient } from "../src/core/contract/client.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { istDay } from "../src/modules/auth/factor-repository.js";
import { createCreditService } from "../src/modules/credit/service.js";
import { CREDIT_SLIP_MAX_BYTES, type CreditView } from "../src/modules/credit/types.js";
import { createSseHub } from "../src/modules/transactions/events.js";
import { createTransactionService } from "../src/modules/transactions/service.js";
import { readTransactionFeed } from "../src/modules/transactions/worker.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  auditLog,
  creditAccounts,
  creditDecisions,
  creditEdits,
  creditRequests,
  creditSlips,
  entitlements,
  transactions,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { unseal } from "../src/platform/sealed.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP credit integration: container runtime unavailable.");
}

describe.skipIf(!available)("credit requests with restricted roles and Core simulator", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let admin: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  let service: ReturnType<typeof createCreditService>;
  let debits: ReturnType<typeof createTransactionService>;
  let core: CoreClient;
  let cookie: string;
  let otherCookie: string;
  let accountId: string;
  let inactiveAccountId: string;
  let attachedSlipId: string;
  let agentId: string;
  let otherId: string;
  let hub: ReturnType<typeof createSseHub> | undefined;
  let loseCreateResponse = false;
  let coreLookupUnavailable = false;
  let decisionUnavailable = false;
  const config = testConfig();
  const context = { requestId: "credit-suite" };
  const adminId = randomUUID();
  const now = new Date();
  const today = istDay(now);
  const tpin = "482619";
  const requestSlips = new Map<string, string>();
  const origin = { origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" };
  const pdf = Buffer.from("%PDF-1.7\n%\xff\x00bytes\n%%EOF\n", "latin1");
  const get = (url: string, session = cookie) =>
    app.inject({ url: `/portal/credit/v1${url}`, headers: { cookie: session } });
  const upload = (data: Buffer, contentType = "application/pdf", session = cookie) =>
    app.inject({
      method: "POST",
      url: "/portal/credit/v1/slips",
      headers: { ...origin, cookie: session, "content-type": contentType },
      payload: data,
    });
  async function fixtureSlip() {
    return (await service.uploadSlip(agentId, "application/pdf", pdf)).slipId;
  }
  async function request(overrides: Record<string, unknown> = {}, idempotencyKey = randomUUID()) {
    let slipId = requestSlips.get(idempotencyKey);
    if (!slipId && !Object.hasOwn(overrides, "slipId")) {
      slipId = await fixtureSlip();
      requestSlips.set(idempotencyKey, slipId);
    }
    return app.inject({
      method: "POST",
      url: "/portal/credit/v1/requests",
      headers: { ...origin, cookie, "idempotency-key": idempotencyKey },
      payload: {
        accountId,
        mode: "neft",
        amount: 12_000,
        depositDate: today,
        utr: randomUUID().slice(0, 8),
        branchName: "Main Branch",
        branchCode: "A122",
        remarks: "Wallet funding",
        tpin,
        slipId,
        ...overrides,
      },
    });
  }
  const edit = (id: string, payload: object, key = randomUUID()) =>
    app.inject({
      method: "PATCH",
      url: `/portal/credit/v1/requests/${id}`,
      headers: { ...origin, cookie, "idempotency-key": key },
      payload,
    });
  async function create(overrides?: Record<string, unknown>) {
    const response = await request(overrides);
    expect(response.statusCode, response.body).toBe(201);
    return response.json<CreditView>();
  }
  const cancel = (id: string, session = cookie) =>
    app.inject({
      method: "POST",
      url: `/portal/credit/v1/requests/${id}/cancel`,
      headers: { ...origin, cookie: session },
      payload: { remarks: "Cancel this request" },
    });
  const feed = () =>
    readTransactionFeed(debits, core, context.requestId, service.applyCoreTransaction);
  const queued = (
    requestId: string,
    decision: "approve" | "reject",
    reasonCode?: "AMOUNT_MISMATCH",
  ) =>
    admin.db
      .insert(creditDecisions)
      .values({ requestId, actor: "admin", decision, decidedBy: adminId, reasonCode });
  async function outbox(id: string) {
    return (
      await owner.db.select().from(creditDecisions).where(eq(creditDecisions.requestId, id))
    )[0];
  }

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    config.MONEY_AGENT_LIMIT = 100;
    owner = createDatabase(config);
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE DATABASE credit_simulator`;
      await setup`CREATE ROLE app LOGIN PASSWORD 'fake-credit-app'`;
      await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-credit-admin'`;
      await migrate(owner.db, { migrationsFolder: "./drizzle" });
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"])
        await setup
          .unsafe(await readFile(new URL(`../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
    } finally {
      await setup.end();
    }
    function asRole(username: string, password: string) {
      const url = new URL(config.DATABASE_URL);
      url.username = username;
      url.password = password;
      return createDatabase({ ...config, DATABASE_URL: url.href });
    }
    database = asRole("app", "fake-credit-app");
    admin = asRole("admin_app", "fake-credit-admin");
    const simulatorUrl = new URL(config.DATABASE_URL);
    simulatorUrl.pathname = "/credit_simulator";
    await migrateSimulator(simulatorUrl.href);
    simulator = await buildSimulator(
      simulatorConfigSchema.parse({
        SIM_DATABASE_URL: simulatorUrl.href,
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
        SIM_OPENING_BALANCE: 5000,
      }),
    );
    core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const unavailable = () => new Response(null, { status: 503 });
        if (coreLookupUnavailable && url.pathname.startsWith("/v1/transactions/by-client-ref/"))
          return unavailable();
        if (decisionUnavailable && url.pathname.endsWith("/decision")) return unavailable();
        const response = await simulator.inject({
          url: url.pathname + url.search,
          method: (init?.method ?? "GET") as "GET" | "POST" | "PATCH",
          headers: Object.fromEntries(new Headers(init?.headers)),
          payload: typeof init?.body === "string" ? init.body : undefined,
        });
        if (loseCreateResponse && url.pathname === "/v1/transactions" && init?.method === "POST")
          return unavailable();
        return new Response(response.statusCode === 204 ? null : response.body, {
          status: response.statusCode,
          headers: { "content-type": "application/json" },
        });
      },
    });
    agentId = randomUUID();
    otherId = randomUUID();
    await owner.db.insert(agents).values([
      { id: agentId, name: "Funding Agent", mobile: "9999000010", status: "active" },
      { id: otherId, name: "Other Agent", mobile: "9999000011", status: "active" },
    ]);
    const tpinHash = await hash(tpin);
    await owner.db.insert(agentCredentials).values(
      [agentId, otherId].map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash,
        mustChange: false,
        moneyBlockedUntil: new Date(now.getTime() + 3_600_000),
      })),
    );
    accountId = randomUUID();
    inactiveAccountId = randomUUID();
    await admin.db.insert(creditAccounts).values([
      {
        id: accountId,
        bankName: "Fixture Bank",
        accountLast4: "0042",
        ifsc: "TEST0000042",
        accountRef: "fixture_bank",
        modes: ["neft", "cash"],
        depositDetails: {
          accountNumber: "100000000042",
          accountHolder: "Fixture Wallet Company",
          accountBranch: "Receiving branch",
          acceptsCheque: true,
          challanTemplate: "pnb",
          instructions: "Keep the deposit receipt.",
        },
        cashBranches: Array.from({ length: 26 }, (_, index) => ({
          name: `Branch ${index + 1}`,
          city: index === 25 ? "Pune" : "Mumbai",
          state: "Maharashtra",
          address: `${index + 1} Test Road`,
          pinCode: index === 25 ? "411001" : "400001",
        })),
      },
      {
        id: inactiveAccountId,
        bankName: "Inactive Bank",
        accountLast4: "0043",
        ifsc: "TEST0000043",
        accountRef: "inactive_bank",
        modes: ["neft"],
        active: false,
      },
    ]);
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `__Host-sid=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `__Host-sid=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis, core });
    service = createCreditService({ database, redis, config, core });
    debits = createTransactionService({
      database,
      redis,
      config,
      core,
      audit: vi.fn(),
      events: { changed: vi.fn(), scheduleCheck: vi.fn() },
    });
  });
  afterAll(async () => {
    await hub?.close();
    await app?.close();
    await simulator?.close();
    redis?.disconnect();
    await database?.close();
    await admin?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("reads active deposit settings through the BFF role and serves searchable cash branches", async () => {
    const response = await get("/deposit-banks");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      banks: [
        {
          id: accountId,
          bankName: "Fixture Bank",
          accountLast4: "0042",
          ifsc: "TEST0000042",
          modes: ["neft", "cash", "cheque"],
          depositDetails: {
            accountNumber: "100000000042",
            accountHolder: "Fixture Wallet Company",
            accountBranch: "Receiving branch",
            challanTemplate: "pnb",
            instructions: "Keep the deposit receipt.",
          },
          hasCashBranches: true,
        },
      ],
    });
    const path = `/deposit-banks/${accountId}/branches`;
    const first = (await get(path)).json();
    expect(first.items).toHaveLength(25);
    expect(first.nextOffset).toBe(25);
    const second = (await get(`${path}?offset=25`)).json();
    expect(second.items).toEqual([expect.objectContaining({ name: "Branch 26" })]);
    expect(second.nextOffset).toBeNull();
    expect((await get(`${path}?search=pUnE`)).json()).toEqual(second);
    expect((await get(`${path}?search=411001`)).json()).toEqual(second);
    expect((await get(`/deposit-banks/${inactiveAccountId}/branches`)).statusCode).toBe(404);
  });

  it("requires a valid session and CSRF, excludes inactive accounts, and blocks locked and disabled agents", async () => {
    expect((await get("/accounts", "")).statusCode).toBe(401);
    expect((await get("/accounts")).json()).toEqual({
      accounts: [
        {
          id: accountId,
          bankName: "Fixture Bank",
          accountLast4: "0042",
          ifsc: "TEST0000042",
          modes: ["neft", "cash"],
        },
      ],
      limits: { minAmount: 10_000, maxAmount: 50_000_000, depositDateWindowDays: 30 },
    });
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/portal/credit/v1/requests",
          headers: { cookie },
          payload: {},
        })
      ).json(),
    ).toMatchObject({ status: 403, code: "CSRF_INVALID" });
    await owner.db
      .update(agentCredentials)
      .set({ lockedUntil: new Date(Date.now() + 60_000) })
      .where(eq(agentCredentials.agentId, otherId));
    try {
      expect((await get("/accounts", otherCookie)).json()).toMatchObject({
        status: 403,
        code: "ACCOUNT_LOCKED",
      });
    } finally {
      await owner.db
        .update(agentCredentials)
        .set({ lockedUntil: null })
        .where(eq(agentCredentials.agentId, otherId));
    }
    await owner.db.update(agents).set({ status: "suspended" }).where(eq(agents.id, otherId));
    try {
      expect((await get("/accounts", otherCookie)).statusCode).toBe(401);
    } finally {
      await owner.db.update(agents).set({ status: "active" }).where(eq(agents.id, otherId));
      otherCookie = `__Host-sid=${(await createSessionStore(redis, config).create(otherId, "active")).id}`;
    }
  });

  it("stores encrypted slips and rejects oversize, mismatched or cross-agent attachments", async () => {
    expect((await upload(Buffer.alloc(CREDIT_SLIP_MAX_BYTES + 1))).json()).toMatchObject({
      status: 413,
      code: "FILE_TOO_LARGE",
    });
    expect((await upload(pdf, "image/png")).json()).toMatchObject({
      status: 422,
      code: "UNSUPPORTED_FILE",
    });
    const uploaded = await upload(pdf);
    expect(uploaded.statusCode, uploaded.body).toBe(201);
    attachedSlipId = uploaded.json().slipId;
    const [slip] = await admin.db
      .select()
      .from(creditSlips)
      .where(eq(creditSlips.id, attachedSlipId));
    expect(slip).toMatchObject({
      agentId,
      contentType: "application/pdf",
      size: pdf.length,
      data: null,
      dataEnc: expect.stringMatching(/^[12]\./),
      sha256: createHash("sha256").update(pdf).digest("hex"),
    });
    expect(Buffer.from(unseal(createKeyring(config), slip!.dataEnc!), "base64")).toEqual(pdf);
    const otherSlip = await upload(pdf, "application/pdf", otherCookie);
    expect(otherSlip.statusCode).toBe(201);
    expect((await request({ slipId: otherSlip.json().slipId })).json()).toMatchObject({
      status: 422,
      code: "INVALID_SLIP",
    });
    expect(await create({ slipId: attachedSlipId })).toMatchObject({
      hasSlip: true,
      state: "pending",
    });
    expect((await request({ slipId: attachedSlipId })).json()).toMatchObject({
      status: 422,
      code: "INVALID_SLIP",
    });
  });

  it("validates request inputs before Core and allows cash without a reference", async () => {
    const spy = vi.spyOn(core, "createTransaction");
    try {
      for (const payload of [
        { mode: "imps" },
        { accountId: inactiveAccountId },
        { amount: 9999 },
        { amount: 50_000_001 },
        { depositDate: istDay(new Date(now.getTime() + 86_400_000)) },
        { depositDate: istDay(new Date(now.getTime() - 31 * 86_400_000)) },
        { utr: undefined },
        { branchName: "" },
      ]) {
        expect((await request(payload)).json()).toMatchObject({
          status: 422,
          code: "VALIDATION_ERROR",
        });
      }
      expect(spy).not.toHaveBeenCalled();
      expect(
        await create({ mode: "cash", utr: undefined, branchName: "Deposit branch" }),
      ).toMatchObject({ state: "pending", utrLast4: null, branch: "Deposit branch" });
    } finally {
      spy.mockRestore();
    }
  });

  it("creates a pending credit once during cooldown, audits only the masked reference and rejects duplicates locally", async () => {
    const spy = vi.spyOn(core, "createTransaction");
    try {
      const key = randomUUID();
      const utr = "abcd1299";
      const created = await request({ utr }, key);
      expect(created.statusCode, created.body).toBe(201);
      const view = created.json<CreditView>();
      expect(view).toMatchObject({ state: "pending", utrLast4: "1299", decidedAt: null });
      expect(await core.findTransaction(view.id, context)).toMatchObject({
        state: "pending",
        service: "credit",
      });
      expect((await request({ utr: utr.toUpperCase() }, key)).statusCode).toBe(200);
      expect((await request({ utr, amount: 13_000 }, key)).json()).toMatchObject({
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
      });
      expect((await request({ utr: utr.toUpperCase() })).json()).toMatchObject({
        status: 409,
        code: "DUPLICATE_UTR",
      });
      expect(spy).toHaveBeenCalledOnce();
      expect(
        await owner.db.select().from(transactions).where(eq(transactions.id, view.id)),
      ).toHaveLength(0);
      const [audit] = await owner.db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "credit.create"), eq(auditLog.target, view.id)));
      expect(audit?.meta).toEqual({ accountId, mode: "neft", amount: 12_000, utrLast4: "1299" });
      expect((await get(`/requests/${view.id}`, otherCookie)).statusCode).toBe(404);
      expect((await cancel(view.id, otherCookie)).statusCode).toBe(404);
    } finally {
      spy.mockRestore();
    }
  });

  it("reconciles a pending request from the feed after an unavailable Core response", async () => {
    loseCreateResponse = coreLookupUnavailable = true;
    let view: CreditView;
    try {
      view = await create();
      const [row] = await owner.db
        .select()
        .from(creditRequests)
        .where(eq(creditRequests.id, view.id));
      expect(row).toMatchObject({ state: "pending", coreId: null });
    } finally {
      loseCreateResponse = coreLookupUnavailable = false;
    }
    expect((await cancel(view.id)).json()).toMatchObject({ state: "pending" });
    await service.processDecisions(context.requestId);
    expect(await outbox(view.id)).toMatchObject({ status: "queued", attempts: 0 });
    const txn = await core.findTransaction(view.id, context);
    expect(txn?.state).toBe("pending");
    await core.decideTransaction(txn!.id, { decision: "cancel", decidedBy: agentId }, context);
    await feed();
    expect((await get(`/requests/${view.id}`)).json()).toMatchObject({
      state: "failed",
      reason: { code: "CANCELLED" },
    });
    await service.processDecisions(context.requestId);
    expect(await outbox(view.id)).toMatchObject({ status: "applied", attempts: 1 });
  });

  it("applies an admin approval exactly once and publishes the credit SSE frame", async () => {
    const balance = (await core.getWallet(agentId, context)).balance;
    const view = await create();
    hub = createSseHub(config);
    const stream = new (class extends EventEmitter {
      headersSent = true;
      destroyed = false;
      write = vi.fn();
      end() {
        this.destroyed = true;
        this.emit("close");
      }
    })();
    try {
      await hub.open(agentId, "credit-test", stream as unknown as ServerResponse, async () => null);
      await queued(view.id, "approve");
      await Promise.all([
        service.processDecisions("worker-1"),
        service.processDecisions("worker-2"),
      ]);
      await feed();
      const updated = (await get(`/requests/${view.id}`)).json<CreditView>();
      expect(updated).toMatchObject({
        state: "success",
        reason: null,
        decidedAt: expect.any(String),
      });
      expect(await outbox(view.id)).toMatchObject({ status: "applied", attempts: 1 });
      expect((await core.getWallet(agentId, context)).balance).toBe(balance + view.amount);
      await vi.waitFor(() =>
        expect(stream.write.mock.calls).toEqual([
          [
            // The SSE frame is the raw view; only HTTP replies add the localized message.
            `id: ${view.id}:${updated.updatedAt}\nevent: credit\ndata: ${JSON.stringify({ ...updated, message: undefined })}\n\n`,
          ],
        ]),
      );
      expect((await cancel(view.id)).json()).toMatchObject({
        status: 409,
        code: "NOT_CANCELLABLE",
      });
    } finally {
      await hub.close();
      hub = undefined;
    }
  });

  it("backs off and retries a rejection, and applies an agent cancellation inline", async () => {
    const rejected = await create();
    await queued(rejected.id, "reject", "AMOUNT_MISMATCH");
    decisionUnavailable = true;
    try {
      await service.processDecisions(context.requestId);
      await service.processDecisions(context.requestId);
      expect(await outbox(rejected.id)).toMatchObject({
        status: "queued",
        attempts: 1,
        lastError: "CORE_UNAVAILABLE",
      });
    } finally {
      decisionUnavailable = false;
    }
    await owner.db
      .update(creditDecisions)
      .set({ processedAt: new Date(0) })
      .where(eq(creditDecisions.requestId, rejected.id));
    await service.processDecisions(context.requestId);
    expect(await outbox(rejected.id)).toMatchObject({
      status: "applied",
      attempts: 2,
      lastError: null,
    });
    expect((await get(`/requests/${rejected.id}`)).json()).toMatchObject({
      state: "failed",
      reason: { code: "AMOUNT_MISMATCH" },
    });
    const pending = await create();
    expect((await cancel(pending.id)).json()).toMatchObject({
      state: "failed",
      reason: { code: "CANCELLED" },
    });
    expect(await outbox(pending.id)).toMatchObject({
      actor: "agent",
      decidedBy: agentId,
      status: "applied",
    });
  });

  it("fetches the Core result and marks an incompatible decision conflict", async () => {
    const pending = await create();
    const txn = (await core.findTransaction(pending.id, context))!;
    await core.decideTransaction(txn.id, { decision: "cancel", decidedBy: agentId }, context);
    await queued(pending.id, "approve");
    await service.processDecisions(context.requestId);
    expect(await outbox(pending.id)).toMatchObject({
      status: "conflict",
      lastError: "ALREADY_DECIDED",
    });
    expect((await get(`/requests/${pending.id}`)).json()).toMatchObject({
      state: "failed",
      reason: { code: "CANCELLED" },
    });
  });

  it("lists only owned requests by IST creation date with stable cursor paging", async () => {
    const from = "2025-09-10";
    const start = new Date(from + "T00:00:00+05:30");
    const seed = (ownerId: string, createdAt: Date) => ({
      agentId: ownerId,
      accountId,
      mode: "cash" as const,
      amount: 10_000,
      depositDate: from,
      createdAt,
    });
    const rows = await owner.db
      .insert(creditRequests)
      .values(Array.from({ length: 26 }, () => seed(agentId, start)))
      .returning();
    await owner.db
      .insert(creditRequests)
      .values([
        seed(otherId, start),
        seed(agentId, new Date(start.getTime() - 1)),
        seed(agentId, new Date(start.getTime() + 86_400_000)),
      ]);
    const path = `/requests?from=${from}&to=${from}&state=pending`;
    const first = (await get(path)).json();
    expect(first.items).toHaveLength(25);
    const second = (await get(path + "&cursor=" + first.nextCursor)).json();
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((item: CreditView) => item.id)).toEqual(
      rows
        .map((row) => row.id)
        .sort()
        .reverse(),
    );
    expect((await get(path + "&cursor=invalid")).statusCode).toBe(422);
    expect((await get(`/requests?from=${from}&to=2025-10-10`)).statusCode).toBe(200);
    expect((await get(`/requests?from=${from}&to=2025-10-11`)).statusCode).toBe(422);
  });

  it("expires old unattached slips and retains the rows and attached slips", async () => {
    const old = await fixtureSlip();
    const fresh = await fixtureSlip();
    for (const id of [old, attachedSlipId])
      await owner.db
        .update(creditSlips)
        .set({ createdAt: new Date(0) })
        .where(eq(creditSlips.id, id));
    await service.purgeSlips();
    const rows = await owner.db
      .select({ id: creditSlips.id, expiredAt: creditSlips.expiredAt })
      .from(creditSlips);
    expect(rows).toContainEqual({ id: old, expiredAt: expect.any(Date) });
    expect(rows).toContainEqual({ id: fresh, expiredAt: null });
    expect(rows).toContainEqual({ id: attachedSlipId, expiredAt: null });
    expect((await request({ slipId: old })).json()).toMatchObject({ code: "INVALID_SLIP" });
  });

  it("edits and audits a pending request once, preserves replaced slips, and locks the amount", async () => {
    const before = await create();
    const key = randomUUID();
    const patch = {
      utr: "EDITUTR81",
      branchName: "New Branch",
      branchCode: "R081",
      slipId: await fixtureSlip(),
      tpin,
    };
    const response = await edit(before.id, patch, key);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      id: before.id,
      amount: before.amount,
      state: "pending",
      ...{
        branchName: patch.branchName,
        branchCode: patch.branchCode,
        utr: patch.utr,
        slipId: patch.slipId,
      },
    });
    expect((await edit(before.id, patch, key)).statusCode).toBe(200);
    expect((await edit(before.id, { ...patch, utr: "EDITUTR82" }, key)).json().code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );
    expect((await edit(before.id, { ...patch, amount: before.amount + 1 })).statusCode).toBe(422);
    const [change] = await owner.db
      .select()
      .from(creditEdits)
      .where(eq(creditEdits.requestId, before.id));
    expect(change).toMatchObject({
      status: "applied",
      previousSlipId: before.slipId,
      slipId: patch.slipId,
    });
    expect(change?.previous.utr).toBe(before.utr);
    expect(
      await owner.db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "credit.edit"), eq(auditLog.target, before.id))),
    ).toHaveLength(1);
    expect((await request({ slipId: before.slipId })).json().code).toBe("INVALID_SLIP");
    expect((await cancel(before.id)).json().state).toBe("failed");
    expect(await outbox(before.id)).toMatchObject({ note: "Cancel this request" });
    expect((await edit(before.id, { remarks: "Changed again", tpin })).json().code).toBe(
      "CREDIT_EDIT_NOT_PENDING",
    );
    expect((await edit(before.id, patch, key)).statusCode).toBe(200);
  });

  it("reuses credit approval to post to the PG wallet with a PG-only status and report", async () => {
    await owner.db.insert(entitlements).values({ agentId, serviceCode: "pg", enabled: true });
    const headers = { ...origin, cookie };
    const pgPath = "/portal/pg/v1/credit";
    const files = (contentType: string, payload: Buffer) =>
      app.inject({
        method: "POST",
        url: pgPath + "/slips",
        headers: { ...headers, "content-type": contentType },
        payload,
      });
    expect((await files("application/pdf", pdf)).statusCode).toBe(415);
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMwqToKAAJZAXQwi3E6AAAAAElFTkSuQmCC",
      "base64",
    );
    const slip = await files("image/png", png);
    expect(slip.statusCode, slip.body).toBe(201);
    const submit = (slipId: string, key = randomUUID(), suppliedTpin?: string) =>
      app.inject({
        method: "POST",
        url: pgPath + "/requests",
        headers: { ...headers, "idempotency-key": key },
        payload: {
          accountId,
          slipId,
          tpin: suppliedTpin,
          mode: "neft",
          amount: 12_000,
          depositDate: today,
          utr: "PGREF12345678",
          branchName: "Main Branch",
          branchCode: "A122",
          remarks: "PG funding",
        },
      });
    const key = randomUUID();
    expect((await submit(slip.json().slipId, key)).json().fieldErrors.tpin).toBeTypeOf("string");
    expect((await submit(await fixtureSlip(), randomUUID(), tpin)).json().code).toBe(
      "PG_CREDIT_UNSUPPORTED_FILE",
    );
    const request = await submit(slip.json().slipId, key, tpin);
    expect(request.statusCode, request.body).toBe(201);
    const { id } = request.json<CreditView>();
    expect((await submit(slip.json().slipId, key, tpin)).statusCode).toBe(200);
    expect((await get("/requests/" + id)).statusCode).toBe(404);
    await queued(id, "approve");
    await service.processDecisions(context.requestId);
    await feed();
    const view = await app.inject({ url: pgPath + "/requests/" + id, headers });
    expect(view.json()).toMatchObject({ id, state: "success" });
    expect((await app.inject({ url: "/portal/pg/v1/wallet", headers })).json().balance).toBe(
      12_000,
    );
    const report = await app.inject({
      url: `/portal/pg/v1/reports/credit-request?from=${today}&to=${today}`,
      headers,
    });
    expect(report.statusCode, report.body).toBe(200);
    expect(report.json().rows[1][0]).toBe(id);
  });
});
