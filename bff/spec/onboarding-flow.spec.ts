import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { KycReviewDetail } from "../src/core/contract/kyc.js";
import type { OnboardingApplication } from "../src/core/contract/onboarding.js";
import { newApplication } from "../src/core/simulator/onboarding.js";
import {
  applicationStatus,
  correctionsFromReview,
  flow,
  hostedAttemptView,
  hostedReturnUrl,
  hostedUrl,
  validateHostedReturnUrl,
} from "../src/modules/onboarding/flow.js";
import { defaultHostedProviders } from "../src/platform/hosted-providers.js";
import { scopedClientRef } from "../src/modules/onboarding/core.js";
import { maxDobIsoKolkata, sectionBody } from "../src/modules/onboarding/schemas.js";
import { validateSectionWithConfig } from "../src/modules/onboarding/config-validation.js";
import { defaultOnboardingConfig } from "../src/modules/onboarding/default-config.js";
import { testConfig } from "./helpers.js";

const fresh = (agentType: "agent" | "distributor" = "agent"): OnboardingApplication =>
  newApplication({
    clientRef: randomUUID(),
    mobile: "9999000001",
    pan: "ABCDE0123A",
    agentType,
    locale: "en",
  }).app as OnboardingApplication;

describe("hosted redirect allowlist, return URLs and flag precedence", () => {
  const base = testConfig();
  const allow = (value: string, overrides: Partial<typeof base> = {}) =>
    hostedUrl({ ...base, ...overrides }, value);
  it("accepts the fixture origin outside production and nothing else", () => {
    expect(allow("https://onboarding.example/s/1")).toContain("onboarding.example");
    expect(() => allow("https://evil.example/s/1")).toThrow(/origin is unavailable/);
    expect(() => allow("http://onboarding.example/s/1")).toThrow();
    expect(() => allow("https://user:pass@onboarding.example/s/1")).toThrow();
    expect(() => allow("not a url")).toThrow();
  });
  it("limits to the configured exact origins", () => {
    const config = {
      HOSTED_PROVIDERS: {
        ...base.HOSTED_PROVIDERS,
        aadhaarWallet: {
          ...base.HOSTED_PROVIDERS.aadhaarWallet,
          allowedOrigins: ["https://wallet.partner.example"],
        },
      },
    };
    expect(allow("https://wallet.partner.example/s", config)).toBeTruthy();
    expect(() => allow("https://onboarding.example/s", config)).toThrow();
    expect(() => allow("https://wallet.partner.example.evil.example/s", config)).toThrow();
    expect(() => allow("https://wallet.partner.example:8443/s", config)).toThrow();
  });
  it("denies all origins when allowedOrigins is empty, even in production", () => {
    const config = {
      DEPLOY_ENV: "production" as const,
      HOSTED_PROVIDERS: defaultHostedProviders("production"),
    };
    expect(() => allow("https://hosted.partner.example/s", config)).toThrow(
      /origin is unavailable/,
    );
    expect(() => allow("http://hosted.partner.example/s", config)).toThrow(/origin is unavailable/);
  });
  it("builds BFF-controlled returnUrls and rejects foreign origins or mismatched paths", () => {
    const prod = {
      ...base,
      DEPLOY_ENV: "production" as const,
      PORTAL_ORIGIN: "https://portal.example.test",
      HOSTED_PROVIDERS: defaultHostedProviders("production"),
    };
    expect(hostedReturnUrl(prod, "aadhaarWallet")).toBe(
      "https://portal.example.test/onboarding/return/wallet",
    );
    expect(hostedReturnUrl(prod, "esign")).toBe(
      "https://portal.example.test/onboarding/return/esign",
    );
    expect(() =>
      validateHostedReturnUrl(
        prod,
        "aadhaarWallet",
        "https://evil.example/onboarding/return/wallet",
      ),
    ).toThrow(/return origin/i);
    expect(() =>
      validateHostedReturnUrl(prod, "aadhaarWallet", "https://portal.example.test/other"),
    ).toThrow(/return origin/i);
    expect(() =>
      validateHostedReturnUrl(
        prod,
        "aadhaarWallet",
        "http://portal.example.test/onboarding/return/wallet",
      ),
    ).toThrow(/return origin/i);
    expect(() =>
      validateHostedReturnUrl(
        prod,
        "aadhaarWallet",
        "https://portal.example.test/onboarding/return/wallet#frag",
      ),
    ).toThrow(/return origin/i);
  });
  it("computes openInBrowser as Core flag OR registry flag and forwards allowedOrigins", () => {
    const attempt = {
      attemptId: randomUUID(),
      redirectUrl: "https://onboarding.example/_sim/onboarding/hosted/wallet/1",
    };
    expect(hostedAttemptView(base, "aadhaarWallet", attempt)).toMatchObject({
      openInBrowser: false,
      allowedOrigins: ["https://onboarding.example"],
      returnUrl: "https://portal.example.test/onboarding/return/wallet",
    });
    expect(
      hostedAttemptView(base, "aadhaarWallet", { ...attempt, openInBrowser: true }).openInBrowser,
    ).toBe(true);
    const registryBrowser = {
      ...base,
      HOSTED_PROVIDERS: {
        ...base.HOSTED_PROVIDERS,
        aadhaarWallet: { ...base.HOSTED_PROVIDERS.aadhaarWallet, openInBrowser: true },
      },
    };
    expect(
      hostedAttemptView(registryBrowser, "aadhaarWallet", { ...attempt, openInBrowser: false })
        .openInBrowser,
    ).toBe(true);
  });
});

describe("approved flow", () => {
  it("starts at email and lists distributor-only documents", () => {
    const state = flow(fresh(), null);
    expect(state).toMatchObject({
      currentStep: "email",
      allowedNextSteps: ["email"],
      readyToSubmit: false,
    });
    expect(state.requiredDocumentTypes).toEqual([
      "pan_card",
      "shop_photo",
      "selfie_with_store",
      "bank_proof",
    ]);
    expect(state.editableSections).toEqual([]);
    expect(flow(fresh("distributor"), null).requiredDocumentTypes).toContain("business_proof");
    expect(flow(fresh(), "a@b.example")).toMatchObject({ currentStep: "pan", canCheckPan: true });
  });
  it("freezes everything once submitted and maps the review outcome", () => {
    const submitted = {
      ...fresh(),
      status: "submitted" as const,
      reviewId: "r".repeat(8),
      reviewStatus: "pending" as const,
    };
    const state = flow(submitted, "a@b.example");
    expect(state).toMatchObject({
      currentStep: "submitted",
      allowedNextSteps: [],
      editableSections: [],
      allowedDocumentTypes: [],
    });
    expect(applicationStatus(submitted, true)).toMatchObject({
      status: "submitted",
      signInReady: false,
    });
    const approved = { ...submitted, reviewStatus: "approved" as const };
    expect(applicationStatus(approved)).toMatchObject({ status: "approved", signInReady: false });
    expect(applicationStatus(approved, true).signInReady).toBe(true);
    expect(applicationStatus({ ...approved, sourceReviewId: "kr_source" }, true).signInReady).toBe(
      false,
    );
    expect(
      applicationStatus({ ...submitted, reviewStatus: "rejected" }, true, {
        outcome: "rejected",
        reasonCode: "INFORMATION_MISMATCH",
        remark: "Private review remark",
        actorRef: "staff_17",
        decidedAt: new Date().toISOString(),
        version: 2,
        documents: [
          { documentId: "doc_bank", outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" },
        ],
      }),
    ).toEqual({
      applicationId: submitted.applicationId,
      reviewId: submitted.reviewId,
      status: "rejected",
      signInReady: false,
      rejectionReasons: [
        { code: "INFORMATION_MISMATCH" },
        { code: "DOCUMENT_UNREADABLE", documentId: "doc_bank" },
      ],
    });
  });
});

describe("re-KYC corrections", () => {
  const uploadedAt = "2026-11-23T00:00:00.000Z";
  const priorAgreement = {
    documentId: "doc_prior_agreement",
    type: "signed_agreement" as const,
    label: "Signed agreement",
    contentType: "application/pdf" as const,
    sizeBytes: 1024,
    uploadedAt,
    sha256: "a".repeat(64),
    reviewStatus: "uploaded" as const,
  };
  const bankProof = {
    ...priorAgreement,
    documentId: "doc_replacement_bank",
    type: "bank_proof" as const,
    label: "Bank proof",
  };
  const correction = (): OnboardingApplication => ({
    ...fresh(),
    sourceReviewId: "kr_staff",
    corrections: [{ kind: "document", key: "bank_proof", reasonCode: "DOCUMENT_UNREADABLE" }],
  });

  it("submits after the correction when the source carries an agreement without separate consent metadata", () => {
    const draft = { ...correction(), documents: [priorAgreement] };
    expect(flow(draft, null)).toMatchObject({
      currentStep: "corrections",
      readyForReview: false,
      readyToSubmit: false,
    });

    const corrected = { ...draft, documents: [priorAgreement, bankProof] };
    expect(flow(corrected, null)).toMatchObject({
      currentStep: "submit",
      allowedNextSteps: ["submit"],
      readyToSubmit: true,
    });
  });

  it("requires review and fresh eSign when no signed agreement is on file", () => {
    const corrected = { ...correction(), documents: [bankProof] };
    expect(flow(corrected, null)).toMatchObject({
      currentStep: "review",
      readyForReview: true,
      readyToSubmit: false,
    });

    const consented = {
      ...corrected,
      agreementConsent: { termsVersion: "2026-11", acceptedAt: uploadedAt },
    };
    expect(flow(consented, null)).toMatchObject({ currentStep: "esign", readyToSubmit: false });

    const signedDocument = { ...priorAgreement, documentId: "doc_new_agreement" };
    const signed: OnboardingApplication = {
      ...consented,
      documents: [bankProof, signedDocument],
      esign: {
        attemptId: randomUUID(),
        redirectUrl: "https://onboarding.example/sign",
        status: "success",
        failureCode: null,
        signedDocument,
      },
    };
    expect(flow(signed, null)).toMatchObject({ currentStep: "submit", readyToSubmit: true });
  });

  const review = (overrides: Partial<KycReviewDetail>): KycReviewDetail =>
    ({
      documents: [],
      captured: [],
      decisionHistory: [],
      ...overrides,
    }) as unknown as KycReviewDetail;
  it("derives targets from rejected documents and rejects reviews without any", () => {
    const corrections = correctionsFromReview(
      review({
        documents: [
          {
            documentId: "d1",
            type: "bank_proof",
            status: "rejected",
            reasonCode: "KYC_DOCUMENT_MISMATCH",
          },
          { documentId: "d2", type: "pan_card", status: "accepted", reasonCode: null },
        ] as never,
      }),
    );
    expect(corrections).toEqual([
      { kind: "document", key: "bank_proof", reasonCode: "KYC_DOCUMENT_MISMATCH" },
      { kind: "section", key: "bank", reasonCode: "KYC_DOCUMENT_MISMATCH" },
    ]);
    const fieldCorrections = correctionsFromReview(
      review({
        documents: [
          {
            documentId: "d1",
            type: "bank_proof",
            status: "rejected",
            reasonCode: "OTHER",
            field: "bank.ifsc",
          },
        ] as never,
        decisionHistory: [
          {
            outcome: "rejected",
            reasonCode: "OTHER",
            field: "personal.dob",
            remark: "Verify IFSC and DOB",
            actorRef: "staff_1",
            decidedAt: "2026-11-27T00:00:00.000Z",
            version: 2,
            documents: [],
          },
        ] as never,
      }),
    );
    expect(fieldCorrections).toEqual([
      {
        kind: "document",
        key: "bank_proof",
        reasonCode: "OTHER",
        field: "bank.ifsc",
        remark: "Verify IFSC and DOB",
      },
      {
        kind: "section",
        key: "bank",
        field: "bank.ifsc",
        reasonCode: "OTHER",
        remark: "Verify IFSC and DOB",
      },
      {
        kind: "section",
        key: "personal",
        field: "personal.dob",
        reasonCode: "OTHER",
        remark: "Verify IFSC and DOB",
      },
    ]);
    expect(() => correctionsFromReview(review({}))).toThrow(/unavailable/);
  });

  it("carries reasonLabel (with EN fallback) and per-document remark, and handles new catalogue codes", () => {
    const correctionsHi = correctionsFromReview(
      review({
        documents: [
          {
            documentId: "d1",
            type: "pan_card",
            status: "rejected",
            reasonCode: "BLURRY_CORNER",
            reasonLabel: { en: "Corner is blurry", hi: "कोना धुंधला है" },
            remark: "Re-upload full card",
          },
          {
            documentId: "d2",
            type: "bank_proof",
            status: "rejected",
            reasonCode: "OTHER",
            reasonLabel: { en: "Other", hi: "" },
            remark: "Own doc remark wins",
          },
        ] as never,
        decisionHistory: [
          {
            outcome: "rejected",
            reasonCode: null,
            remark: "Case level remark",
            actorRef: "staff_1",
            decidedAt: "2026-11-27T00:00:00.000Z",
            version: 2,
            documents: [],
          },
        ] as never,
      }),
      "hi",
    );
    expect(correctionsHi).toEqual([
      {
        kind: "document",
        key: "pan_card",
        reasonCode: "BLURRY_CORNER",
        reasonLabel: "कोना धुंधला है",
        remark: "Re-upload full card",
      },
      {
        kind: "document",
        key: "bank_proof",
        reasonCode: "OTHER",
        reasonLabel: "Other",
        remark: "Own doc remark wins",
      },
    ]);

    const singleSectionNewCode = correctionsFromReview(
      review({
        captured: [{ key: "personal", title: "Personal", fields: [] }] as never,
        decisionHistory: [
          {
            outcome: "rejected",
            reasonCode: "CUSTOM_CASE_CODE",
            reasonLabel: { en: "Custom case issue", hi: "कस्टम समस्या" },
            remark: "Fix details",
            actorRef: "staff_1",
            decidedAt: "2026-11-27T00:00:00.000Z",
            version: 2,
            documents: [],
          },
        ] as never,
      }),
      "en",
    );
    expect(singleSectionNewCode).toEqual([
      {
        kind: "section",
        key: "personal",
        reasonCode: "CUSTOM_CASE_CODE",
        reasonLabel: "Custom case issue",
      },
    ]);
  });
});

describe("client references", () => {
  it("stay inside the application namespace and are stable", () => {
    const key = randomUUID();
    const one = scopedClientRef("app-1", key);
    expect(one).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(scopedClientRef("app-1", key.toUpperCase())).toBe(one);
    expect(scopedClientRef("app-2", key)).not.toBe(one);
  });
});

describe("personal section validation (OB-07, OB-08)", () => {
  it("computes the 18+ cutoff in Asia/Kolkata including leap-day clamping", () => {
    // 2026-12-03T18:35:00Z is 2026-12-04 00:05 IST
    expect(maxDobIsoKolkata(new Date("2026-12-03T18:35:00Z"))).toBe("2008-12-04");
    // 2026-12-03T18:25:00Z is 2026-12-03 23:55 IST
    expect(maxDobIsoKolkata(new Date("2026-12-03T18:25:00Z"))).toBe("2008-12-03");
    // Leap day 2024-02-29 minus 18 years clamps to 2006-02-28
    expect(maxDobIsoKolkata(new Date("2024-02-29T10:00:00Z"))).toBe("2006-02-28");
  });

  it("rejects under-18 DOB and missing education with defaultOnboardingConfig", () => {
    const valid = {
      name: "Sample Agent",
      dob: maxDobIsoKolkata(),
      email: "agent@example.test",
      education: "Graduate",
    };
    expect(() =>
      validateSectionWithConfig("personal", valid, defaultOnboardingConfig),
    ).not.toThrow();
    expect(sectionBody.safeParse({ expectedVersion: 1, data: valid }).success).toBe(true);

    const under18 = { ...valid, dob: "2020-01-01" };
    expect(() => validateSectionWithConfig("personal", under18, defaultOnboardingConfig)).toThrow(
      /The request does not match the expected schema/,
    );
    try {
      validateSectionWithConfig("personal", under18, defaultOnboardingConfig);
    } catch (err) {
      expect((err as { extras?: { fieldErrors?: unknown } }).extras?.fieldErrors).toEqual({
        "data.dob": { key: "FIELD_MIN_AGE", params: { min: 18 } },
      });
    }

    const noEducation = { name: "Sample Agent", dob: "1990-01-01", email: "agent@example.test" };
    expect(() =>
      validateSectionWithConfig("personal", noEducation, defaultOnboardingConfig),
    ).toThrow(/The request does not match the expected schema/);
  });
});
