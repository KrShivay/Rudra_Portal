import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { coreOperations } from "../src/core/contract/paths.js";
import {
  onboardingApplicationSchema,
  onboardingCreateRekycSchema,
  onboardingCreateSchema,
  onboardingRegisterDocumentSchema,
  onboardingUpdateSectionSchema,
  onboardingWalletSchema,
} from "../src/core/contract/onboarding.js";
import { CoreOutcomeUnknownError } from "../src/core/contract/client.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { newApplication } from "../src/core/simulator/onboarding.js";
import { testConfig } from "./helpers.js";

const applicant = onboardingCreateSchema.parse({
  clientRef: randomUUID(),
  mobile: "9999000001",
  pan: "ABCDE0123A",
  agentType: "agent",
  locale: "hi",
});

describe("Core onboarding contract", () => {
  it("registers 25 operations and requires idempotency on every mutation", () => {
    const operations = Object.values(coreOperations).filter(({ path }) =>
      path.startsWith("/v1/onboarding/"),
    );
    expect(operations).toHaveLength(25);
    for (const operation of operations) {
      expect("requiresIdempotencyKey" in operation).toBe(operation.method !== "GET");
      expect(operation.responses).toHaveProperty("422");
      if (operation.method !== "GET") expect(operation.responses).toHaveProperty("409");
    }
  });

  it("validates creation, correction targets and the reserved signed document type", () => {
    expect(onboardingCreateSchema.safeParse({ ...applicant, pan: "abcde0123A" }).success).toBe(
      false,
    );
    expect(onboardingCreateSchema.safeParse({ ...applicant, agentType: "merchant" }).success).toBe(
      false,
    );
    const correction = { kind: "document", key: "bank_proof", reasonCode: "DOCUMENT_UNREADABLE" };
    expect(
      onboardingCreateRekycSchema.safeParse({
        clientRef: randomUUID(),
        sourceReviewId: "kr_example",
        corrections: [correction, correction],
      }).success,
    ).toBe(false);
    expect(
      onboardingRegisterDocumentSchema.safeParse({
        clientRef: randomUUID(),
        expectedVersion: 1,
        contentType: "application/pdf",
        sizeBytes: 1,
        contentBase64: "AA==",
        sha256: "a".repeat(64),
        type: "signed_agreement",
      }).success,
    ).toBe(false);
  });

  it("rejects unsafe hosted URLs and inconsistent identity results", () => {
    const pending = {
      attemptId: randomUUID(),
      status: "pending",
      identity: null,
      failureCode: null,
    };
    for (const redirectUrl of [
      "http://onboarding.example/wallet",
      "https://user@onboarding.example/wallet",
    ])
      expect(onboardingWalletSchema.safeParse({ ...pending, redirectUrl }).success).toBe(false);
    expect(
      onboardingWalletSchema.safeParse({
        ...pending,
        redirectUrl: "https://onboarding.example/wallet",
        status: "success",
      }).success,
    ).toBe(false);
  });

  it("accepts a full GSTIN on input and requires a masked GSTIN in application responses", () => {
    const full = "29ABCDE0123A1Z0";
    const masked = "29XXXXXX123A1Z0";
    const business = { name: "Fictional Retail", category: "Retail", gstin: full };
    const draft = newApplication(applicant).app;
    const gstinCheck = { gstin: masked, status: "inactive", legalName: business.name };
    const response = {
      ...draft,
      sections: { business: { ...business, gstin: masked } },
      gstinCheck,
    };

    expect(
      onboardingUpdateSectionSchema.safeParse({
        clientRef: randomUUID(),
        expectedVersion: 1,
        section: "business",
        data: business,
      }).success,
    ).toBe(true);
    expect(onboardingApplicationSchema.safeParse(response).success).toBe(true);
    expect(
      onboardingApplicationSchema.safeParse({ ...response, sections: { business } }).success,
    ).toBe(false);
    expect(
      onboardingApplicationSchema.safeParse({
        ...response,
        gstinCheck: { ...gstinCheck, gstin: full },
      }).success,
    ).toBe(false);
  });

  it("forwards request and idempotency headers and reads 201 and 200 creation responses", async () => {
    const draft = onboardingApplicationSchema.parse(newApplication(applicant).app);
    const rekycBody = {
      clientRef: randomUUID(),
      sourceReviewId: "kr_example",
      corrections: [
        {
          kind: "section" as const,
          key: "declarations" as const,
          reasonCode: "INFORMATION_MISMATCH" as const,
        },
      ],
    };
    const rekycDraft = {
      ...draft,
      sourceReviewId: rekycBody.sourceReviewId,
      corrections: rekycBody.corrections,
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(draft, { status: 201 }))
      .mockResolvedValueOnce(Response.json(draft, { status: 200 }))
      .mockResolvedValueOnce(Response.json(rekycDraft, { status: 201 }))
      .mockResolvedValueOnce(Response.json(rekycDraft, { status: 200 }));
    const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
    try {
      await expect(
        core.createOnboardingApplication(applicant, { requestId: "onboarding-create" }),
      ).resolves.toEqual(draft);
      await expect(
        core.createOnboardingApplication(applicant, { requestId: "onboarding-replay" }),
      ).resolves.toEqual(draft);
      await expect(
        core.createRekycApplication(rekycBody, { requestId: "rekyc-create" }),
      ).resolves.toEqual(rekycDraft);
      await expect(
        core.createRekycApplication(rekycBody, { requestId: "rekyc-replay" }),
      ).resolves.toEqual(rekycDraft);
      const [url, init] = fetcher.mock.calls[0]!;
      expect(new URL(String(url)).pathname).toBe("/v1/onboarding/applications");
      expect(init).toMatchObject({
        method: "POST",
        headers: { "idempotency-key": applicant.clientRef, "x-request-id": "onboarding-create" },
        body: JSON.stringify(applicant),
      });
    } finally {
      await core.close();
    }
  });

  it("enforces the deployment origin allowlist on standalone and embedded redirects", async () => {
    const draft = newApplication(applicant).app;
    const wallet = {
      attemptId: randomUUID(),
      status: "pending",
      identity: null,
      failureCode: null,
      redirectUrl: "https://wallet.example:8443/session",
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => Response.json(wallet))
      .mockImplementationOnce(async () =>
        Response.json({
          ...draft,
          wallet: { ...wallet, redirectUrl: "https://wallet.example/session" },
        }),
      );
    const core = createHttpCoreClient(
      { ...testConfig(), ONBOARDING_REDIRECT_ORIGINS: ["https://wallet.example:8443"] },
      { fetch: fetcher },
    );
    try {
      await expect(
        core.getOnboardingWallet(draft.applicationId, wallet.attemptId, {
          requestId: "onboarding-wallet",
        }),
      ).resolves.toEqual(wallet);
      await expect(
        core.getOnboardingApplication(draft.applicationId, { requestId: "onboarding-app" }),
      ).rejects.toBeInstanceOf(CoreOutcomeUnknownError);
    } finally {
      await core.close();
    }
  });

  it("accepts HTTPS hosted redirects with an empty production origin list", async () => {
    const draft = newApplication(applicant).app;
    const wallet = {
      attemptId: randomUUID(),
      status: "pending",
      identity: null,
      failureCode: null,
      redirectUrl: "https://wallet.example/session",
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => Response.json(wallet))
      .mockImplementationOnce(async () =>
        Response.json({ ...wallet, redirectUrl: "http://wallet.example/session" }),
      );
    const core = createHttpCoreClient(
      { ...testConfig(), DEPLOY_ENV: "production", ONBOARDING_REDIRECT_ORIGINS: [] },
      { fetch: fetcher },
    );
    const getWallet = () =>
      core.getOnboardingWallet(draft.applicationId, wallet.attemptId, { requestId: "wallet" });
    try {
      await expect(getWallet()).resolves.toEqual(wallet);
      await expect(getWallet()).rejects.toBeInstanceOf(CoreOutcomeUnknownError);
    } finally {
      await core.close();
    }
  });

  it("validates the registered simulator routes before touching storage", async () => {
    const app = await buildSimulator(
      simulatorConfigSchema.parse({
        NODE_ENV: "test",
        SIM_DATABASE_URL: "postgres://unused@127.0.0.1/unused",
        LOG_LEVEL: "silent",
      }),
    );
    try {
      const url = "/v1/onboarding/applications";
      for (const headers of [
        { "x-request-id": "onboarding-invalid", "idempotency-key": randomUUID() },
        { "idempotency-key": applicant.clientRef },
      ]) {
        const response = await app.inject({ method: "POST", url, headers, payload: applicant });
        expect(response.statusCode).toBe(422);
        expect(response.json()).toMatchObject({ code: "VALIDATION_ERROR" });
      }
      const response = await app.inject("/v1/onboarding/lookups/pincodes/560001");
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ state: "Karnataka", tehsils: ["Cedar", "Juniper"] });
    } finally {
      await app.close();
    }
  });
});
