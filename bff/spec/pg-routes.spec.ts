import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { CoreOutcomeUnknownError, CoreProblemError } from "../src/core/contract/client.js";
import { isAllowedRedirect, registerPgRoutes } from "../src/modules/pg/routes.js";
import {
  pgTransferOperations,
  type PgTransferOperation,
} from "../src/core/contract/pg-transfers.js";
import { defaultPgTransferConfig } from "../src/core/simulator/pg-transfer-money.js";
import { auditLog, idempotencyKeys } from "../src/platform/db-schema.js";
import { ApplicationError, mapRequestError } from "../src/platform/errors.js";
import { testConfig } from "./helpers.js";

const agentId = randomUUID();
const id = randomUUID();
const amount = 150_000;
const bin = "400000";
const tpin = "246810";
const key = randomUUID();
const payload = {
  mode: "settle_later",
  category: "TRAVEL",
  customerMobile: "9000000123",
  method: "card",
  amount,
  bin,
  last4: "1010",
  expectedFee: 750,
  accountId: null,
  tpin,
};
const now = "2026-11-21T09:00:00.000Z";
const hosted = {
  id,
  status: "pending",
  method: "card",
  amount,
  fee: 750,
  settlementAmount: 149250,
  card: { type: "debit", network: "Visa" },
  accountId: null,
  accountLast4: null,
  reason: null,
  providerRef: null,
  createdAt: now,
  expiresAt: "2026-11-21T09:03:00.000Z",
  completedAt: null,
  redirectUrl: "https://gateway.example.test/checkout",
};

const date = "2026-11-21";
const bank = { ifsc: "FICT0000001", bankName: "Fictional Bank" };
const bankInput = { accountNumber: "012345A123", accountType: "savings", ifsc: bank.ifsc };
const verification = {
  ...bankInput,
  ...bank,
  verificationId: id,
  holderName: "RAVI FICTIONAL",
  expiresAt: now,
};
const account = {
  ...bankInput,
  ...bank,
  holderName: verification.holderName,
  id,
  last4: "A123",
  status: "active",
  otpExpiresAt: null,
};
const customer = {
  id,
  mobile: payload.customerMobile,
  status: "kyc_required",
  name: null,
  email: null,
  digiLockerVerified: false,
};
const settlementQuote = {
  accountId: id,
  amount: 10000,
  serviceFee: 100,
  gst: 18,
  totalCharges: 118,
  debitAmount: 10118,
  availableBalance: 12000,
};
const settlement = {
  ...settlementQuote,
  ...bankInput,
  bankName: bank.bankName,
  holderName: account.holderName,
  id,
  status: "success",
  createdAt: now,
};

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(enabled = true, redirectOrigins: string[] = []) {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapRequestError(error, request);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  const saved: Array<Record<string, unknown>> = [];
  const audit: unknown[] = [];
  const tx = {
    insert: (table: unknown) => ({
      values: async (value: Record<string, unknown>) => {
        if (table === idempotencyKeys) saved.push(value);
        if (table === auditLog) audit.push(value);
      },
    }),
  };
  const database = {
    db: {
      insert: tx.insert,
      select: () => ({ from: () => ({ where: () => ({ limit: async () => saved }) }) }),
      delete: () => ({ where: async () => undefined }),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
      transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx),
    },
  };
  const core = {
    pgTransfer: vi.fn(),
    listPgBillers: vi.fn().mockResolvedValue({ items: [] }),
    fetchPgBill: vi.fn(),
    lookupPgBin: vi.fn().mockResolvedValue(hosted.card),
    createPgSession: vi.fn().mockResolvedValue({ session: hosted, replayed: false }),
    lookupPgIfsc: vi.fn().mockResolvedValue(bank),
    verifyPgBankAccount: vi.fn().mockResolvedValue(verification),
    addPgAccount: vi.fn().mockResolvedValue(account),
    getPgPayment: vi.fn().mockResolvedValue(hosted),
    listPgAccounts: vi.fn().mockResolvedValue({ items: [account] }),
    verifyPgAccount: vi.fn().mockResolvedValue(account),
    quotePg: vi.fn().mockResolvedValue(hosted),
    lookupPgCustomer: vi.fn().mockResolvedValue(customer),
    sendPgCustomerOtp: vi
      .fn()
      .mockResolvedValue({ otpRef: id, expiresAt: hosted.expiresAt, resendAvailableAt: now }),
    verifyPgCustomerOtp: vi.fn().mockResolvedValue({ otpRef: id, customer }),
    startPgCustomerKyc: vi
      .fn()
      .mockResolvedValue({ redirectUrl: hosted.redirectUrl, expiresAt: hosted.expiresAt }),
    getPgCustomerKyc: vi.fn().mockResolvedValue(customer),
    updatePgCustomerProfile: vi
      .fn()
      .mockResolvedValue({ ...customer, email: "customer@example.test" }),
    listPgCustomerAccounts: vi.fn().mockResolvedValue({ items: [account] }),
    verifyPgCustomerBankAccount: vi.fn().mockResolvedValue(verification),
    addPgCustomerAccount: vi.fn().mockResolvedValue(account),
    getPgWallet: vi.fn().mockResolvedValue({ balance: 10000, currency: "INR" }),
    quotePgSettlement: vi.fn().mockResolvedValue(settlementQuote),
    createPgSettlement: vi.fn().mockResolvedValue({ settlement, replayed: false }),
    getPgStats: vi.fn().mockResolvedValue({ period: "daily", from: date, to: date, totals: [] }),
    listPgReports: vi
      .fn()
      .mockResolvedValue({ items: [{ id: "test-report", label: "New report", filters: [] }] }),
    getPgReport: vi.fn().mockResolvedValue({
      rows: [
        ["First", "Second"],
        ["one", "two"],
      ],
      nextCursor: null,
    }),
    exportPgReport: vi.fn().mockResolvedValue({ csv: '"First","Second"\r\n"one","two"' }),
  };
  const credit = {
    accounts: vi.fn().mockResolvedValue({
      accounts: [
        { id, bankName: bank.bankName, accountLast4: "0001", ifsc: bank.ifsc, modes: ["imps"] },
      ],
      limits: { minAmount: 100, maxAmount: 100000, depositDateWindowDays: 365 },
    }),
    uploadSlip: vi.fn().mockResolvedValue({ slipId: id }),
    create: vi.fn(),
    get: vi.fn(),
  };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: { required: [], entitlements: [{ serviceCode: "pg", enabled }] },
    }),
    verifyTpin: vi.fn(async (_session: unknown, supplied: string | undefined) => {
      if (!supplied)
        throw new ApplicationError(422, "TPIN_REQUIRED", "TPIN required", {
          reason: "TEST_TPIN_REQUIRED",
        });
      if (supplied !== tpin)
        throw new ApplicationError(422, "TPIN_INVALID", "Bad TPIN", {
          reason: "TEST_TPIN_INVALID",
        });
    }),
  };
  const redis = {
    eval: vi.fn().mockResolvedValue(1),
    ttl: vi.fn().mockResolvedValue(30),
    set: vi.fn().mockResolvedValue("OK"),
  };
  const baseConfig = testConfig();
  await app.register(
    async (api) =>
      registerPgRoutes(api, {
        core,
        credit,
        factors,
        redis,
        database,
        config: {
          ...baseConfig,
          HOSTED_PROVIDERS: {
            ...baseConfig.HOSTED_PROVIDERS,
            pg: { ...baseConfig.HOSTED_PROVIDERS.pg, allowedOrigins: redirectOrigins },
          },
        },
      } as unknown as Parameters<typeof registerPgRoutes>[1]),
    { prefix: "/portal/pg/v1" },
  );
  return { core, credit, factors, audit, saved, redis };
}

const create = (body: unknown = payload) =>
  app.inject({
    method: "POST",
    url: "/portal/pg/v1/sessions",
    headers: { "idempotency-key": key },
    payload: body as object,
  });

it("gates the whole module by the PG entitlement", async () => {
  const { core, factors } = await setup(false);
  expect((await create()).statusCode).toBe(403);
  expect((await app.inject("/portal/pg/v1/config")).statusCode).toBe(403);
  expect(factors.verifyTpin).not.toHaveBeenCalled();
  expect(core.createPgSession).not.toHaveBeenCalled();
});

it("keeps the BIN in the body, rejects a full PAN and rate-limits reads", async () => {
  const { core, redis } = await setup();
  const lookup = (bin: string) =>
    app.inject({
      method: "POST",
      url: "/portal/pg/v1/bin",
      payload: { bin },
    });
  expect((await lookup("4111111111111111")).statusCode).toBe(422);
  expect((await lookup(bin)).json()).toEqual(hosted.card);
  expect(core.lookupPgBin).toHaveBeenCalledExactlyOnceWith(agentId, { bin }, expect.anything());
  redis.eval.mockResolvedValueOnce(241);
  const limited = await lookup(bin);
  expect([limited.statusCode, limited.headers["retry-after"]]).toEqual([429, "30"]);
});

it("checks a fresh TPIN on retry and keeps the Core reference after an unknown outcome", async () => {
  const { core, factors, saved, audit } = await setup();
  core.createPgSession.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect(await create()).toMatchObject({ statusCode: 500 });
  expect(saved).toHaveLength(1);
  expect((await create({ ...payload, tpin: undefined })).json().fieldErrors.tpin).toBeTypeOf(
    "string",
  );
  expect((await create({ ...payload, tpin: "111111" })).json().fieldErrors.tpin).toBeTypeOf(
    "string",
  );
  expect((await create()).statusCode).toBe(200);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  const first = core.createPgSession.mock.calls[0]![1];
  const second = core.createPgSession.mock.calls[1]![1];
  expect(first).toEqual(second);
  expect(first.returnUrl).toBe(new URL("/pg/return", testConfig().PORTAL_ORIGIN).href);
  expect(first).not.toHaveProperty("tpin");
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ meta: { amount, fee: 750, method: "card" } });
  expect(JSON.stringify(audit)).not.toContain(bin);
  expect((await create({ ...payload, amount: amount + 100 })).statusCode).toBe(409);
});

it("checks the hosted redirect origin against the allowlist", () => {
  const url = hosted.redirectUrl;
  expect(isAllowedRedirect(url, false, ["https://gateway.example.test"])).toBe(true);
  expect(isAllowedRedirect(url, false, ["https://other.example.test"])).toBe(false);
  expect(isAllowedRedirect(url, false, [])).toBe(true);
  expect(isAllowedRedirect(null, false, ["https://other.example.test"])).toBe(true);
  expect(isAllowedRedirect("http://gateway.example.test/x", true, [])).toBe(false);
});

it("answers OUTCOME_UNKNOWN when Core returns a redirect outside the allowlist", async () => {
  await setup(true, ["https://other.example.test"]);
  expect(await create()).toMatchObject({ statusCode: 500 });
  await app.close();
  await setup(true, ["https://gateway.example.test"]);
  expect((await create()).statusCode).toBe(201);
});

const root = "/portal/pg/v1";
const customerPath = `/customers/${id}`;
const dateQuery = `?from=${date}&to=${date}`;
const submit = (url: string, payload: object, method: "POST" | "PUT" = "POST", headers = {}) =>
  app.inject({ method, url: root + url, payload, headers });

it("passes through Inter FT pull context and accepts older actions without it", async () => {
  const { core } = await setup();
  const pull = { name: "pull", label: "Pull funds", reference: id };
  const report = {
    rows: [["Transfer"], ["Current"], ["Older"]],
    nextCursor: null,
    actions: [
      {
        rowIndex: 1,
        actions: [{ ...pull, context: { counterpartyId: randomUUID(), remainingPaise: 5432 } }],
      },
      { rowIndex: 2, actions: [pull] },
    ],
  };
  core.getPgReport.mockResolvedValueOnce(report);
  const result = await app.inject(root + "/reports/inter-ft" + dateQuery);
  expect(result.statusCode, result.body).toBe(200);
  expect(result.json()).toEqual(report);
  expect(core.getPgReport).toHaveBeenCalledWith(
    agentId,
    "inter-ft",
    expect.objectContaining({ from: date, to: date }),
    expect.anything(),
  );
});

it.each([
  ["POST", "/accounts/ifsc", { ifsc: bank.ifsc }, "lookupPgIfsc"],
  ["POST", "/accounts/penny-drop", bankInput, "verifyPgBankAccount"],
  ["GET", "/accounts", undefined, "listPgAccounts"],
  ["POST", `/accounts/${id}/verify`, { otp: "123456" }, "verifyPgAccount"],
  ["GET", `/payments/${id}`, undefined, "getPgPayment"],
  ["POST", "/quote", { method: "card", amount, category: "TRAVEL", bin, last4: "1010" }, "quotePg"],
  ["POST", "/customers/lookup", { mobile: customer.mobile }, "lookupPgCustomer"],
  ["POST", `${customerPath}/otp`, { purpose: "onboarding" }, "sendPgCustomerOtp"],
  ["POST", `${customerPath}/otp/verify`, { otpRef: id, otp: "123456" }, "verifyPgCustomerOtp"],
  ["POST", `${customerPath}/digilocker/start`, undefined, "startPgCustomerKyc"],
  ["GET", `${customerPath}/digilocker/status`, undefined, "getPgCustomerKyc"],
  ["PUT", `${customerPath}/profile`, { email: "customer@example.test" }, "updatePgCustomerProfile"],
  ["GET", `${customerPath}/accounts`, undefined, "listPgCustomerAccounts"],
  ["POST", `${customerPath}/accounts/penny-drop`, bankInput, "verifyPgCustomerBankAccount"],
  ["GET", "/wallet", undefined, "getPgWallet"],
  ["POST", "/settlement/charges", { accountId: id, amount: 10000 }, "quotePgSettlement"],
  ["GET", "/stats?period=daily", undefined, "getPgStats"],
  ["GET", "/reports", undefined, "listPgReports"],
  ["GET", "/reports/test-report" + dateQuery, undefined, "getPgReport"],
  ["GET", "/reports/test-report/export" + dateQuery, undefined, "exportPgReport"],
] as const)(
  "gates and forwards %s %s with the authenticated agent",
  async (method, path, payload, op) => {
    const { core } = await setup();
    const result = await app.inject({ method, url: root + path, ...(payload && { payload }) });
    expect(result.statusCode, result.body).toBe(200);
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(core[op].mock.calls[0]![0]).toBe(agentId);
    if (op === "exportPgReport") {
      expect(result.headers["content-type"]).toMatch(/^text\/csv/);
      expect(result.headers["content-disposition"]).toContain("test-report.csv");
      expect(result.body).toContain('"one","two"');
    }
  },
);

it.each([
  ["POST", "/accounts/ifsc", { ifsc: "BAD" }, "ifsc"],
  ["POST", "/accounts/penny-drop", { ...bankInput, accountNumber: "12" }, "accountNumber"],
  ["POST", "/customers/lookup", { mobile: "100" }, "mobile"],
  ["POST", `${customerPath}/otp`, { purpose: "payment", intent: { amount: -1 } }, "intent.amount"],
  ["POST", `${customerPath}/otp/verify`, { otpRef: id, otp: "22" }, "otp"],
  ["PUT", `${customerPath}/profile`, { email: "bad" }, "email"],
  [
    "POST",
    `${customerPath}/accounts/penny-drop`,
    { ...bankInput, accountType: "fixed" },
    "accountType",
  ],
  ["POST", "/settlement/charges", { accountId: id, amount: -1 }, "amount"],
  ["GET", "/stats?period=weekly", undefined, "period"],
  ["GET", "/reports/test-report/export?from=bad&to=bad", undefined, "from"],
] as const)("returns field errors for %s %s", async (method, path, payload, field) => {
  await setup();
  const result = await app.inject({ method, url: root + path, ...(payload && { payload }) });
  expect(result.statusCode, result.body).toBe(422);
  expect(result.json().fieldErrors[field]).toBeTypeOf("string");
});

it("localizes OTP failure, forwards rate limits, and preserves state and ownership errors", async () => {
  const { core } = await setup();
  core.verifyPgCustomerOtp.mockRejectedValueOnce(new CoreProblemError(422, "OTP_INVALID"));
  const wrong = await submit(`${customerPath}/otp/verify`, { otpRef: id, otp: "111111" }, "POST", {
    "accept-language": "hi",
  });
  expect(wrong.json()).toMatchObject({
    code: "OTP_INVALID",
    fieldErrors: { otp: "आपने गलत OTP डाला है।" },
  });
  core.sendPgCustomerOtp.mockRejectedValueOnce(new CoreProblemError(429, "PG_OTP_COOLDOWN", 15));
  const limited = await submit(`${customerPath}/otp`, { purpose: "onboarding" });
  expect([limited.statusCode, limited.headers["retry-after"]]).toEqual([429, "15"]);
  core.startPgCustomerKyc.mockRejectedValueOnce(new CoreProblemError(409, "PG_CUSTOMER_STATE"));
  expect((await submit(`${customerPath}/digilocker/start`, {})).statusCode).toBe(409);
  core.listPgCustomerAccounts.mockRejectedValueOnce(
    new CoreProblemError(404, "PG_CUSTOMER_NOT_FOUND"),
  );
  expect((await app.inject(root + customerPath + "/accounts")).statusCode).toBe(404);
});

it.each([
  ["/accounts", "addPgAccount"],
  [customerPath + "/accounts", "addPgCustomerAccount"],
] as const)("requires fresh TPIN on final account confirmation at %s", async (path, operation) => {
  const { core, audit } = await setup();
  const headers = { "idempotency-key": key };
  expect(
    (await submit(path, { verificationId: id }, "POST", headers)).json().fieldErrors.tpin,
  ).toBeTypeOf("string");
  expect(
    (await submit(path, { verificationId: id, tpin: "111111" }, "POST", headers)).json().code,
  ).toBe("TPIN_INVALID");
  expect(core[operation]).not.toHaveBeenCalled();
  const added = await submit(path, { verificationId: id, tpin }, "POST", headers);
  expect(added.json()).toMatchObject({ accountNumber: bankInput.accountNumber, status: "active" });
  expect(core[operation].mock.calls[0]).toContainEqual({ verificationId: id });
  expect(JSON.stringify(audit)).not.toContain(bankInput.accountNumber);
});

it("reuses the settlement reference after a timeout and verifies TPIN on retries", async () => {
  const { core, factors } = await setup();
  const headers = { "idempotency-key": key };
  const input = { accountId: id, amount: 10000, expectedCharges: 118 };
  const settle = (pin?: string) => submit("/settlements", { ...input, tpin: pin }, "POST", headers);
  expect((await settle()).json().fieldErrors.tpin).toBeTypeOf("string");
  expect((await settle("111111")).json().code).toBe("TPIN_INVALID");
  core.createPgSettlement.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect((await settle(tpin)).json().code).toBe("OUTCOME_UNKNOWN");
  expect((await settle(tpin)).statusCode).toBe(200);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  const calls = core.createPgSettlement.mock.calls;
  expect(calls[0]![1]).toEqual(calls[1]![1]);
  expect(calls[0]![1]).not.toHaveProperty("tpin");
  expect(
    (await submit("/settlements", { ...input, expectedCharges: 117, tpin }, "POST", headers))
      .statusCode,
  ).toBe(409);
});

it("requires a payment OTP reference for Settle Now and propagates rejection", async () => {
  const { core } = await setup();
  const body = {
    mode: "settle_now",
    method: "card",
    category: "TRAVEL",
    amount,
    expectedFee: 750,
    bin,
    last4: "1234",
    customerId: id,
    accountId: id,
    tpin,
  };
  expect((await create(body)).json().fieldErrors.otpRef).toBeTypeOf("string");
  core.createPgSession.mockRejectedValueOnce(new CoreProblemError(409, "PG_OTP_REQUIRED"));
  expect((await create({ ...body, otpRef: id })).json().code).toBe("PG_OTP_REQUIRED");
});

const sender = { mobile: "9000000123", service: "SENDER_TRANSFER" };
const registration = {
  ...sender,
  firstName: "Ravi",
  lastName: "Fictional",
  dob: "1988-01-01",
  gender: "male",
  pincode: "411001",
  stateName: "Maharashtra",
  address1: "12 Sample Street",
  district: "Pune",
  city: "Pune",
  documentType: "voter_id",
  idNumber: "EXAMPLE1234",
};
const beneficiaryInput = { ...bank, accountNumber: "123456789", nickname: "Ravi" };
const beneKey = { ...sender, beneficiaryId: id };
const beneficiary = { ...beneficiaryInput, id, holderName: "RAVI FICTIONAL", status: "active" };
const impsFees = { fee: 100, gst: 18, totalCharges: 118 };
const intent = {
  ...beneKey,
  nickname: "Ravi",
  amount: 10_000,
  isMerchantOtp: true,
  expectedCharges: 118,
};
const impsQuote = { ...impsFees, amount: 10_000, debitAmount: 10_118, remainingDailyLimit: 50_000 };
const impsReceipt = {
  ...impsQuote,
  ...sender,
  id,
  beneficiary,
  nickname: "Ravi",
  status: "success",
  reason: null,
  createdAt: now,
};
const recipient = { id, mobile: "9000000456", name: "Demo Agent", zone: "MH" };
const intra = { recipientId: id, amount: 10_000, customBasisPoints: 30 };
const intraQuote = {
  ...intra,
  fixedBasisPoints: 20,
  fixedCharge: 20,
  customCharge: 30,
  finalAmount: 9950,
  balance: 20_000,
};
const mapped = { ...recipient, balance: 50_000, relationship: "sub_agent" };
const inter = { counterpartyId: id, mode: "push", amount: 1000 };
const topUp = {
  id,
  amount: 20_000,
  status: "pending",
  expiresAt: "2099-01-01T00:00:00.000Z",
  createdAt: now,
  completedAt: null,
  redirectUrl: hosted.redirectUrl,
};
const viewProfile = {
  firstName: registration.firstName,
  lastName: registration.lastName,
  dob: registration.dob,
  gender: registration.gender,
  pincode: registration.pincode,
  stateName: registration.stateName,
  address1: registration.address1,
  district: registration.district,
  city: registration.city,
  documentType: registration.documentType,
};
const found = {
  status: "found",
  name: "Ravi Fictional",
  mobile: sender.mobile,
  profile: { ...viewProfile, idLast4: "1234" },
  remainingDailyLimit: 50_000,
  dailyLimit: 50_000,
  beneficiaries: [],
};
const transfers = {
  getPgTransferConfig: [undefined, defaultPgTransferConfig],
  lookupPgImpsSender: [sender, found],
  lookupPgImpsPincode: [
    { pincode: "560001" },
    { pincode: "560001", state: "Karnataka", district: "Fictional East", tehsils: ["Cedar"] },
  ],
  registerPgImpsSender: [registration, found],
  sendPgImpsOtp: [
    { ...intent, purpose: "transfer" },
    { otpRef: id, expiresAt: now, resendAvailableAt: now },
  ],
  verifyPgImpsOtp: [
    { ...sender, otpRef: id, otp: "654321" },
    { otpRef: id, purpose: "transfer" },
  ],
  listPgImpsBanks: [undefined, { items: [bank] }],
  quotePgImpsPennyDrop: [sender, impsFees],
  verifyPgImpsBeneficiary: [
    { ...sender, ...beneficiaryInput, expectedCharges: 118 },
    {
      ...beneficiaryInput,
      ...impsFees,
      verificationId: id,
      holderName: beneficiary.holderName,
      expiresAt: now,
    },
  ],
  confirmPgImpsBeneficiary: [{ ...sender, verificationId: id }, beneficiary],
  deactivatePgImpsBeneficiary: [beneKey, { ...beneficiary, status: "inactive" }],
  quotePgImpsTransfer: [{ ...beneKey, amount: 10_000 }, impsQuote],
  createPgImpsTransfer: [{ ...intent, otpRef: id }, impsReceipt],
  listPgImpsTransfers: [undefined, { items: [impsReceipt] }],
  getPgImpsTransfer: [undefined, impsReceipt],
  lookupPgIntraRecipient: [{ mobile: recipient.mobile }, recipient],
  quotePgIntraTransfer: [intra, intraQuote],
  createPgIntraTransfer: [
    { ...intra, expectedFinalAmount: 9950 },
    { ...intraQuote, id, recipient, status: "success", createdAt: now },
  ],
  listPgInterAgents: [undefined, { items: [mapped] }],
  searchPgInterAgent: [{ mobile: recipient.mobile }, mapped],
  createPgInterTransfer: [
    inter,
    {
      id,
      counterparty: recipient,
      amount: 1000,
      mode: "push",
      originalTransferId: null,
      remaining: 1000,
      status: "success",
      createdAt: now,
    },
  ],
  createPgTopUp: [{ amount: 20_000 }, topUp],
  getPgTopUp: [undefined, topUp],
} satisfies Record<PgTransferOperation, [object | undefined, object]>;

it.each(Object.keys(transfers) as PgTransferOperation[])(
  "serves %s through guarded PG routing",
  async (operation) => {
    const { core, factors } = await setup();
    const [input, output] = transfers[operation];
    const entry = pgTransferOperations[operation];
    const money = "requiresIdempotencyKey" in entry;
    const url =
      entry.path.replace("/v1/agents/:agentId/pg", root).replace(":id", id) +
      ("query" in entry ? "?service=SENDER_TRANSFER" : "");
    const inject = (body?: object) =>
      app.inject({
        method: entry.method,
        url,
        payload: body,
        headers: money ? { "idempotency-key": key } : undefined,
      });
    core.pgTransfer.mockResolvedValue({ value: output, replayed: false });
    if (money) {
      for (const body of [input, { ...input, tpin: "111111" }]) {
        const invalid = await inject(body);
        expect(invalid.statusCode).toBe(422);
        expect(invalid.json().fieldErrors.tpin).toBeTypeOf("string");
      }
      expect(core.pgTransfer).not.toHaveBeenCalled();
    }
    const response = await inject(money ? { ...input, tpin } : input);
    expect(response.statusCode, response.body).toBe(money ? 201 : 200);
    expect(response.json()).toMatchObject(output);
    const [called, , params, query, body] = core.pgTransfer.mock.calls[0]!;
    expect(called).toBe(operation);
    expect(params.agentId).toBe(agentId);
    if ("query" in entry) expect(query).toEqual({ service: sender.service });
    if (money) {
      expect(body).not.toHaveProperty("tpin");
      expect(body.clientRef).toEqual(expect.any(String));
      expect(factors.verifyTpin).toHaveBeenCalledTimes(2);
    }
    if (input) expect(body).toMatchObject(input);
  },
);

it("maps validation, OTP, limits and ownership errors to PG transfer fields", async () => {
  const { core } = await setup();
  const invalid = await submit("/imps/senders", {
    ...registration,
    lastName: registration.firstName,
    idNumber: "123",
  });
  expect(invalid.statusCode).toBe(422);
  expect(Object.keys(invalid.json().fieldErrors)).toEqual(
    expect.arrayContaining(["lastName", "idNumber"]),
  );
  core.pgTransfer.mockRejectedValueOnce(new CoreProblemError(422, "OTP_INVALID"));
  expect(
    (await submit("/imps/otp/verify", { ...sender, otpRef: id, otp: "000000" })).json().fieldErrors
      .otp,
  ).toBeTypeOf("string");
  core.pgTransfer.mockRejectedValueOnce(new CoreProblemError(422, "AMOUNT_OUT_OF_RANGE"));
  expect(
    (await submit("/imps/quote", { ...beneKey, amount: 500_000 })).json().fieldErrors.amount,
  ).toBeTypeOf("string");
  core.pgTransfer.mockRejectedValueOnce(new CoreProblemError(404, "TRANSACTION_NOT_FOUND"));
  expect((await app.inject(root + "/imps/transfers/" + id)).statusCode).toBe(404);
  const pull = await submit("/inter-ft/transfers", { ...inter, mode: "pull", tpin }, "POST", {
    "idempotency-key": key,
  });
  expect(pull.json().fieldErrors.originalTransferId).toBeTypeOf("string");
});

it("retries a PG IMPS outcome with the same Core reference and fresh TPIN, and returns the decline receipt", async () => {
  const { core, factors, audit } = await setup();
  const body = { ...intent, otpRef: id, tpin };
  const send = (input: object) =>
    submit("/imps/transfers", input, "POST", { "idempotency-key": key });
  core.pgTransfer.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect((await send(body)).statusCode).toBe(500);
  const declined = { ...impsReceipt, status: "failed", reason: "PARTNER_DECLINED" };
  core.pgTransfer.mockResolvedValueOnce({ value: declined, replayed: true });
  expect((await send(body)).json()).toMatchObject({ ...declined, message: expect.any(String) });
  expect((await send({ ...body, amount: 20_000 })).statusCode).toBe(409);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  expect(core.pgTransfer.mock.calls[0]![4]).toEqual(core.pgTransfer.mock.calls[1]![4]);
  expect(audit).toHaveLength(1);
  expect(JSON.stringify(audit)).not.toContain(intent.nickname);
});

it("reuses credit bank and slip routes and submits PG-wallet credit with fresh TPIN", async () => {
  const { credit, factors } = await setup();
  expect((await app.inject(root + "/credit/accounts")).json().accounts[0].modes).toEqual(["imps"]);
  const upload = await app.inject({
    method: "POST",
    url: root + "/credit/slips",
    headers: { "content-type": "image/png" },
    payload: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMwqToKAAJZAXQwi3E6AAAAAElFTkSuQmCC",
      "base64",
    ),
  });
  expect(upload.statusCode).toBe(201);
  const deposit = {
    accountId: id,
    slipId: upload.json().slipId,
    amount: 10_000,
    mode: "imps",
    utr: "TEST123456",
    depositDate: date,
    branchName: "Main Branch",
    branchCode: "001",
    remarks: "Test deposit",
  };
  const view = {
    ...deposit,
    id,
    account: { bankName: bank.bankName, accountLast4: "0001" },
    utrLast4: "3456",
    branch: deposit.branchName,
    hasSlip: true,
    state: "pending",
    reason: null,
    createdAt: now,
    updatedAt: now,
    decidedAt: null,
  };
  credit.create
    .mockResolvedValueOnce({ view, replayed: false })
    .mockResolvedValueOnce({ view, replayed: true });
  credit.get.mockResolvedValueOnce(view).mockRejectedValueOnce(
    new ApplicationError(404, "CREDIT_REQUEST_NOT_FOUND", "Missing", {
      reason: "TEST_CREDIT_REQUEST_NOT_FOUND",
    }),
  );
  const send = (body: object) =>
    submit("/credit/requests", body, "POST", { "idempotency-key": key });
  expect((await send(deposit)).json().fieldErrors.tpin).toBeTypeOf("string");
  expect((await send({ ...deposit, tpin: "111111" })).json().fieldErrors.tpin).toBeTypeOf("string");
  expect((await send({ ...deposit, tpin })).statusCode).toBe(201);
  expect((await send({ ...deposit, tpin })).statusCode).toBe(200);
  expect(credit.create).toHaveBeenCalledWith(
    deposit,
    expect.objectContaining({ wallet: "pg", agentId, idempotencyKey: key }),
  );
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  expect((await app.inject(root + "/credit/requests/" + id)).json().state).toBe("pending");
  expect(credit.get).toHaveBeenCalledWith(agentId, id, "pg");
  expect((await app.inject(root + "/credit/requests/" + randomUUID())).statusCode).toBe(404);
});

it("lists PG credit-card billers, fetches bills without leaking details, and forwards optional billerId/fetchRef", async () => {
  const { core } = await setup();
  const billers = { items: [{ id: "cedar-card", name: "Cedar Card" }] };
  const fetched = { fetchRef: randomUUID(), expiresAt: "2026-11-21T09:05:00.000Z" };
  core.listPgBillers = vi.fn().mockResolvedValue(billers);
  core.fetchPgBill = vi.fn().mockResolvedValue(fetched);

  const billersRes = await app.inject(root + "/billers");
  expect(billersRes.statusCode).toBe(200);
  expect(billersRes.json()).toEqual(billers);

  const fetchRes = await app.inject({
    method: "POST",
    url: root + "/bills/fetch",
    payload: { billerId: "cedar-card", customerMobile: "9000000123", last4: "1010" },
  });
  expect(fetchRes.statusCode).toBe(200);
  expect(fetchRes.json()).toEqual(fetched);

  // Pair validation: sending billerId without fetchRef fails at schema validation
  const badPair = await create({ ...payload, billerId: "cedar-card" });
  expect(badPair.statusCode).toBe(422);

  // Sending both billerId and fetchRef forwards to Core
  core.createPgSession.mockResolvedValueOnce({ session: hosted, replayed: false });
  const okSession = await create({
    ...payload,
    billerId: "cedar-card",
    fetchRef: fetched.fetchRef,
  });
  expect(okSession.statusCode).toBe(201);
  expect(core.createPgSession).toHaveBeenCalledWith(
    agentId,
    expect.objectContaining({ billerId: "cedar-card", fetchRef: fetched.fetchRef }),
    expect.any(Object),
  );
});
