import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { registerProfileRoutes } from "../src/modules/profile/routes.js";
import { slipSignatures } from "../src/modules/credit/types.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { sessionCookie } from "../src/platform/session.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";

const base = "/portal/profile/v1/me/profile";
const headers = { cookie: `${sessionCookie}=fixture-agent` };
const pdf = Buffer.concat([slipSignatures["application/pdf"], Buffer.from("1.4\n%%EOF")]);
const emptyIibf = {
  status: "not_uploaded",
  contentType: null,
  size: null,
  uploadedAt: null,
  reviewReason: null,
};
let app: FastifyInstance;

async function fixture() {
  const repository = {
    details: vi.fn(async () => ({
      ownerName: "Fixture",
      mobileLast4: "0400",
      businessName: null,
      email: null,
      address: null,
      updatedAt: null,
    })),
    postalOffices: vi.fn(async (pin: string) =>
      pin === "110001"
        ? [{ postOffice: "Connaught Place", district: "New Delhi", state: "Delhi" }]
        : [],
    ),
    saveDetails: vi.fn(async () => {}),
    iibf: vi.fn(async () => emptyIibf),
    saveIibf: vi.fn(async () => {}),
    iibfFile: vi.fn(async () => ({ contentType: "application/pdf" as const, data: pdf })),
    referralCode: vi.fn(async () => "K7M2Q9XD"),
    referrals: vi.fn(async () => ({ total: 0, hasMore: false, items: [] })),
    terms: vi.fn(async () => []),
    acceptTerms: vi.fn(async () => {}),
  };
  const redis = { eval: vi.fn(async () => 1), ttl: vi.fn(async () => 500) };
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  await app.register(
    (api) =>
      registerProfileRoutes(api, {
        redis,
        repository: repository as never,
        current: async (id) => {
          if (!id)
            throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
              reason: "TEST_SESSION_EXPIRED",
            });
          return { session: { agentId: id } };
        },
      }),
    { prefix: "/portal/profile/v1" },
  );
  return { repository, redis };
}

afterEach(() => app.close());

it("requires a session on every profile route", async () => {
  const { repository } = await fixture();
  for (const [method, url] of [
    ["GET", "/details"],
    ["PUT", "/details"],
    ["GET", "/postal/110001"],
    ["GET", "/iibf"],
    ["GET", "/iibf/file"],
    ["POST", "/iibf"],
    ["GET", "/referrals"],
    ["GET", "/terms"],
    ["POST", "/terms"],
  ] as const) {
    const result = await app.inject({
      method,
      url: `${base}${url}`,
      payload: method === "POST" ? pdf : {},
    });
    expect([url, result.statusCode]).toEqual([url, 401]);
  }
  expect(repository.details).not.toHaveBeenCalled();
  expect(repository.referralCode).not.toHaveBeenCalled();
});

it("sets no-store, rejects unknown body fields and caps the rate of detail edits", async () => {
  const { repository, redis } = await fixture();
  const payload = {
    businessName: "Fixture Traders",
    email: "agent@example.test",
    line1: "12 Market Road",
    pinCode: "110001",
    postOffice: "Connaught Place",
  };
  const put = (body: object) =>
    app.inject({ method: "PUT", url: `${base}/details`, headers, payload: body });
  const saved = await put(payload);
  expect(saved.statusCode).toBe(200);
  expect(saved.headers["cache-control"]).toBe("no-store");
  expect(repository.saveDetails).toHaveBeenCalledWith(
    "fixture-agent",
    { ...payload, line2: null },
    { requestId: expect.any(String), ip: expect.any(String) },
  );
  expect((await put({ ...payload, district: "Forged" })).statusCode).toBe(422);
  expect((await put({ ...payload, pinCode: "012345" })).statusCode).toBe(422);
  expect((await put({ ...payload, email: "not-an-email" })).statusCode).toBe(422);
  redis.eval.mockResolvedValueOnce(11);
  const limited = await put(payload);
  expect(limited.statusCode).toBe(429);
  expect(limited.headers["retry-after"]).toBe("500");
  expect(redis.eval).toHaveBeenLastCalledWith(
    expect.any(String),
    1,
    "rl:profile:details:fixture-agent",
    600,
  );
});

it("answers postal lookups from the directory only", async () => {
  await fixture();
  const found = await app.inject({ url: `${base}/postal/110001`, headers });
  expect(found.json()).toMatchObject({ pinCode: "110001", offices: [{ district: "New Delhi" }] });
  expect((await app.inject({ url: `${base}/postal/999999`, headers })).statusCode).toBe(404);
  expect((await app.inject({ url: `${base}/postal/abc`, headers })).statusCode).toBe(422);
});

it("checks upload type, size and magic bytes before storing", async () => {
  const { repository } = await fixture();
  const post = (type: string, body: Buffer) =>
    app.inject({
      method: "POST",
      url: `${base}/iibf`,
      headers: { ...headers, "content-type": type },
      payload: body,
    });
  expect((await post("text/plain", pdf)).statusCode).toBe(415);
  expect((await post("application/pdf", Buffer.from("<html>"))).statusCode).toBe(422);
  expect((await post("image/png", pdf)).statusCode).toBe(422);
  expect((await post("application/pdf", Buffer.alloc(1_048_577, 0x25))).statusCode).toBe(413);
  expect(repository.saveIibf).not.toHaveBeenCalled();
  const accepted = await post("application/pdf", pdf);
  expect(accepted.statusCode).toBe(201);
  expect(repository.saveIibf).toHaveBeenCalledWith(
    "fixture-agent",
    "application/pdf",
    pdf,
    expect.any(Object),
  );
});

it("serves the certificate as an attachment with nosniff and no URL secrets", async () => {
  await fixture();
  const result = await app.inject({ url: `${base}/iibf/file`, headers });
  expect(result.statusCode).toBe(200);
  expect(result.headers).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": 'attachment; filename="iibf-certificate.pdf"',
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "cache-control": "no-store",
  });
  expect(result.rawPayload.equals(pdf)).toBe(true);
});

it("validates the terms body and records the acceptance", async () => {
  const { repository } = await fixture();
  const post = (payload: object) =>
    app.inject({ method: "POST", url: `${base}/terms`, headers, payload });
  expect((await post({ document: "other", version: "1" })).statusCode).toBe(422);
  expect((await post({ document: "terms", version: "2026-11", agentId: "x" })).statusCode).toBe(
    422,
  );
  expect((await post({ document: "terms", version: "2026-11" })).statusCode).toBe(200);
  expect(repository.acceptTerms).toHaveBeenCalledWith(
    "fixture-agent",
    { document: "terms", version: "2026-11" },
    expect.any(Object),
  );
});
