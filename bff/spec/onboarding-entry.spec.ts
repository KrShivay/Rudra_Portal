import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoreProblemError, type CoreClient } from "../src/core/contract/client.js";
import type { OnboardingApplication } from "../src/core/contract/onboarding.js";
import { createOnboardingAuth } from "../src/modules/onboarding/auth.js";
import type { OnboardingRepository } from "../src/modules/onboarding/repository.js";
import { registerOnboardingRoutes } from "../src/modules/onboarding/routes.js";
import { mapError } from "../src/platform/errors.js";
import { createKeyring } from "../src/platform/keyring.js";
import { testConfig } from "./helpers.js";

vi.mock("../src/modules/auth/otp.js", () => ({
  createOtpStore: () => {
    const issued = new Map<string, { binding: string; payload: string }>();
    return {
      async issue(binding: string, payload: string) {
        const id = randomUUID();
        issued.set(id, { binding, payload });
        return { id, code: "123456", expiresIn: 300, resendIn: 30, sendsLeft: 2 };
      },
      async consume(id: string, _code: string, binding: string) {
        const otp = issued.get(id);
        issued.delete(id);
        return otp?.binding === binding ? otp.payload : null;
      },
    };
  },
}));

describe("unified onboarding entry", () => {
  const config = testConfig();
  const mobile = "9999100001";
  const pan = "ABCDE0123A";
  const agentId = randomUUID();
  const reviewId = "review_0001";
  const submittedAt = "2026-12-03T08:00:00.000Z";
  let server: ReturnType<typeof Fastify> | undefined;
  afterEach(async () => {
    await server?.close();
  });

  async function setup(
    scenario:
      | "new"
      | "draft"
      | "submitted"
      | "submitted-no-review"
      | "rejected"
      | "registered"
      | "bound-pan"
      | "agent-pan",
  ) {
    const draft: OnboardingApplication = {
      applicationId: randomUUID(),
      agentId,
      mobile,
      panMasked: "XXXXXX123A",
      agentType: "agent",
      locale: "en",
      version: 1,
      status: "draft",
      sourceReviewId: null,
      reviewId: null,
      reviewStatus: null,
      corrections: [],
      correctedSections: [],
      sections: {},
      documents: [],
      panCheck: null,
      aadhaarOtp: null,
      aadhaar: null,
      wallet: null,
      gstinCheck: null,
      bankCheck: null,
      bankOcr: null,
      agreementConsent: null,
      agreement: null,
      esign: null,
    };
    const application: OnboardingApplication =
      scenario === "submitted" || scenario === "submitted-no-review" || scenario === "rejected"
        ? {
            ...draft,
            status: "submitted",
            reviewId: scenario === "submitted-no-review" ? null : reviewId,
            reviewStatus: scenario === "rejected" ? "rejected" : "pending",
          }
        : draft;
    const binding = {
      scope: `mobile:${mobile}`,
      clientRef: randomUUID(),
      applicationId: draft.applicationId,
      panHash: null,
      pendingEnc: null,
      verifiedEmailEnc: null,
    };
    const correction = {
      kind: "document",
      key: "bank_proof",
      reasonCode: "DOCUMENT_UNREADABLE",
    } as const;
    const review = {
      reviewId,
      agentId,
      agentMobile: mobile,
      agentPanMasked: "XXXXXX123A",
      agentName: "Sample Agent",
      submittedAt,
      status: scenario === "rejected" ? "rejected" : "pending",
      decidedAt: null,
      version: 1,
      documentCount: 0,
    };
    const records = new Map();
    if (["draft", "submitted", "submitted-no-review", "rejected"].includes(scenario)) {
      records.set(binding.scope, binding);
    }
    const repository = {
      get: vi.fn(async (scope: string) => records.get(scope)),
      findByPanHashes: vi.fn(async () =>
        scenario === "bound-pan" ? { ...binding, scope: "mobile:9999100002" } : undefined,
      ),
      reserve: vi.fn(async (scope: string, pendingEnc: string, panHash?: string) => {
        if (!records.has(scope)) {
          records.set(scope, { ...binding, scope, pendingEnc, panHash, applicationId: null });
        }
        return records.get(scope);
      }),
      attach: vi.fn(async (scope: string, applicationId: string) => {
        Object.assign(records.get(scope), { applicationId, pendingEnc: null });
      }),
      email: vi.fn(async () => null),
      recordRequestContext: vi.fn(async () => {}),
    } as unknown as OnboardingRepository;
    const readApp = vi.fn(async () => application);
    const create = vi.fn(async ({ agentType }: Pick<OnboardingApplication, "agentType">) => ({
      ...draft,
      agentType,
    }));
    const createRekyc = vi.fn(async () => ({
      ...draft,
      applicationId: randomUUID(),
      sourceReviewId: reviewId,
      corrections: [correction],
    }));
    const writeSection = vi.fn();
    const core = {
      getOnboardingApplication: readApp,
      createOnboardingApplication: create,
      createRekycApplication: createRekyc,
      updateOnboardingSection: writeSection,
      listKycReviews: async () => ({
        items: scenario === "registered" || scenario === "submitted-no-review" ? [] : [review],
        nextCursor: null,
      }),
      getKycReview: async () => ({
        ...review,
        decisionHistory: [],
        documents: [{ type: "bank_proof", status: "rejected", reasonCode: "DOCUMENT_UNREADABLE" }],
      }),
      lookupAgent: vi.fn(async () => {
        if (scenario === "agent-pan") return { agentId, mobile: "9999100002" };
        throw new CoreProblemError(404, "NOT_FOUND");
      }),
    };
    const values = new Map<string, string>();
    const redis = {
      set: async (key: string, value: string) => values.set(key, value),
      get: async (key: string) => values.get(key),
      del: async (key: string) => values.delete(key),
      eval: async (script: string, _count: number, key: string) =>
        script.startsWith("-- onboarding-token-touch") ? values.get(key) : 1,
    } as unknown as Redis;
    const send = vi.fn(async () => {});
    const sender = { available: () => true, send };
    const auth = createOnboardingAuth(
      config,
      redis,
      repository,
      core as unknown as CoreClient,
      sender,
      sender,
      async () => (scenario === "registered" ? { id: agentId } : null),
    );
    const app = Fastify();
    server = app;
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      return reply.code(problem.status).send(problem);
    });
    await app.register(
      (api) =>
        registerOnboardingRoutes(api, {
          config,
          redis,
          repository,
          auth,
          core: core as unknown as CoreClient,
          keyring: createKeyring(config),
          audit: async () => {},
        }),
      { prefix: "/sdk/onboarding/v1" },
    );
    return { app, core, create, createRekyc, readApp, repository, send, writeSection, draft };
  }

  async function start(app: ReturnType<typeof Fastify>, agentType?: string) {
    const response = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/sessions",
      payload: { mobile, pan, locale: "en", agentType },
    });
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  }

  function verify(app: ReturnType<typeof Fastify>, sessionId: string) {
    return app.inject({
      method: "POST",
      url: `/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`,
      payload: { otp: "123456" },
    });
  }

  it("returns an entry token for a new applicant and only creates on account type selection", async () => {
    const { app, create, core, repository, send } = await setup("new");
    const challenge = await start(app, "obsolete-value");
    expect(send).toHaveBeenCalledWith(mobile, "123456", challenge.challengeId);
    expect(repository.get).not.toHaveBeenCalled();
    expect(core.lookupAgent).not.toHaveBeenCalled();
    const verified = await verify(app, challenge.sessionId);
    expect(verified.statusCode, verified.body).toBe(200);
    expect(verified.json()).toMatchObject({ state: "new", accessToken: expect.any(String) });
    expect(verified.json()).not.toHaveProperty("application");
    expect(create).not.toHaveBeenCalled();
    const headers = { authorization: `Bearer ${verified.json().accessToken}` };
    expect((await app.inject({ url: "/sdk/onboarding/v1/application", headers })).statusCode).toBe(
      401,
    );
    const created = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/application",
      headers,
      payload: { agentType: "distributor" },
    });
    expect(created.statusCode, created.body).toBe(200);
    expect(created.json().application).toMatchObject({
      agentType: "distributor",
      currentStep: "email",
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ mobile, pan, agentType: "distributor" }),
      expect.anything(),
    );
  });

  it.each(["draft", "registered"] as const)("returns %s only after OTP", async (scenario) => {
    const { app, draft, readApp } = await setup(scenario);
    const challenge = await start(app);
    expect(Object.keys(challenge).sort()).toEqual([
      "challengeId",
      "expiresIn",
      "policy",
      "resendIn",
      "sendsLeft",
      "sessionId",
    ]);
    expect(readApp).not.toHaveBeenCalled();
    const verified = await verify(app, challenge.sessionId);
    expect(verified.statusCode, verified.body).toBe(200);
    if (scenario === "draft") {
      expect(verified.json()).toMatchObject({
        state: "draft",
        application: { applicationId: draft.applicationId },
      });
    } else {
      expect(verified.json()).toEqual({ state: "registered", policy: { blockMockLocation: true } });
    }
  });

  it("returns the submitted date and reference and refuses section writes", async () => {
    const { app, draft, writeSection } = await setup("submitted");
    const verified = await verify(app, (await start(app)).sessionId);
    expect(verified.statusCode, verified.body).toBe(200);
    expect(verified.json()).toMatchObject({
      state: "submitted",
      reference: draft.applicationId,
      submittedAt,
    });
    expect(verified.json()).not.toHaveProperty("application");
    const write = await app.inject({
      method: "PUT",
      url: "/sdk/onboarding/v1/application/sections/address",
      headers: {
        authorization: `Bearer ${verified.json().accessToken}`,
        "idempotency-key": randomUUID(),
      },
      payload: {
        expectedVersion: 1,
        data: {
          line1: "Sample Road",
          pincode: "560001",
          state: "Karnataka",
          district: "Sample",
          tehsil: "Sample",
        },
      },
    });
    expect([write.statusCode, write.json().code]).toEqual([409, "ONBOARDING_STEP_UNAVAILABLE"]);
    expect(writeSection).not.toHaveBeenCalled();
  });

  it("opens the existing correction flow for the latest rejected review", async () => {
    const { app, createRekyc } = await setup("rejected");
    const verified = await verify(app, (await start(app)).sessionId);
    expect(verified.statusCode, verified.body).toBe(200);
    expect(verified.json()).toMatchObject({
      state: "rejected",
      application: { sourceReviewId: reviewId, currentStep: "corrections" },
    });
    expect(createRekyc).toHaveBeenCalledWith(
      expect.objectContaining({ sourceReviewId: reviewId }),
      expect.anything(),
    );
  });

  it.each(["bound-pan", "agent-pan"] as const)(
    "reports generic PAN conflict after OTP for %s",
    async (scenario) => {
      const { app, create, send } = await setup(scenario);
      const challenge = await start(app);
      expect(send).toHaveBeenCalledWith(mobile, "123456", challenge.challengeId);
      const verified = await verify(app, challenge.sessionId);
      expect(verified.statusCode).toBe(403);
      expect(verified.json()).toMatchObject({
        code: "ONBOARDING_PAN_IN_USE",
        title: "Forbidden",
        detail: "This PAN is already in use. Contact support.",
      });
      expect(verified.body).not.toContain("9999100002");
      expect(verified.body).not.toContain("applicationId");
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("returns submitted with applicationId when the KYC review is not visible yet", async () => {
    const { app, draft } = await setup("submitted-no-review");
    const verified = await verify(app, (await start(app)).sessionId);
    expect(verified.statusCode, verified.body).toBe(200);
    expect(verified.json()).toMatchObject({
      state: "submitted",
      reference: draft.applicationId,
    });
    expect(verified.json()).not.toHaveProperty("submittedAt");
    expect(verified.json()).not.toHaveProperty("application");
  });

  it("revokes the entry token after creating an application while the new token works", async () => {
    const { app } = await setup("new");
    const verified = await verify(app, (await start(app)).sessionId);
    expect(verified.statusCode, verified.body).toBe(200);
    const entryToken = verified.json().accessToken as string;
    const created = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/application",
      headers: { authorization: `Bearer ${entryToken}` },
      payload: { agentType: "agent" },
    });
    expect(created.statusCode, created.body).toBe(200);
    const appToken = created.json().accessToken as string;
    const retryOld = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/application",
      headers: { authorization: `Bearer ${entryToken}` },
      payload: { agentType: "agent" },
    });
    expect(retryOld.statusCode).toBe(401);
    const readWithNew = await app.inject({
      method: "GET",
      url: "/sdk/onboarding/v1/application",
      headers: { authorization: `Bearer ${appToken}` },
    });
    expect(readWithNew.statusCode, readWithNew.body).toBe(200);
  });
});
