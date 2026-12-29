import { expect, test } from "@playwright/test";
import { geoHeaders } from "../support/geo";
import {
  baseUrl,
  fixtures,
  readOtp,
  readTemporaryPassword,
  resetFixtures,
  readCaptcha,
} from "../support/helpers";
import { Applicant, accounts, files, newMobile, person, samplePdf } from "./applicant";
import { type Review, withKycStaff } from "./kyc";

// New applicants use fresh fictional mobiles. The fixture reset also seeds the legacy review
// for the existing-agent test.
test.beforeAll(async () => {
  await resetFixtures();
});

test("re-KYC requires fresh consent and eSign for the unsigned legacy fixture", async ({
  request,
}) => {
  await withKycStaff(async ({ reviewsFor, decide }) => {
    const mobile = fixtures.firstLogin;
    const reviews = () => reviewsFor(mobile);
    await expect
      .poll(reviews, { timeout: 30_000 })
      .toEqual([expect.objectContaining({ status: "ASSIGNED" })]);
    const [source] = await reviews();
    const documents = await decide(source!, "bank_proof");
    expect(documents.map(({ type }) => type)).not.toContain("signed_agreement");

    const correction = new Applicant(request, mobile);
    await correction.signInForRekyc(source!.reviewId);
    expect(correction.state.currentStep).toBe("corrections");
    await correction.upload("bank_proof", {
      ...files.pdf,
      bytes: samplePdf("Replacement cheque for legacy review"),
    });
    expect(correction.state).toMatchObject({ currentStep: "review", readyToSubmit: false });
    expect(await correction.submit(422)).toMatchObject({
      code: "ONBOARDING_INCOMPLETE",
      required: ["review"],
    });
    await correction.agree();
    expect(correction.state).toMatchObject({ currentStep: "esign", readyToSubmit: false });
    expect(await correction.submit(422)).toMatchObject({
      code: "ONBOARDING_INCOMPLETE",
      required: ["esign"],
    });
    expect((await correction.sign()).status).toBe("success");
    expect(correction.state).toMatchObject({ currentStep: "submit", readyToSubmit: true });
    expect(await correction.submit()).toMatchObject({
      status: "submitted",
      reviewStatus: "pending",
    });
  });
});

async function fresh(
  request: import("@playwright/test").APIRequestContext,
  options: { last?: number; agentType?: "agent" | "distributor" } = {},
) {
  // The local database is never reset, so a random number may belong to an earlier run's PAN.
  for (let attempt = 1; ; attempt++) {
    const applicant = new Applicant(request, newMobile(options.last), options.agentType);
    try {
      await applicant.signIn();
      return applicant;
    } catch (error) {
      if (attempt === 5 || !String(error).includes("ONBOARDING_ENTRY_RESERVED_PAN_MISMATCH"))
        throw error;
    }
  }
}

async function completeAndSubmit(a: Applicant) {
  await a.completeSections();
  expect(a.state.currentStep).toBe("documents");
  expect(a.state.gstinCheck).toMatchObject({ status: "active" });
  expect(a.state.requiredDocumentTypes).toEqual([
    "pan_card",
    "shop_photo",
    "selfie_with_store",
    "bank_proof",
  ]);
  await a.uploadEvidence();
  await a.upload("bank_proof");
  expect(a.state.currentStep).toBe("bank");
  await a.checkBank(accounts.success);
  expect(a.state.bankCheck).toMatchObject({ status: "success", nameMatch: "match" });
  expect(a.state.currentStep).toBe("review");

  // Uploaded files round-trip from the sealed store.
  const stored = a.state.documents.find((d: { type: string }) => d.type === "shop_photo");
  const download = await a.request.fetch(
    `/sdk/onboarding/v1/application/documents/${stored.documentId}`,
    {
      headers: { authorization: `Bearer ${a.token}` },
    },
  );
  expect(download.status()).toBe(200);
  expect(Buffer.compare(await download.body(), files.png.bytes)).toBe(0);

  await a.agree();
  expect(a.state.currentStep).toBe("esign");
  const signed = await a.sign();
  expect(signed.status).toBe("success");
  expect(a.state).toMatchObject({ currentStep: "submit", readyToSubmit: true });

  const submitted = await a.submit();
  expect(submitted).toMatchObject({ status: "submitted", currentStep: "submitted" });
  const status = await a.call("GET", "/application/status");
  expect(status).toMatchObject({ applicationId: a.state.applicationId, status: "submitted" });
  expect(status.reviewId).toBeTruthy();
  // A retry after a lost response reads the committed result.
  expect((await a.submit()).status).toBe("submitted");
  return status.reviewId as string;
}

async function assignedReview(
  reviewsFor: (mobile: string) => Promise<Review[]>,
  mobile: string,
  reviewId: string,
) {
  const find = async () =>
    (await reviewsFor(mobile)).find((review) => review.reviewId === reviewId);
  await expect.poll(find, { timeout: 30_000 }).toMatchObject({ reviewId, status: "ASSIGNED" });
  return (await find())!;
}

const waitForSignIn = (a: Applicant) =>
  expect
    .poll(() => a.call("GET", "/application/status"), { timeout: 30_000 })
    .toMatchObject({ status: "approved", signInReady: true });

test("an approved applicant signs in with the SMS password and sets up both factors", async ({
  request,
}) => {
  const a = await fresh(request);
  expect(a.state).toMatchObject({ status: "draft", currentStep: "email", emailVerified: false });
  expect(a.state.mobileMasked).toBe(`XXXXXX${a.mobile.slice(-4)}`);
  const reviewId = await completeAndSubmit(a);
  let agentId: string | undefined;
  await withKycStaff(async ({ reviewsFor, decide }) => {
    const assigned = await assignedReview(reviewsFor, a.mobile, reviewId);
    agentId = assigned.agentId;
    await decide(assigned);
    await waitForSignIn(a);
  });

  const password = await readTemporaryPassword(a.state.applicationId);
  const headers = () => geoHeaders({ origin: baseUrl(), "x-requested-with": "portal" });
  const captcha = await (await request.get("/portal/auth/v1/captcha")).json();
  const login = await request.post("/portal/auth/v1/login", {
    headers: headers(),
    data: {
      mobile: a.mobile,
      password,
      captcha: { id: captcha.id, answer: await readCaptcha(captcha.id) },
    },
  });
  expect(login.status()).toBe(403);
  expect((await login.json()).code).toBe("TWO_FACTOR_REQUIRED");
  const challenge = await request.post("/portal/auth/v1/2fa/otp", { headers: headers() });
  expect(challenge.status()).toBe(200);
  const { id } = await challenge.json();
  const verify = await request.post("/portal/auth/v1/2fa/otp/verify", {
    headers: headers(),
    data: { id, code: await readOtp(id) },
  });
  expect(verify.status()).toBe(200);

  const me = async () => (await request.get("/portal/auth/v1/me", { headers: headers() })).json();
  expect(await me()).toMatchObject({
    id: agentId,
    required: ["password_change", "pin_setup", "tpin_setup"],
  });
  const post = (path: string, data: object) =>
    request.post(`/portal/auth/v1${path}`, { headers: headers(), data });
  expect((await post("/pin/setup", { pin: "246810" })).status()).toBe(403);
  expect(
    (
      await post("/password/change", {
        currentPassword: password,
        newPassword: "Monsoon-Lantern-82",
      })
    ).status(),
  ).toBe(200);
  expect((await post("/pin/setup", { pin: "246810" })).status()).toBe(200);
  expect((await post("/tpin/setup", { tpin: "135790" })).status()).toBe(200);
  expect(await me()).toMatchObject({ required: [] });
});

test("a distributor needs business proof before the bank step", async ({ request }) => {
  const a = await fresh(request, { agentType: "distributor" });
  await a.completeSections();
  await a.uploadEvidence();
  expect(a.state.requiredDocumentTypes).toContain("business_proof");
  expect(a.state.currentStep).toBe("documents");
  // Bank proof and the penny drop stay closed until the business proof is registered.
  expect(a.state.allowedDocumentTypes).not.toContain("bank_proof");
  const blocked = await a.upload("bank_proof", files.pdf, 409);
  expect(blocked.code).toBe("ONBOARDING_STEP_UNAVAILABLE");
  const bankBlocked = await a.write(
    "/bank-checks",
    { accountNumber: accounts.success, ifsc: "FICT0000001", holderName: "Ravi Fictional" },
    "POST",
    409,
  );
  expect(bankBlocked.code).toBe("ONBOARDING_STEP_UNAVAILABLE");

  await a.upload("business_proof");
  expect(a.state.allowedDocumentTypes).toContain("bank_proof");
  await a.upload("bank_proof");
  await a.checkBank(accounts.success);
  expect(a.state.currentStep).toBe("review");
});

test("a penny-drop name mismatch needs consent before review", async ({ request }) => {
  const a = await fresh(request);
  await a.completeSections();
  await a.uploadEvidence();
  await a.upload("bank_proof");
  await a.checkBank(accounts.mismatch);
  expect(a.state.bankCheck).toMatchObject({ status: "success", nameMatch: "mismatch" });
  expect(a.state.currentStep).toBe("bank_mismatch");
  const early = await a.write(
    "/agreement-consent",
    { termsVersion: "2026-11", consent: true },
    "POST",
    422,
  );
  expect(early.code).toBe("ONBOARDING_INCOMPLETE");

  await a.write("/bank-mismatch-consent", {
    attemptId: a.state.bankCheck.attemptId,
    consent: true,
  });
  expect(a.state.bankCheck.mismatchAcceptedAt).toBeTruthy();
  expect(a.state.currentStep).toBe("review");
});

test("a cancelled eSign can be retried and then submitted", async ({ request }) => {
  // Simulator mobiles ending in 8 cancel the first eSign attempt only.
  const a = await fresh(request, { last: 8 });
  await a.completeSections();
  await a.uploadEvidence();
  await a.upload("bank_proof");
  await a.checkBank(accounts.success);
  await a.agree();

  const first = await a.sign();
  expect(first).toMatchObject({ status: "cancelled", failureCode: "CANCELLED" });
  expect(a.state).toMatchObject({ currentStep: "esign", readyToSubmit: false });
  const early = await a.submit(422);
  expect(early.code).toBe("ONBOARDING_INCOMPLETE");

  const second = await a.sign();
  expect(second.status).toBe("success");
  expect(a.state.readyToSubmit).toBe(true);
  expect((await a.submit()).status).toBe("submitted");
});

test("applicant and agent credentials do not cross", async ({ request }) => {
  const a = await fresh(request);
  // An applicant token is refused outside /sdk/onboarding/v1.
  const agentRoute = await request.get("/portal/auth/v1/me", {
    headers: geoHeaders({ authorization: `Bearer ${a.token}` }),
  });
  expect(agentRoute.status()).toBe(401);
  expect((await agentRoute.json()).code).toBe("APPLICANT_TOKEN_NOT_ACCEPTED");
  // Onboarding routes accept only applicant tokens; logout revokes the token.
  for (const authorization of [undefined, "Bearer nope"]) {
    const response = await request.get("/sdk/onboarding/v1/application", {
      headers: authorization ? { authorization } : {},
    });
    expect(response.status()).toBe(401);
    expect((await response.json()).code).toBe("APPLICANT_REQUIRED");
  }
  await a.call("POST", "/logout");
  const revoked = await a.call("GET", "/application", { status: 401 });
  expect(revoked.code).toBe("APPLICANT_REQUIRED");
});

test("re-KYC replaces only rejected evidence and creates a second review", async ({ request }) => {
  await withKycStaff(async ({ reviewsFor, decide, correctProfile }) => {
    const original = await fresh(request, { last: 2 });
    const initial = await assignedReview(
      reviewsFor,
      original.mobile,
      await completeAndSubmit(original),
    );
    await decide(initial);
    await waitForSignIn(original);
    const { reviewId: sourceReviewId } = await correctProfile(initial);
    const source = await assignedReview(reviewsFor, original.mobile, sourceReviewId);
    const expectedSource = { reviewId: sourceReviewId, agentMobile: original.mobile };
    const reviews = () => reviewsFor(original.mobile);
    const sourceDocuments = await decide(source, "bank_proof");
    const signedAgreement = sourceDocuments.find(({ type }) => type === "signed_agreement");
    expect(signedAgreement).toBeDefined();

    const correction = new Applicant(request, original.mobile);
    await correction.signInForRekyc(sourceReviewId);
    const { applicationId } = correction.state;
    expect(applicationId).not.toBe(original.state.applicationId);
    expect(correction.state).toMatchObject({
      status: "draft",
      sourceReviewId,
      currentStep: "corrections",
      editableSections: [],
      allowedDocumentTypes: ["bank_proof"],
      requiredDocumentTypes: ["bank_proof"],
      corrections: [{ kind: "document", key: "bank_proof", reasonCode: "DOCUMENT_UNREADABLE" }],
    });
    const blockedSection = await correction.write(
      "/sections/personal",
      { data: { ...person, email: correction.email } },
      "PUT",
      409,
    );
    expect(blockedSection.code).toBe("ONBOARDING_STEP_UNAVAILABLE");
    expect((await correction.upload("shop_photo", files.png, 409)).code).toBe(
      "ONBOARDING_STEP_UNAVAILABLE",
    );
    expect((await correction.submit(422)).code).toBe("ONBOARDING_INCOMPLETE");

    await correction.upload("bank_proof", {
      ...files.pdf,
      bytes: samplePdf("Replacement cheque"),
    });
    expect(correction.state).toMatchObject({
      currentStep: "submit",
      readyToSubmit: true,
      esign: null,
      agreementConsent: original.state.agreementConsent,
    });
    const { documentId, type, label, contentType, sizeBytes, uploadedAt } = signedAgreement!;
    expect(correction.state.documents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ documentId, type, label, contentType, sizeBytes, uploadedAt }),
      ]),
    );
    const extraConsent = await correction.write(
      "/agreement-consent",
      { termsVersion: "2026-11", consent: true },
      "POST",
      409,
    );
    expect(extraConsent.code).toBe("ONBOARDING_STEP_UNAVAILABLE");
    const submitted = await correction.submit();
    expect(submitted).toMatchObject({
      applicationId,
      status: "submitted",
      currentStep: "submitted",
      reviewStatus: "pending",
    });
    expect(submitted.reviewId).toBeTruthy();
    expect(submitted.reviewId).not.toBe(sourceReviewId);
    expect(await correction.call("GET", "/application/status")).toMatchObject({
      applicationId,
      reviewId: submitted.reviewId,
      status: "submitted",
    });

    const expectedNew = {
      reviewId: submitted.reviewId,
      agentMobile: original.mobile,
      agentId: source.agentId,
      status: "ASSIGNED",
    };
    await expect
      .poll(reviews, { timeout: 30_000 })
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({ ...expectedSource, status: "REJECTED" }),
          expect.objectContaining(expectedNew),
        ]),
      );
    const both = await reviews();
    expect(both).toHaveLength(3);

    // A final review with all its documents approved has no corrections to reopen.
    const replacement = both.find(({ reviewId }) => reviewId === submitted.reviewId)!;
    await decide(replacement);
    expect(await correction.call("GET", "/application/status")).toMatchObject({
      status: "approved",
      signInReady: false,
    });
    const noCorrections = new Applicant(request, original.mobile);
    expect((await noCorrections.signInForRekyc(submitted.reviewId, 409)).code).toBe(
      "ONBOARDING_STEP_UNAVAILABLE",
    );
  });
});
