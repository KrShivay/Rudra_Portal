import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { expect, it, vi } from "vitest";
import { loadSettlementLimits } from "../src/config.js";
import { registerSettlementRoutes } from "../src/modules/settlement/routes.js";
import {
  entitlements,
  settlementAccounts,
  settlementSlips,
  transactions,
} from "../src/platform/db-schema.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { settlementDirectory } from "../src/core/simulator/settlement-directory.js";
import { createKeyring } from "../src/platform/keyring.js";
import { seal } from "../src/platform/sealed.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

it("lists sealed and Core-only accounts with display limits and no-store", async () => {
  const app = Fastify();
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const config = testConfig();
  const keyring = createKeyring(config);
  const limits = loadSettlementLimits({});
  const saved = {
    id: "00000000-0000-4000-8000-000000000301",
    bankName: "Fictional Bank",
    ifsc: "FICT0000001",
    accountMasked: "XXXXXX7890",
    holderName: "Fictional Agent",
    status: "active",
    addedAt: "2026-11-19T08:00:00Z",
    payoutAllowedAt: "2026-11-20T08:00:00Z",
    deletedAt: null,
  };
  const external = {
    ...saved,
    id: "00000000-0000-4000-8000-000000000302",
    accountMasked: "XXXXXX4321",
  };
  const accountNumber = "1234567890";
  const stored = vi
    .fn()
    .mockResolvedValue([{ accountId: saved.id, accountNumberEnc: seal(keyring, accountNumber) }]);
  const deps = {
    config,
    keyring,
    limits,
    core: { listSettlementAccounts: async () => ({ items: [saved, external] }) },
    factors: { current: async () => ({ session: { agentId: "fixture-agent" } }) },
    database: {
      db: {
        select: () => ({
          from: (table: unknown) => {
            if (table === entitlements)
              return { where: () => ({ limit: async () => [{ enabled: true }] }) };
            if (table === transactions)
              return { innerJoin: () => ({ where: async () => [{ total: "50000" }] }) };
            expect(table).toBe(settlementAccounts);
            return { where: stored };
          },
        }),
      },
    },
    redis: { eval: async () => 1 },
  } as unknown as Parameters<typeof registerSettlementRoutes>[1];
  try {
    await app.register(async (api) => registerSettlementRoutes(api, deps), {
      prefix: "/v1/settlement",
    });
    const response = await app.inject("/v1/settlement/accounts");
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      items: [
        { ...saved, accountNumber },
        { ...external, accountNumber: external.accountMasked },
      ],
      limits: { ...limits, dailyUsedPaise: 50_000, maxAccounts: 3 },
    });
    expect(stored).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});

it("adds matched accounts and completes name mismatches only after the bound SMS OTP", async () => {
  const fixture = await settlementFixture();
  const { app, account, input, add, sms, keys, challenges } = fixture;
  const post = (payload: object) =>
    app.inject({ method: "POST", url: "/settlement/accounts", payload });
  try {
    expect((await post({ ...input, holderName: "" })).json().fieldErrors.holderName).toBeTruthy();
    expect((await post(input)).json()).toMatchObject({ status: "active", otpFlag: 0 });
    expect(add).toHaveBeenLastCalledWith(
      expect.objectContaining({ otpVerified: false }),
      expect.any(Object),
    );
    const mismatch = { ...input, holderName: "Different Name" };
    const prompt = await post(mismatch);
    expect(prompt.statusCode).toBe(202);
    expect(prompt.json()).toMatchObject({ otpFlag: 1, otpSent: false, mobileMasked: "******0010" });
    expect(sms).not.toHaveBeenCalled();
    const send = await post({ ...mismatch, sendOtp: true });
    expect(send.statusCode).toBe(202);
    const { challengeId } = send.json();
    expect(send.json()).toMatchObject({
      otpFlag: 1,
      otpSent: true,
      mobileMasked: "******0010",
      sendsLeft: 2,
    });
    expect(sms).toHaveBeenCalledWith("9999000010", expect.stringMatching(/^\d{6}$/), challengeId);
    expect(add).toHaveBeenCalledOnce();
    const sentCode = sms.mock.calls[0]![1] as string;
    const wrong = await post({
      ...mismatch,
      otp: { challengeId, code: sentCode === "000000" ? "111111" : "000000" },
    });
    expect(wrong.json()).toMatchObject({
      code: "OTP_INVALID",
      fieldErrors: { "otp.code": expect.any(String) },
    });
    expect(add).toHaveBeenCalledOnce();
    const accepted = await post({ ...mismatch, otp: { challengeId, code: sentCode } });
    expect(accepted.statusCode).toBe(201);
    expect(accepted.json()).toMatchObject({
      id: account.id,
      otpFlag: 1,
      holderName: account.holderName,
    });
    expect(add).toHaveBeenLastCalledWith(
      expect.objectContaining({ otpVerified: true }),
      expect.any(Object),
    );
    expect(challenges.size).toBe(0);
    expect(keys.size).toBe(1);
    expect((await post(mismatch)).statusCode).toBe(201);
    expect(sms).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});

it("uploads settlement slips, validates manual adds, and rejects payouts to pending accounts", async () => {
  const { app, manual, account, slipId, slipRows, verifyTpin, quote } = await settlementFixture();
  const post = (path: string, payload: object) =>
    app.inject({ method: "POST", url: `/settlement${path}`, payload });
  const upload = (type: string, payload: Buffer) =>
    app.inject({
      method: "POST",
      url: "/settlement/slips",
      headers: { "content-type": type },
      payload,
    });
  try {
    expect((await upload("text/plain", Buffer.from("text"))).statusCode).toBe(415);
    expect(
      (await upload("application/pdf", Buffer.from("text"))).json().fieldErrors.slipId,
    ).toBeTruthy();
    expect((await upload("application/pdf", Buffer.alloc(1_048_577))).statusCode).toBe(413);
    expect((await upload("application/pdf", Buffer.from("%PDF-1.7\n%%EOF\n"))).json()).toEqual({
      slipId,
    });
    expect(slipRows).toHaveBeenCalledWith(
      expect.objectContaining({
        contentType: "application/pdf",
        dataEnc: expect.any(String),
        sha256: expect.any(String),
      }),
    );
    const input = {
      accountNumber: "1234567890",
      ifsc: "FICT0000001",
      holderName: "Asha Fictional",
      bankName: "Fictional Bank",
      slipId,
    };
    expect((await post("/accounts/manual", {})).json().fieldErrors).toMatchObject({
      accountNumber: expect.any(String),
      ifsc: expect.any(String),
      holderName: expect.any(String),
      bankName: expect.any(String),
      slipId: expect.any(String),
      tpin: expect.any(String),
    });
    expect((await post("/accounts/manual", input)).json().fieldErrors.tpin).toBeTruthy();
    expect((await post("/accounts/manual", { ...input, tpin: "111111" })).json().code).toBe(
      "TPIN_INVALID",
    );
    verifyTpin.mockResolvedValue(undefined);
    const added = await post("/accounts/manual", { ...input, tpin: "482619" });
    expect(added.statusCode).toBe(201);
    expect(added.json()).toMatchObject({ status: "pending", payoutAllowedAt: null });
    expect(manual).toHaveBeenCalledWith(expect.objectContaining(input), expect.any(Object));
    expect(manual.mock.calls[0]?.[0]).not.toHaveProperty("tpin");
    expect((await post("/accounts/manual", { ...input, tpin: "482619" })).json()).toEqual(
      added.json(),
    );
    for (const status of ["pending", "denied"]) {
      account.status = status;
      account.payoutAllowedAt = null;
      expect(
        (
          await post("/quote", {
            kind: "payout",
            accountId: account.id,
            amount: 12000,
            mode: "neft",
          })
        ).json().code,
      ).toBe("ACCOUNT_NOT_READY");
    }
    expect(quote).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it("cascades settlement directory options and preserves direct IFSC lookup", async () => {
  const { app } = await settlementFixture();
  const banks = "/settlement/banks";
  try {
    expect((await app.inject(banks)).json().items).toContainEqual({
      id: "FICT",
      name: "Fictional Bank",
    });
    expect((await app.inject(`${banks}/FICT/states`)).json().items).toContainEqual({
      id: "DELHI",
      name: "Delhi",
    });
    expect((await app.inject(`${banks}/FICT/states/DELHI/districts`)).json()).toEqual({
      items: [{ id: "NEW_DELHI", name: "New Delhi" }],
    });
    const branches = `${banks}/FICT/states/DELHI/districts/NEW_DELHI/branches`;
    expect((await app.inject(branches)).json()).toEqual({
      items: [{ id: "FICT0000001", ifsc: "FICT0000001", name: "Main Branch" }],
    });
    expect((await app.inject(branches.replace("NEW_DELHI", "MUMBAI"))).json()).toEqual({
      items: [],
    });
    expect(
      (await app.inject(`${banks}/invalid-bank/states`)).json().fieldErrors.bankId,
    ).toBeTruthy();
    expect((await app.inject("/settlement/ifsc/FICT0000001")).json()).toMatchObject({
      bank: "Fictional Bank",
      branch: "Main Branch",
    });
  } finally {
    await app.close();
  }
});

async function settlementFixture() {
  const app = Fastify();
  await app.register(cookie);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    return reply.code(problem.status).send(problem);
  });
  const config = testConfig();
  const input = {
    holderName: "Asha Fictional",
    accountNumber: "1234567890",
    ifsc: "FICT0000001",
    verificationRef: "reference",
  };
  const account = {
    id: randomUUID(),
    bankName: "Fictional Bank",
    ifsc: input.ifsc,
    accountMasked: "XXXXXX7890",
    holderName: input.holderName,
    status: "active",
    addedAt: "2026-12-14T00:00:00Z",
    payoutAllowedAt: "2026-12-14T00:00:00Z" as string | null,
    deletedAt: null,
  };
  const agentId = randomUUID();
  const slipId = randomUUID();
  const add = vi.fn().mockResolvedValue(account);
  const manual = vi.fn<(input: unknown) => Promise<typeof account>>(async () => ({
    ...account,
    status: "pending",
    payoutAllowedAt: null,
  }));
  const quote = vi.fn();
  const verifyTpin = vi.fn(async (_session: unknown, pin: string) => {
    if (pin !== "482619")
      throw new ApplicationError(422, "TPIN_INVALID", "Invalid TPIN", {
        reason: "TEST_TPIN_INVALID",
      });
  });
  const sms = vi.fn();
  const challenges = new Map<string, string>();
  const keys = new Map<string, string>();
  const otpDigest = new Map<string, string>();
  const slipRows = vi.fn(() => ({ returning: async () => [{ id: slipId }] }));
  const deps = {
    config,
    keyring: createKeyring(config),
    limits: loadSettlementLimits({}),
    core: {
      checkSettlementAccount: async ({ holderName }: typeof input) => ({
        verifiedName: input.holderName,
        otpFlag: Number(holderName !== input.holderName),
      }),
      addSettlementAccount: add,
      addManualSettlementAccount: manual,
      quoteSettlement: quote,
      listSettlementAccounts: async () => ({ items: [account] }),
      listSettlementBanks: settlementDirectory.banks,
      listSettlementBankStates: settlementDirectory.states,
      listSettlementBankDistricts: settlementDirectory.districts,
      listSettlementBankBranches: settlementDirectory.branches,
      lookupDmtIfsc: async (ifsc: string) => ({
        ifsc,
        bank: "Fictional Bank",
        branch: "Main Branch",
      }),
    },
    database: {
      db: {
        select: () => ({
          from: (table: unknown) =>
            table === entitlements
              ? { where: () => ({ limit: async () => [{ enabled: true }] }) }
              : { where: async () => [{ id: slipId }] },
        }),
        insert: (table: unknown) =>
          table === settlementSlips
            ? { values: slipRows }
            : { values: () => ({ onConflictDoNothing: async () => {} }) },
      },
    },
    factors: {
      current: async () => ({
        session: { agentId, generation: 0 },
        identity: { mobile: "9999000010" },
      }),
      verifyTpin,
    },
    smsSender: { available: () => true, send: sms },
    redis: {
      get: async (key: string) => keys.get(key),
      set: async (key: string, value: string) => keys.set(key, value),
      eval: async (script: string, _length: number, ...args: string[]) => {
        if (script.includes("-- otp-issue")) {
          const { payload, digest } = JSON.parse(args[6]!);
          challenges.set(args[2]!, payload);
          otpDigest.set(args[2]!, digest);
          return ["ok", 1, 300];
        }
        if (script.includes("-- otp-consume")) {
          const [challenge, , , digest] = args;
          // Match the digest that the route sent over the SMS transport, without exporting it.
          if (digest !== otpDigest.get(challenge!)) return ["OTP_INVALID", 2];
          const payload = challenges.get(challenge!);
          challenges.delete(challenge!);
          return ["OK", payload];
        }
        return 1;
      },
    },
  } as unknown as Parameters<typeof registerSettlementRoutes>[1];
  await app.register((api) => registerSettlementRoutes(api, deps), { prefix: "/settlement" });
  return {
    app,
    account,
    input,
    add,
    manual,
    sms,
    keys,
    challenges,
    verifyTpin,
    quote,
    slipId,
    slipRows,
  };
}
