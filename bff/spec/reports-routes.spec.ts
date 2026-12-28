import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeReportCursor, encodeReportCursor } from "../src/modules/reports/pagination.js";
import { registerReportRoutes } from "../src/modules/reports/routes.js";
import type { ReportCoreClient } from "../src/modules/reports/repository.js";
import { reportServices } from "../src/modules/reports/types.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { createKeyring } from "../src/platform/keyring.js";
import { seal } from "../src/platform/sealed.js";
import { sessionCookie } from "../src/platform/session.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

const agentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const keyring = createKeyring(testConfig());

describe("report routes", () => {
  let app: FastifyInstance;
  const current = vi.fn();
  const select = vi.fn();
  const core: ReportCoreClient = {
    listUpiCollections: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    listPgPayments: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    listLicPayments: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    listCmsPayments: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    listNetworkTransfers: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
  };
  const url = "/portal/reports/v1/reports";
  const query = { service: "credit", from: "2026-01-01", to: "2026-01-31" };
  const headers = { cookie: `${sessionCookie}=report-session` };
  const allEntitlements = reportServices
    .filter((serviceCode) => serviceCode !== "credit")
    .map((serviceCode) => ({ serviceCode, enabled: true }));

  beforeEach(async () => {
    current.mockReset().mockResolvedValue({
      session: { agentId },
      profile: { entitlements: allEntitlements },
    });
    select.mockReset();
    vi.mocked(core.listUpiCollections)
      .mockReset()
      .mockResolvedValue({ items: [], nextCursor: null });
    vi.mocked(core.listPgPayments).mockReset().mockResolvedValue({ items: [], nextCursor: null });
    vi.mocked(core.listLicPayments).mockReset().mockResolvedValue({ items: [], nextCursor: null });
    vi.mocked(core.listCmsPayments).mockReset().mockResolvedValue({ items: [], nextCursor: null });
    vi.mocked(core.listNetworkTransfers)
      .mockReset()
      .mockResolvedValue({ items: [], nextCursor: null });
    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      void reply.code(problem.status).type("application/problem+json").send(problem);
    });
    await app.register(cookie);
    registerResponseSecurityHeaders(app);
    const db = {
      select,
      transaction: (run: (tx: { select: typeof select }) => unknown) => run({ select }),
    } as unknown as Parameters<typeof registerReportRoutes>[1]["db"];
    await app.register(
      async (api) => registerReportRoutes(api, { db, core, keyring, factors: { current } }),
      {
        prefix: "/portal/reports/v1",
      },
    );
  });

  afterEach(async () => app.close());

  it.each(["2026-02-01", "2025-12-31"])("rejects an invalid IST range ending %s", async (to) => {
    const response = await app.inject({ url, headers, query: { ...query, to } });
    expect(response.statusCode).toBe(422);
    expect(response.json().code).toBe("VALIDATION_ERROR");
    expect(select).not.toHaveBeenCalled();
  });

  it("rejects a bad cursor even when the filter cannot match", async () => {
    const response = await app.inject({ url, headers, query: { ...query, cursor: "bad-cursor" } });
    expect(response.statusCode).toBe(422);
    expect(response.json().code).toBe("VALIDATION_ERROR");
    expect(select).not.toHaveBeenCalled();
  });

  it.each([
    ["limit", "11"],
    ["limit", "abc"],
    ["service", ""],
    ["from", "2026-02-30"],
    ["sort", "partnerRef"],
    ["direction", "up"],
    ["search", " "],
    ["search", "x".repeat(121)],
    ["kind", "prepaid"],
    ["transferDirection", "sent"],
  ])("rejects an invalid %s of %j", async (field, value) => {
    const response = await app.inject({ url, headers, query: { ...query, [field]: value } });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(select).not.toHaveBeenCalled();
  });

  it("allows reading report and export routes even when the service entitlement is disabled", async () => {
    current.mockResolvedValue({
      session: { agentId },
      profile: { entitlements: [{ serviceCode: "upi", enabled: false }] },
    });
    vi.mocked(core.listUpiCollections).mockResolvedValue({ items: [], nextCursor: null });
    for (const path of [url, url + "/export"]) {
      const response = await app.inject({
        url: path,
        headers,
        query: { service: "upi", from: query.from, to: query.to },
      });
      expect(response.statusCode).toBe(200);
    }
    expect(core.listUpiCollections).toHaveBeenCalledTimes(2);
  });

  it("requires an active session", async () => {
    current.mockRejectedValueOnce(
      new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "TEST_SESSION_EXPIRED",
      }),
    );
    const response = await app.inject({ url, query });
    expect(response.statusCode).toBe(401);
    expect(current).toHaveBeenCalledWith(undefined, true);
    expect(select).not.toHaveBeenCalled();
  });

  it("accepts 31 inclusive days and returns an empty credit page", async () => {
    const emptyRows = Object.assign(Promise.resolve([{ count: 0 }]), {
      orderBy: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue([]) }),
    });
    select.mockReturnValue({
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnValue(emptyRows),
    });
    const response = await app.inject({ url, headers, query });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      service: "credit",
      items: [],
      nextCursor: null,
      counts: { success: 0 },
      filters: [
        {
          key: "mode",
          label: "Mode",
          options: [
            { value: "neft", label: "NEFT" },
            { value: "rtgs", label: "RTGS" },
            { value: "imps", label: "IMPS" },
            { value: "cash", label: "Cash deposit" },
          ],
        },
      ],
    });
    expect(current).toHaveBeenCalledWith("report-session", true);
  });

  it("returns a bounded CSV with no pagination arguments", async () => {
    const from = vi.fn().mockReturnThis();
    const where = vi.fn().mockReturnThis();
    const orderBy = vi.fn().mockReturnThis();
    const innerJoin = vi.fn().mockReturnThis();
    const limit = vi.fn().mockResolvedValue([]);
    select.mockReturnValue({ from, where, orderBy, innerJoin, limit });
    const response = await app.inject({
      url: url + "/export",
      headers,
      query: { ...query, search: "ref" },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toContain("credit-report.csv");
    expect(response.body).toBe(
      '\uFEFF"Date & time (IST)","Company account","Amount","Mode","Deposit date","Request ID","UTR"',
    );
    expect(limit).toHaveBeenCalledWith(5001);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("exports IST timestamps, full identifiers, and escaped spreadsheet formulas", async () => {
    const utr = "00001234567890123456";
    const limit = vi.fn().mockResolvedValue([
      {
        id: agentId,
        state: "success",
        amount: 12345,
        createdAt: new Date("2026-01-15T18:35:00.123Z"),
        mode: "neft",
        utr,
        depositDate: "2026-01-15",
        bankName: '=HYPERLINK("x")',
        accountLast4: "0001",
      },
    ]);
    select.mockReturnValue({
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit,
    });
    const response = await app.inject({
      url: url + "/export",
      headers,
      query,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.body.split("\r\n").slice(1)).toEqual([
      `"2026-01-16 00:05:00,123","'=HYPERLINK(""x"") ••0001","123.45","neft","2026-01-15","${agentId}","${utr}"`,
    ]);
  });

  it("rejects over-cap CSV without projecting any rows", async () => {
    const limit = vi.fn().mockResolvedValue(new Array(5001).fill(null));
    select.mockReturnValue({
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      limit,
    });
    const response = await app.inject({
      url: url + "/export",
      headers,
      query,
    });
    expect(response.statusCode, response.body).toBe(422);
    expect(response.json().code).toBe("VALIDATION_ERROR");
    expect(limit).toHaveBeenCalledWith(5001);
  });

  it.each([
    {
      label: "full recharge number",
      service: "recharge",
      receipt: { kind: "prepaid", numberLast4: "1234", numberEnc: seal(keyring, "9999901234") },
      expected: { number: "9999901234" },
    },
    {
      label: "legacy recharge suffix",
      service: "recharge",
      receipt: { kind: "prepaid", numberLast4: "5678", numberEnc: null },
      expected: { number: "••••5678" },
    },
    {
      label: "first full BBPS parameter",
      service: "bbps",
      receipt: {
        paramsMasked: { account: "••••6789" },
        paramsEnc: seal(keyring, JSON.stringify({ account: "00123456789", zone: "ZONE0123" })),
      },
      expected: { account: "00123456789" },
    },
    {
      label: "first legacy BBPS parameter",
      service: "bbps",
      receipt: { paramsMasked: { account: "••••6789", zone: "••••0123" }, paramsEnc: null },
      expected: { account: "••••6789" },
    },
    {
      label: "full money transfer numbers",
      service: "bc",
      receipt: {
        kind: "transfer",
        fee: 100,
        senderMobileEnc: seal(keyring, "9999001122"),
        accountNumberEnc: seal(keyring, "001234567890"),
      },
      expected: { senderMobile: "9999001122", accountNumber: "001234567890" },
    },
    {
      label: "full AePS mobile",
      service: "aeps",
      receipt: { kind: "withdrawal", customerMobileEnc: seal(keyring, "9999004321") },
      expected: { customerMobile: "9999004321" },
    },
    {
      label: "full credit UTR and company account suffix",
      service: "credit",
      credit: { bankName: "Example Bank", accountLast4: "0001", utr: "EXAM261119006789" },
      expected: { companyAccount: "Example Bank ••0001", utr: "EXAM261119006789" },
    },
  ])("returns the $label", async ({ service, receipt, credit, expected }) => {
    const createdAt = new Date("2026-01-15T00:00:00Z");
    const rows = [
      {
        id: agentId,
        state: "success",
        amount: 500,
        createdAt,
        completedAt: createdAt,
        reasonCode: null,
        partnerRef: "EXAMPLE-REF",
        receipt,
        ...credit,
      },
    ];
    const whereResult = Object.assign(Promise.resolve([{ count: 1 }]), {
      orderBy: vi.fn().mockReturnValue({
        limit: service === "credit" ? vi.fn().mockResolvedValue(rows) : vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockResolvedValue(rows),
      }),
    });
    select.mockReturnValue({
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnValue(whereResult),
      innerJoin: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: service === "credit" ? vi.fn().mockResolvedValue(rows) : vi.fn().mockReturnThis(),
      leftJoin: vi.fn().mockResolvedValue(rows),
    });

    const response = await app.inject({
      url,
      headers,
      query: { service, from: query.from, to: query.to },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      service,
      items: [expected],
      nextCursor: null,
      counts: { success: 1 },
    });
  });

  it("paginates, filters, sorts and exports Core-backed service reports", async () => {
    const ts1 = "2026-01-15T10:00:00.000Z";
    const ts2 = "2026-01-15T11:00:00.000Z";
    vi.mocked(core.listPgPayments).mockResolvedValue({
      items: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          method: "card",
          amount: 50000,
          fee: 250,
          settlementAmount: 49750,
          card: { type: "debit", network: "Visa" },
          status: "success",
          reason: null,
          accountId: null,
          accountLast4: "1234",
          providerRef: "PG-1",
          createdAt: ts1,
          expiresAt: ts1,
          completedAt: ts1,
        },
        {
          id: "00000000-0000-4000-8000-000000000002",
          method: "card",
          amount: 10000,
          fee: 200,
          settlementAmount: 9800,
          card: { type: "credit", network: "Mastercard" },
          status: "success",
          reason: null,
          accountId: null,
          accountLast4: null,
          providerRef: "PG-2",
          createdAt: ts2,
          expiresAt: ts2,
          completedAt: ts2,
        },
        {
          id: "00000000-0000-4000-8000-000000000003",
          method: "card",
          amount: 10000,
          fee: 200,
          settlementAmount: 9800,
          card: { type: "credit", network: "Mastercard" },
          status: "expired",
          reason: "SESSION_EXPIRED",
          accountId: null,
          accountLast4: null,
          providerRef: null,
          createdAt: ts2,
          expiresAt: ts2,
          completedAt: ts2,
        },
      ],
      nextCursor: null,
    });
    const response = await app.inject({
      url,
      headers,
      query: {
        service: "pg",
        from: query.from,
        to: query.to,
        cardType: "credit",
        cardNetwork: "Mastercard",
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      service: "pg",
      counts: { success: 1 },
      items: [
        {
          id: "00000000-0000-4000-8000-000000000002",
          state: "success",
          cardType: "credit",
          cardNetwork: "Mastercard",
          settlementAmount: 9800,
        },
      ],
      filters: [
        { key: "cardType", label: "Card type" },
        {
          key: "cardNetwork",
          label: "Card network",
          options: [
            { value: "Mastercard", label: "Mastercard" },
            { value: "Visa", label: "Visa" },
          ],
        },
      ],
    });
  });
});

describe("report cursors", () => {
  it("validates non-default sort keys and rejects cursors from another ordering", () => {
    const cursor = encodeReportCursor("12000", agentId, "amount", "asc");
    expect(decodeReportCursor(cursor, "amount", "asc")).toEqual(["12000", agentId]);
    expect(() => decodeReportCursor(cursor, "amount", "desc")).toThrow("Invalid cursor");
    expect(() => decodeReportCursor(cursor, "date", "asc")).toThrow("Invalid cursor");
    const overflow = encodeReportCursor("9223372036854775808", agentId, "amount", "asc");
    expect(() => decodeReportCursor(overflow, "amount", "asc")).toThrow("Invalid cursor");
  });

  it("round trips a cursor with database timestamp precision and rejects malformed tuples", () => {
    const at = "2026-01-01T02:03:04.123456Z";
    const cursor = encodeReportCursor(at, agentId);
    expect(decodeReportCursor(cursor)).toEqual([at, agentId]);
    expect(() => decodeReportCursor(`${cursor}!`)).toThrow("Invalid cursor");
    expect(() => decodeReportCursor(encodeReportCursor(at, "invalid"))).toThrow("Invalid cursor");
    expect(() => decodeReportCursor(encodeReportCursor("invalid", agentId))).toThrow(
      "Invalid cursor",
    );
  });
});
