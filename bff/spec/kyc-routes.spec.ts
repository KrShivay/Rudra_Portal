import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoreProblemError, CoreUnavailableError } from "../src/core/contract/client.js";
import { registerKycRoutes } from "../src/modules/kyc/routes.js";
import { auditLog } from "../src/platform/db-schema.js";
import { mapError } from "../src/platform/errors.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";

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
  status: "verified",
  verifiedAt: "2026-11-21T09:00:00.000Z",
  rekycDueAt: "2027-11-21T09:00:00.000Z",
  reason: null,
  partners: [],
  session: null,
};
const capture = {
  pidData: "<PidData><Resp qScore='80'/></PidData>",
  deviceInfo: { dpId: "a", rdsId: "b", mi: "c", dc: "d" },
};

const partnerId = "00000000-0000-4000-8000-000000000009";
const documentId = "dabcdef0123456789abcdef0";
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
      documentId,
      type: "shop_photo_night",
      label: "Shop photo (night)",
      contentType: "image/png",
      sizeBytes: 8,
      uploadedAt: "2026-11-21T09:00:00.000Z",
      status: "pending",
      reason: null,
    },
  ],
};
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const file = (overrides: Record<string, unknown> = {}, bytes = png) => ({
  documentId,
  contentType: "image/png",
  filename: "../Shop photo (night).png",
  sizeBytes: bytes.length,
  contentBase64: bytes.toString("base64"),
  ...overrides,
});

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(options: { role?: string; locked?: boolean } = {}) {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  const audit: Array<[unknown, unknown]> = [];
  const database = {
    db: {
      insert: (table: unknown) => ({
        values: async (value: unknown) => void audit.push([table, value]),
      }),
    },
  };
  const core = {
    getAgentKyc: vi.fn().mockResolvedValue(status),
    startAgentKycOtp: vi.fn().mockResolvedValue(session),
    resendAgentKycOtp: vi.fn().mockResolvedValue(session),
    verifyAgentKycOtp: vi.fn().mockResolvedValue({ ...session, step: "biometric" }),
    submitAgentKycBiometric: vi.fn().mockResolvedValue(status),
    listPartnerKyc: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    getAgentKycRecord: vi.fn().mockResolvedValue(record),
    getAgentKycDocument: vi.fn().mockResolvedValue(file()),
    getPartnerKycRecord: vi.fn().mockResolvedValue(record),
    getPartnerKycDocument: vi.fn().mockResolvedValue(file()),
  };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: { role: options.role ?? "agent" },
    }),
  };
  const redis = {
    eval: vi.fn().mockResolvedValue(1),
    ttl: vi.fn().mockResolvedValue(30),
    set: vi.fn().mockResolvedValue(options.locked ? null : "OK"),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
  };
  await app.register(
    async (api) =>
      registerKycRoutes(api, { core, factors, redis, database } as unknown as Parameters<
        typeof registerKycRoutes
      >[1]),
    { prefix: "/portal/kyc/v1" },
  );
  return { core, redis, audit };
}
const post = (url: string, payload: unknown) =>
  app.inject({ method: "POST", url: `/portal/kyc/v1${url}`, payload: payload as object });

describe("KYC routes", () => {
  it("reads the status without caching", async () => {
    const { core } = await setup();
    const response = await app.inject("/portal/kyc/v1");
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(core.getAgentKyc).toHaveBeenCalledWith(agentId, expect.anything());
  });

  it("runs the OTP and biometric steps and audits without PII", async () => {
    const { core, audit } = await setup();
    expect((await post("/otp", { aadhaar, consent: true })).json().sessionRef).toBe(sessionRef);
    expect(core.startAgentKycOtp).toHaveBeenCalledWith(
      agentId,
      { aadhaar, consent: true },
      expect.anything(),
    );
    expect((await post("/otp/resend", { sessionRef })).statusCode).toBe(200);
    expect((await post("/otp/verify", { sessionRef, otp: "123456" })).json().step).toBe(
      "biometric",
    );
    expect((await post("/biometric", { sessionRef, ...capture })).json().status).toBe("verified");
    expect(audit.map(([table]) => table)).toEqual(Array(4).fill(auditLog));
    const text = JSON.stringify(audit.map(([, value]) => value));
    for (const secret of [aadhaar, "123456", "PidData", sessionRef, "qScore"])
      expect(text).not.toContain(secret);
    expect(text).toContain("kyc.biometric.submitted");
  });

  it("rejects bad bodies before Core", async () => {
    const { core } = await setup();
    for (const [url, payload] of [
      ["/otp", { aadhaar, consent: false }],
      ["/otp", { aadhaar: "234567890125", consent: true }],
      ["/otp/verify", { sessionRef, otp: "12" }],
      ["/biometric", { sessionRef, ...capture, aadhaar }],
    ] as const)
      expect((await post(url, payload)).statusCode).toBe(422);
    expect(core.startAgentKycOtp).not.toHaveBeenCalled();
    expect(core.verifyAgentKycOtp).not.toHaveBeenCalled();
    expect(core.submitAgentKycBiometric).not.toHaveBeenCalled();
  });

  it("maps Core KYC errors and passes the retry delay on", async () => {
    const { core } = await setup();
    core.verifyAgentKycOtp.mockRejectedValueOnce(new CoreProblemError(422, "KYC_OTP_INVALID"));
    const wrong = await post("/otp/verify", { sessionRef, otp: "000000" });
    expect([wrong.statusCode, wrong.json().code]).toEqual([422, "KYC_OTP_INVALID"]);
    core.resendAgentKycOtp.mockRejectedValueOnce(new CoreProblemError(429, "KYC_OTP_COOLDOWN", 25));
    const cooldown = await post("/otp/resend", { sessionRef });
    expect([cooldown.statusCode, cooldown.json().code, cooldown.headers["retry-after"]]).toEqual([
      429,
      "KYC_OTP_COOLDOWN",
      "25",
    ]);
    core.submitAgentKycBiometric.mockRejectedValueOnce(
      new CoreProblemError(422, "KYC_BIOMETRIC_MISMATCH"),
    );
    expect((await post("/biometric", { sessionRef, ...capture })).json().code).toBe(
      "KYC_BIOMETRIC_MISMATCH",
    );
    core.startAgentKycOtp.mockRejectedValueOnce(new CoreUnavailableError("upstream_503", 5));
    const down = await post("/otp", { aadhaar, consent: true });
    expect([down.statusCode, down.json().code, down.headers["retry-after"]]).toEqual([
      503,
      "SERVICE_UNAVAILABLE",
      "5",
    ]);
    core.getAgentKyc.mockRejectedValueOnce(new CoreProblemError(500, "INTERNAL_ERROR"));
    expect((await app.inject("/portal/kyc/v1")).statusCode).toBe(503);
  });

  it("allows one KYC write at a time per agent", async () => {
    const { core } = await setup({ locked: true });
    const response = await post("/otp", { aadhaar, consent: true });
    expect([response.statusCode, response.json().code]).toEqual([409, "REQUEST_IN_PROGRESS"]);
    expect(core.startAgentKycOtp).not.toHaveBeenCalled();
  });

  it("rate limits per agent", async () => {
    const { redis, core } = await setup();
    redis.eval.mockResolvedValue(10_000);
    const response = await post("/otp", { aadhaar, consent: true });
    expect([response.statusCode, response.headers["retry-after"]]).toEqual([429, "30"]);
    expect((await app.inject("/portal/kyc/v1")).statusCode).toBe(429);
    expect(core.startAgentKycOtp).not.toHaveBeenCalled();
  });

  it("lists partner KYC for distributors only", async () => {
    const denied = await setup();
    const response = await app.inject("/portal/kyc/v1/partners");
    expect([response.statusCode, response.json().code]).toEqual([403, "KYC_PARTNER_NOT_ALLOWED"]);
    expect(denied.core.listPartnerKyc).not.toHaveBeenCalled();
    await app.close();
    const allowed = await setup({ role: "distributor" });
    expect((await app.inject("/portal/kyc/v1/partners?limit=5")).statusCode).toBe(200);
    expect(allowed.core.listPartnerKyc).toHaveBeenCalledWith(
      agentId,
      { limit: 5 },
      expect.anything(),
    );
  });

  it("reads the KYC record without caching", async () => {
    const { core } = await setup();
    const response = await app.inject("/portal/kyc/v1/record");
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json().documents[0].type).toBe("shop_photo_night");
    expect(core.getAgentKycRecord).toHaveBeenCalledWith(agentId, expect.anything());
  });

  it("serves a document with safe headers and audits without values", async () => {
    const { core, audit } = await setup();
    const response = await app.inject(`/portal/kyc/v1/documents/${documentId}`);
    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.equals(png)).toBe(true);
    expect(response.headers).toMatchObject({
      "content-type": "image/png",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-disposition": 'inline; filename="_Shop_photo_night_.png"',
    });
    expect(core.getAgentKycDocument).toHaveBeenCalledWith(agentId, documentId, expect.anything());
    const text = JSON.stringify(audit.map(([, value]) => value));
    expect(text).toContain("kyc.document.viewed");
    for (const secret of [documentId, "Shop", "iVBOR"]) expect(text).not.toContain(secret);
  });

  it("refuses unsafe documents from Core", async () => {
    const { core } = await setup();
    for (const bad of [
      file({ contentType: "text/html" }),
      file({ contentType: "application/pdf" }),
      file({ sizeBytes: 3 }),
    ]) {
      core.getAgentKycDocument.mockResolvedValueOnce(bad);
      const response = await app.inject(`/portal/kyc/v1/documents/${documentId}`);
      expect([response.statusCode, response.headers["content-type"]]).toEqual([
        502,
        expect.stringContaining("json"),
      ]);
    }
  });

  it("validates the document id before Core and maps a missing document", async () => {
    const { core } = await setup();
    expect((await app.inject("/portal/kyc/v1/documents/..%2Fsecret")).statusCode).toBe(422);
    expect((await app.inject("/portal/kyc/v1/documents/short")).statusCode).toBe(422);
    expect(core.getAgentKycDocument).not.toHaveBeenCalled();
    core.getAgentKycDocument.mockRejectedValueOnce(
      new CoreProblemError(404, "KYC_DOCUMENT_NOT_FOUND"),
    );
    const missing = await app.inject(`/portal/kyc/v1/documents/${documentId}`);
    expect([missing.statusCode, missing.json().code]).toEqual([404, "KYC_DOCUMENT_NOT_FOUND"]);
  });

  it("serves partner records and documents to distributors only", async () => {
    const denied = await setup();
    for (const url of [
      `/portal/kyc/v1/partners/${partnerId}/record`,
      `/portal/kyc/v1/partners/${partnerId}/documents/${documentId}`,
    ]) {
      const response = await app.inject(url);
      expect([response.statusCode, response.json().code]).toEqual([403, "KYC_PARTNER_NOT_ALLOWED"]);
    }
    expect(denied.core.getPartnerKycRecord).not.toHaveBeenCalled();
    expect(denied.core.getPartnerKycDocument).not.toHaveBeenCalled();
    await app.close();
    const allowed = await setup({ role: "distributor" });
    expect((await app.inject(`/portal/kyc/v1/partners/${partnerId}/record`)).statusCode).toBe(200);
    const document = await app.inject(
      `/portal/kyc/v1/partners/${partnerId}/documents/${documentId}`,
    );
    expect(document.statusCode).toBe(200);
    expect(allowed.core.getPartnerKycDocument).toHaveBeenCalledWith(
      agentId,
      partnerId,
      documentId,
      expect.anything(),
    );
    allowed.core.getPartnerKycRecord.mockRejectedValueOnce(
      new CoreProblemError(403, "KYC_PARTNER_NOT_ALLOWED"),
    );
    expect((await app.inject(`/portal/kyc/v1/partners/${partnerId}/record`)).statusCode).toBe(403);
    allowed.core.getPartnerKycRecord.mockRejectedValueOnce(
      new CoreProblemError(404, "KYC_RECORD_NOT_FOUND"),
    );
    const missingPartner = await app.inject(`/portal/kyc/v1/partners/${partnerId}/record`);
    expect([missingPartner.statusCode, missingPartner.json().code]).toEqual([
      404,
      "KYC_RECORD_NOT_FOUND",
    ]);
    allowed.core.getAgentKycRecord.mockRejectedValueOnce(
      new CoreProblemError(404, "KYC_RECORD_NOT_FOUND"),
    );
    const missingOwn = await app.inject("/portal/kyc/v1/record");
    expect([missingOwn.statusCode, missingOwn.json().code]).toEqual([404, "KYC_RECORD_NOT_FOUND"]);
    expect((await app.inject("/portal/kyc/v1/partners/not-a-uuid/record")).statusCode).toBe(422);
  });
});
