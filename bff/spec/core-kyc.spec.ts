import { expect, it, vi } from "vitest";
import { coreOperations } from "../src/core/contract/paths.js";
import { coreErrorCodes } from "../src/core/contract/schemas.js";
import {
  agentKycRecordSchema,
  agentKycSchema,
  kycDocumentFileSchema,
  kycDocumentParamsSchema,
  kycBiometricSchema,
  kycOtpStartSchema,
  kycOtpVerifySchema,
  partnerKycQuerySchema,
} from "../src/core/contract/kyc.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { CoreProblemError } from "../src/core/contract/client.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const sessionRef = "00000000-0000-4000-8000-000000000002";
const aadhaar = "234567890124";
const session = {
  sessionRef,
  step: "otp",
  mode: "initial",
  aadhaarMasked: "XXXXXXXX0124",
  expiresAt: "2026-11-21T09:10:00.000Z",
  resendAvailableAt: null,
  sendsLeft: 2,
};
const status = {
  status: "in_progress",
  verifiedAt: null,
  rekycDueAt: null,
  reason: null,
  partners: [],
  session,
};
const capture = {
  pidData: "<PidData/>",
  deviceInfo: { dpId: "a", rdsId: "b", mi: "c", dc: "d" },
};

it("validates the eKYC request bodies", () => {
  expect(kycOtpStartSchema.safeParse({ aadhaar, consent: true }).success).toBe(true);
  for (const change of [
    { aadhaar: "234567890125" },
    { aadhaar: "12345" },
    { consent: false },
    { extra: 1 },
  ])
    expect(kycOtpStartSchema.safeParse({ aadhaar, consent: true, ...change }).success).toBe(false);
  expect(kycOtpVerifySchema.safeParse({ sessionRef, otp: "123456" }).success).toBe(true);
  expect(kycOtpVerifySchema.safeParse({ sessionRef, otp: "12345" }).success).toBe(false);
  expect(kycBiometricSchema.safeParse({ sessionRef, ...capture }).success).toBe(true);
  expect(kycBiometricSchema.safeParse({ sessionRef, ...capture, aadhaar }).success).toBe(false);
  expect(partnerKycQuerySchema.parse({}).limit).toBe(25);
  expect(agentKycSchema.safeParse(status).success).toBe(true);
  expect(agentKycSchema.safeParse({ ...status, status: "unknown" }).success).toBe(false);
});

it("defines the agent KYC operations without idempotency keys", () => {
  for (const id of [
    "getAgentKyc",
    "startAgentKycOtp",
    "resendAgentKycOtp",
    "verifyAgentKycOtp",
    "submitAgentKycBiometric",
    "listPartnerKyc",
  ] as const) {
    expect(coreOperations[id].path).toContain("/v1/agents/:agentId/kyc");
    expect("requiresIdempotencyKey" in coreOperations[id]).toBe(false);
  }
});

it("calls the KYC paths with bodies only and keeps the Aadhaar out of the URL", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(Response.json(status));
  fetcher.mockResolvedValueOnce(Response.json(session));
  fetcher.mockResolvedValueOnce(Response.json(session));
  fetcher.mockResolvedValueOnce(Response.json({ ...session, step: "biometric" }));
  fetcher.mockResolvedValueOnce(Response.json(status));
  fetcher.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  const context = { requestId: "example-request" };
  try {
    await core.getAgentKyc(agentId, context);
    await core.startAgentKycOtp(agentId, { aadhaar, consent: true }, context);
    await core.resendAgentKycOtp(agentId, { sessionRef }, context);
    await core.verifyAgentKycOtp(agentId, { sessionRef, otp: "123456" }, context);
    await core.submitAgentKycBiometric(agentId, { sessionRef, ...capture }, context);
    await core.listPartnerKyc(agentId, { limit: 10 }, context);
    const calls = fetcher.mock.calls.map(([url, init]) => [
      new URL(String(url)).pathname + new URL(String(url)).search,
      init?.method,
    ]);
    expect(calls).toEqual([
      [`/v1/agents/${agentId}/kyc`, "GET"],
      [`/v1/agents/${agentId}/kyc/otp`, "POST"],
      [`/v1/agents/${agentId}/kyc/otp/resend`, "POST"],
      [`/v1/agents/${agentId}/kyc/otp/verify`, "POST"],
      [`/v1/agents/${agentId}/kyc/biometric`, "POST"],
      [`/v1/agents/${agentId}/kyc/partners?limit=10`, "GET"],
    ]);
    expect(calls.join()).not.toContain(aadhaar);
  } finally {
    await core.close();
  }
});

it("surfaces Core KYC problems with their code and retry delay", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(
    Response.json(
      {
        type: "about:blank",
        title: "x",
        status: 429,
        code: "KYC_OTP_COOLDOWN",
        detail: "x",
        requestId: "r",
      },
      { status: 429, headers: { "Retry-After": "25" } },
    ),
  );
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  try {
    const error = await core
      .resendAgentKycOtp(agentId, { sessionRef }, { requestId: "r" })
      .catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(CoreProblemError);
    expect(error).toMatchObject({ status: 429, code: "KYC_OTP_COOLDOWN", retryAfterSeconds: 25 });
  } finally {
    await core.close();
  }
});

it("validates the KYC record and document file shapes", () => {
  const record = {
    captured: [
      {
        key: "aadhaar",
        title: "Aadhaar",
        fields: [{ key: "number", label: "Aadhaar number", value: "XXXXXXXX0124", masked: true }],
      },
    ],
    documents: [
      {
        documentId: "dabcdef0123456789abcdef0",
        type: "shop_photo_night",
        label: "Shop photo (night)",
        contentType: "image/png",
        sizeBytes: 10,
        uploadedAt: "2026-11-21T09:00:00.000Z",
        status: "pending",
        reason: null,
      },
    ],
  };
  expect(agentKycRecordSchema.safeParse(record).success).toBe(true);
  for (const change of [
    { contentType: "text/html" },
    { status: "lost" },
    { documentId: "../etc" },
    { sizeBytes: 6 * 1024 * 1024 },
  ])
    expect(
      agentKycRecordSchema.safeParse({
        ...record,
        documents: [{ ...record.documents[0], ...change }],
      }).success,
    ).toBe(false);
  const file = {
    documentId: "dabcdef0123456789abcdef0",
    contentType: "application/pdf",
    filename: "a.pdf",
    sizeBytes: 5,
    contentBase64: "JVBERi0=",
  };
  expect(kycDocumentFileSchema.safeParse(file).success).toBe(true);
  expect(kycDocumentFileSchema.safeParse({ ...file, contentType: "image/svg+xml" }).success).toBe(
    false,
  );
  expect(kycDocumentParamsSchema.safeParse({ agentId, documentId: "bad id" }).success).toBe(false);
  for (const id of [
    "getAgentKycRecord",
    "getAgentKycDocument",
    "getPartnerKycRecord",
    "getPartnerKycDocument",
  ] as const) {
    expect(coreOperations[id]).toMatchObject({ method: "GET" });
    expect(coreOperations[id].responses).toHaveProperty("404");
  }
  expect(coreErrorCodes).toContain("KYC_RECORD_NOT_FOUND");
});

it("surfaces 404 KYC_RECORD_NOT_FOUND from Core on agent and partner record reads", async () => {
  const fetcher = vi.fn<typeof fetch>();
  for (let i = 0; i < 2; i++) {
    fetcher.mockResolvedValueOnce(
      Response.json(
        {
          type: "about:blank",
          title: "Not Found",
          status: 404,
          code: "KYC_RECORD_NOT_FOUND",
          detail: "KYC record not found",
          requestId: "r",
        },
        { status: 404 },
      ),
    );
  }
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  try {
    await expect(core.getAgentKycRecord(agentId, { requestId: "r" })).rejects.toMatchObject({
      status: 404,
      code: "KYC_RECORD_NOT_FOUND",
    });
    await expect(
      core.getPartnerKycRecord(agentId, sessionRef, { requestId: "r" }),
    ).rejects.toMatchObject({
      status: 404,
      code: "KYC_RECORD_NOT_FOUND",
    });
  } finally {
    await core.close();
  }
});
