import { createHash, randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { KycReviewDetail } from "../src/core/contract/kyc.js";
import {
  onboardingApplicationSchema,
  type OnboardingApplication,
} from "../src/core/contract/onboarding.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { kycTestAadhaar } from "../src/core/simulator/kyc.js";
import { samplePdf, samplePng } from "../src/core/simulator/kyc-record.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);
const base = "/v1/onboarding/applications";
const applicant = { mobile: "9999000001", pan: "ABCDE0123A", agentType: "agent", locale: "en" };
const person = { name: "Ravi Fictional", dob: "1990-01-01", email: "ravi@example.test" };
const address = {
  line1: "1 Fictional Lane",
  pincode: "560001",
  state: "Karnataka",
  district: "Fictional East",
  tehsil: "Cedar",
};
const account = { accountNumber: "120000004561", ifsc: "FICT0000001", holderName: person.name };
const goodAadhaar = "234567890124";
const ref = () => randomUUID();
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const pdf = samplePdf("Fictional evidence");
const png = samplePng([40, 80, 120]);

describe.skipIf(!docker)("onboarding simulator", () => {
  let container: StartedPostgreSqlContainer;
  let store: SimulatorStore;
  let app: Awaited<ReturnType<typeof buildSimulator>>;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    const config = simulatorConfigSchema.parse({
      NODE_ENV: "test",
      SIM_DATABASE_URL: url,
      LOG_LEVEL: "silent",
    });
    store = createSimulatorStore(config);
    app = await buildSimulator(config, { store });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  beforeEach(async () => {
    expect(
      (await app.inject({ method: "POST", url: simulatorControlPaths.reset })).statusCode,
    ).toBe(204);
  });

  const post = <T extends { clientRef: string }>(
    url: string,
    payload: T,
    method: "POST" | "PUT" = "POST",
  ) =>
    app.inject({
      method,
      url,
      payload,
      headers: { "idempotency-key": payload.clientRef, "x-request-id": "spec-onboarding" },
    });
  const path = ({ applicationId }: OnboardingApplication) => `${base}/${applicationId}`;
  const create = async (overrides = {}) => {
    const response = await post(base, { ...applicant, ...overrides, clientRef: ref() });
    expect(response.statusCode, response.body).toBe(201);
    return onboardingApplicationSchema.parse(response.json());
  };
  const get = async (draft: OnboardingApplication) => {
    const response = await app.inject(path(draft));
    expect(response.statusCode, response.body).toBe(200);
    return onboardingApplicationSchema.parse(response.json());
  };
  const write = async (draft: OnboardingApplication, step: string, data = {}, status = 200) => {
    const response = await post(
      `${path(draft)}/${step}`,
      {
        ...data,
        clientRef: ref(),
        expectedVersion: draft.version,
      },
      step === "sections" ? "PUT" : "POST",
    );
    expect(response.statusCode, response.body).toBe(status);
    return response.json();
  };
  const change = async (...args: Parameters<typeof write>) =>
    onboardingApplicationSchema.parse(await write(...args));
  const upload = (
    draft: OnboardingApplication,
    type: string,
    bytes = pdf,
    contentType = "application/pdf",
  ) =>
    change(draft, "documents", {
      type,
      contentType,
      sizeBytes: bytes.length,
      contentBase64: bytes.toString("base64"),
      sha256: sha(bytes),
    });
  const poll = async (draft: OnboardingApplication, step: string, attemptId: string) => {
    const url = `${path(draft)}/${step}/${attemptId}`;
    await store.sql`update onboarding_attempts set ready_at=now() + interval '1 minute' where attempt_id=${attemptId}`;
    const pending = await app.inject(url);
    expect(pending.statusCode, pending.body).toBe(200);
    expect(pending.json().status).toBe("pending");
    // Advance the simulator's persisted partner deadline without adding sleeps to the suite.
    await store.sql`update onboarding_attempts set ready_at=now() - interval '1 second' where attempt_id=${attemptId}`;
    const responses = await Promise.all([app.inject(url), app.inject(url)]);
    for (const response of responses) expect(response.statusCode, response.body).toBe(200);
    expect(responses[0]!.json()).toEqual(responses[1]!.json());
    const updated = await get(draft);
    expect(updated.version).toBe(draft.version + 1);
    return updated;
  };
  const verifyAadhaar = async (draft: OnboardingApplication) => {
    const started = await change(draft, "aadhaar-otp", { aadhaar: goodAadhaar, consent: true });
    return change(started, "aadhaar-otp/verify", {
      sessionRef: started.aadhaarOtp!.sessionRef,
      otp: "123456",
    });
  };

  const ready = async (
    draft: OnboardingApplication,
    options: { accountNumber?: string; verify?: boolean } = {},
  ) => {
    for (const [section, data] of Object.entries({
      personal: person,
      address,
      declarations: { politicallyExposed: false, selfDeclared: true },
      business: { name: "Fictional Retail", category: "Retail", gstin: "29ABCDE0123A1Z0" },
    }))
      draft = await change(draft, "sections", { section, data });
    draft = await change(draft, "pan-check", { name: person.name });
    if (options.verify !== false) draft = await verifyAadhaar(draft);
    draft = await upload(draft, "pan_card");
    draft = await upload(draft, "shop_photo", png, "image/png");
    draft = await upload(draft, "selfie_with_store", png, "image/png");
    draft = await upload(draft, "bank_proof");
    return change(draft, "bank-checks", {
      ...account,
      accountNumber: options.accountNumber ?? account.accountNumber,
    });
  };

  const agreement = async (draft: OnboardingApplication) => {
    draft = await change(draft, "agreement-consent", { termsVersion: "2026-11", consent: true });
    expect(draft.agreementConsent).toMatchObject({
      termsVersion: "2026-11",
      acceptedAt: expect.any(String),
    });
    return change(draft, "agreement");
  };

  const sign = async (draft: OnboardingApplication) => {
    const started = await change(draft, "esign");
    return poll(started, "esign", started.esign!.attemptId);
  };

  const review = async (reviewId: string) => {
    const response = await app.inject(`/v1/kyc/reviews/${reviewId}`);
    expect(response.statusCode, response.body).toBe(200);
    return response.json<KycReviewDetail>();
  };

  it("creates, reads, serializes competing writes, replays keys and resets selected fixtures", async () => {
    const payload = { ...applicant, clientRef: ref() };
    const created = await Promise.all([post(base, payload), post(base, payload)]);
    expect(created.map(({ statusCode }) => statusCode).sort()).toEqual([200, 201]);
    const draft = onboardingApplicationSchema.parse(created[0]!.json());
    expect(created[1]!.json()).toEqual(draft);
    expect((await post(base, payload)).statusCode).toBe(200);
    expect(await get(draft)).toEqual(draft);
    const changed = await post(base, { ...payload, locale: "hi" });
    expect(changed.statusCode).toBe(409);
    expect(changed.json().code).toBe("IDEMPOTENCY_CONFLICT");
    expect((await post(base, { ...payload, clientRef: ref() })).statusCode).toBe(409);

    const updates = await Promise.all(
      ["First", "Second"].map((name) =>
        post(
          `${path(draft)}/sections`,
          {
            clientRef: ref(),
            expectedVersion: draft.version,
            section: "personal",
            data: { ...person, name },
          },
          "PUT",
        ),
      ),
    );
    expect(updates.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(updates.find(({ statusCode }) => statusCode === 409)!.json().code).toBe(
      "ONBOARDING_VERSION_MISMATCH",
    );
    expect(
      (
        await app.inject({
          method: "POST",
          url: simulatorControlPaths.fixturesReset,
          payload: { agentIds: [draft.agentId] },
        })
      ).statusCode,
    ).toBe(204);
    expect((await app.inject(path(draft))).statusCode).toBe(404);
    expect((await post(base, payload)).json().applicationId).not.toBe(draft.applicationId);
  });

  it("handles PAN declaration, inactive PAN, Aadhaar OTP resends, invalid guesses and verification", async () => {
    let draft = await create({ pan: "ABCDE0123M" });
    draft = await change(draft, "pan-check", { name: person.name });
    expect(draft.panCheck).toMatchObject({ status: "active", nameMatch: "mismatch" });
    await write(draft, "pan-declaration", { name: "Other Fictional", consent: true }, 422);
    draft = await change(draft, "pan-declaration", { name: person.name, consent: true });
    expect(draft.panCheck!.declaration).toMatchObject({
      name: person.name,
      acceptedAt: expect.any(String),
    });
    let inactive = await create({ mobile: "9999000002", pan: "ABCDE0123F" });
    inactive = await change(inactive, "pan-check", { name: person.name });
    expect(inactive.panCheck).toMatchObject({ status: "inactive", nameMatch: "unavailable" });
    await write(inactive, "pan-declaration", { name: person.name, consent: true }, 409);

    await write(draft, "aadhaar-otp", { aadhaar: kycTestAadhaar.notFound, consent: true }, 422);
    await write(draft, "aadhaar-otp", { aadhaar: kycTestAadhaar.bankDownOtp, consent: true }, 503);
    draft = await change(draft, "aadhaar-otp", { aadhaar: goodAadhaar, consent: true });
    const sessionRef = draft.aadhaarOtp!.sessionRef;
    await write(draft, "aadhaar-otp/resend", { sessionRef }, 429);
    const wrong = { clientRef: ref(), expectedVersion: draft.version, sessionRef, otp: "000000" };
    for (let index = 0; index < 4; index++)
      expect((await post(`${path(draft)}/aadhaar-otp/verify`, wrong)).json().code).toBe(
        "KYC_OTP_INVALID",
      );
    await store.sql`update onboarding_applications set state=jsonb_set(state, '{app,aadhaarOtp,resendAvailableAt}', '"2000-01-01T00:00:00.000Z"')
      where application_id=${draft.applicationId}`;
    draft = await change(draft, "aadhaar-otp/resend", { sessionRef });
    expect(draft.aadhaarOtp!.sendsLeft).toBe(1);
    await write(draft, "aadhaar-otp/verify", { sessionRef: ref(), otp: "123456" }, 404);
    draft = await change(draft, "aadhaar-otp/verify", { sessionRef, otp: "123456" });
    expect(draft.aadhaar).toMatchObject({
      aadhaarMasked: "XXXXXXXX0124",
      name: person.name,
      address,
      photoPresent: true,
    });
    expect(draft.aadhaarOtp).toBeNull();
    const [persisted] =
      await store.sql`select state from onboarding_applications where application_id=${draft.applicationId}`;
    expect(JSON.stringify(persisted)).not.toContain(goodAadhaar);
  });

  it("resolves hosted wallet outcomes and checks postal, GSTIN and bank lookups", async () => {
    for (const [index, ending, status] of [
      [1, "A", "success"],
      [2, "W", "failed"],
      [3, "X", "cancelled"],
    ] as const) {
      let draft = await create({ mobile: `999900000${index}`, pan: `ABCDE0123${ending}` });
      draft = await change(draft, "wallet", {
        consent: true,
        returnUrl: "https://portal.example.test/onboarding/return/wallet",
      });
      expect(new URL(draft.wallet!.redirectUrl).origin).toBe("https://onboarding.example");
      await write(draft, "wallet", { consent: true }, 409);
      draft = await poll(draft, "wallet", draft.wallet!.attemptId);
      expect(draft.wallet!.status).toBe(status);
      expect(draft.aadhaar).toEqual(draft.wallet!.identity);
    }
    // Hosted simulator page serves HTML and redirects to returnUrl on POST submission.
    await app.inject({
      method: "POST",
      url: "/_sim/onboarding/hosted-mode",
      payload: { kind: "wallet", openInBrowser: true, remaining: 1 },
    });
    let hostedDraft = await create({ mobile: "9999000009", pan: "ABCDE0123A" });
    hostedDraft = await change(hostedDraft, "wallet", {
      consent: true,
      returnUrl: "https://portal.example.test/onboarding/return/wallet",
    });
    expect(hostedDraft.wallet!.openInBrowser).toBe(true);
    const page = await app.inject(new URL(hostedDraft.wallet!.redirectUrl).pathname);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("Identity Wallet Verification");
    const submitted = await app.inject({
      method: "POST",
      url: `${new URL(hostedDraft.wallet!.redirectUrl).pathname}?outcome=success`,
    });
    expect(submitted.statusCode).toBe(303);
    const location = new URL(submitted.headers.location as string);
    expect(location.origin + location.pathname).toBe(
      "https://portal.example.test/onboarding/return/wallet",
    );
    expect(location.searchParams.get("attemptId")).toBe(hostedDraft.wallet!.attemptId);
    expect(location.searchParams.get("outcome")).toBe("success");
    const resolved = await app.inject(
      `/v1/onboarding/applications/${hostedDraft.applicationId}/wallet/${hostedDraft.wallet!.attemptId}`,
    );
    expect(resolved.json().status).toBe("success");
    for (const [url, statusCode] of [
      ["/lookups/pincodes/560001", 200],
      ["/lookups/pincodes/777777", 404],
      ["/lookups/pincodes/0", 422],
      ["/lookups/ifsc/FICT0000001", 200],
      ["/lookups/ifsc/FICT0000099", 404],
    ] as const)
      expect((await app.inject(`/v1/onboarding${url}`)).statusCode).toBe(statusCode);
    let draft = await create({ mobile: "9999000004" });
    await write(draft, "gstin-check", {}, 422);
    for (const [last, status] of [
      ["5", "active"],
      ["0", "inactive"],
    ]) {
      draft = await change(draft, "sections", {
        section: "business",
        data: { name: "Fictional Retail", category: "Retail", gstin: `29ABCDE0123A1Z${last}` },
      });
      draft = await change(draft, "gstin-check");
      const gstin = `29XXXXXX123A1Z${last}`;
      expect(draft.gstinCheck).toMatchObject({
        gstin,
        status,
        legalName: "Fictional Retail Services",
      });
      expect((await get(draft)).sections.business?.gstin).toBe(gstin);
    }
  });

  it("verifies upload bytes, extracts OCR and resolves penny drop with per-attempt mismatch consent", async () => {
    let draft = await create();
    for (const patch of [
      { sha256: "a".repeat(64) },
      { sizeBytes: 1 },
      { contentType: "image/png" },
    ])
      await write(
        draft,
        "documents",
        {
          type: "bank_proof",
          sizeBytes: pdf.length,
          contentType: "application/pdf",
          sha256: sha(pdf),
          contentBase64: pdf.toString("base64"),
          ...patch,
        },
        422,
      );
    let ordinaryOcr = pdf;
    for (let index = 1; sha(ordinaryOcr).endsWith("f"); index++)
      ordinaryOcr = samplePdf(`Fictional evidence ${index}`);
    draft = await upload(draft, "bank_proof", ordinaryOcr);
    const documentId = draft.documents[0]!.documentId;
    draft = await change(draft, "bank-ocr", { documentId });
    expect(draft.bankOcr).toMatchObject({ status: "success", fields: account });
    let unreadable = samplePdf("Fictional 0");
    for (let index = 1; !sha(unreadable).endsWith("f"); index++)
      unreadable = samplePdf(`Fictional ${index}`);
    draft = await upload(draft, "bank_proof", unreadable);
    expect(draft.bankOcr).toBeNull();
    await write(draft, "bank-ocr", { documentId }, 404);
    draft = await change(draft, "bank-ocr", { documentId: draft.documents[0]!.documentId });
    expect(draft.bankOcr).toMatchObject({ status: "failed", fields: null });
    await write(draft, "bank-checks", { ...account, ifsc: "FICT0000099" }, 422);

    for (const [ending, status] of [
      ["2", "success"],
      ["3", "failed"],
      ["5", "success"],
    ]) {
      draft = await change(draft, "bank-checks", {
        ...account,
        accountNumber: `12000000456${ending}`,
      });
      draft = await poll(draft, "bank-checks", draft.bankCheck!.attemptId);
      expect(draft.bankCheck!.status).toBe(status);
    }
    expect(draft.bankCheck).toMatchObject({
      nameMatch: "mismatch",
      score: 45,
      returnedName: "Asha Fictional",
    });
    await write(draft, "bank-mismatch-consent", { attemptId: ref(), consent: true }, 409);
    const attemptId = draft.bankCheck!.attemptId;
    draft = await change(draft, "bank-mismatch-consent", { attemptId, consent: true });
    expect(draft.bankCheck!.mismatchAcceptedAt).toEqual(expect.any(String));
    const result = await app.inject(`${path(draft)}/bank-checks/${attemptId}`);
    expect(result.json()).toEqual(draft.bankCheck);
    draft = await change(draft, "bank-checks", account);
    expect(draft.bankCheck).toMatchObject({
      status: "success",
      nameMatch: "match",
      mismatchAcceptedAt: null,
    });
  });

  it("gates submit and eSign for a distributor, retries cancellation and creates a pending review with verified files", async () => {
    let draft = await create({ mobile: "9999000008", agentType: "distributor" });
    expect(await write(draft, "submit", {}, 422)).toMatchObject({ code: "ONBOARDING_INCOMPLETE" });
    await write(draft, "agreement", {}, 409);
    await write(draft, "esign", {}, 409);
    draft = await ready(draft, { accountNumber: "120000004564" });
    expect(
      (await write(draft, "agreement-consent", { termsVersion: "2026-11", consent: true }, 422))
        .required,
    ).toEqual(["document:business_proof", "bank_check"]);
    draft = await change(draft, "bank-mismatch-consent", {
      attemptId: draft.bankCheck!.attemptId,
      consent: true,
    });
    draft = await upload(draft, "business_proof");
    draft = await change(draft, "gstin-check");
    expect(draft.gstinCheck!.status).toBe("inactive");
    draft = await agreement(draft);
    const agreementRead = await app.inject(
      `${path(draft)}/agreement/${draft.agreement!.documentId}`,
    );
    expect(agreementRead.statusCode, agreementRead.body).toBe(200);
    expect(sha(Buffer.from(agreementRead.json().contentBase64, "base64"))).toBe(
      draft.agreement!.sha256,
    );
    draft = await sign(draft);
    expect(draft.esign!.status).toBe("cancelled");
    expect((await write(draft, "submit", {}, 422)).required).toEqual(["signed_agreement"]);
    draft = await sign(draft);
    expect(draft.esign!.status).toBe("success");
    const submit = { expectedVersion: draft.version, clientRef: ref() };
    const first = await post(`${path(draft)}/submit`, submit);
    expect(first.statusCode, first.body).toBe(200);
    expect((await post(`${path(draft)}/submit`, submit)).json()).toEqual(first.json());
    draft = onboardingApplicationSchema.parse(first.json());
    expect(draft).toMatchObject({ status: "submitted", reviewStatus: "pending" });
    await write(draft, "submit", {}, 409);
    const detail = await review(draft.reviewId!);
    expect(detail).toMatchObject({ agentId: draft.agentId, status: "pending", documentCount: 6 });
    const signedId = draft.esign!.signedDocument!.documentId;
    const signed = await app.inject(`/v1/kyc/reviews/${draft.reviewId}/documents/${signedId}`);
    expect(signed.statusCode, signed.body).toBe(200);
    expect(sha(Buffer.from(signed.json().contentBase64, "base64"))).toBe(
      draft.esign!.signedDocument!.sha256,
    );
    expect(JSON.stringify(detail)).not.toContain(applicant.pan);
    expect(detail.captured.find(({ key }) => key === "business")?.fields).toContainEqual({
      key: "gstin",
      label: "GSTIN",
      value: "29XXXXXX123A1Z0",
      masked: true,
    });
  });

  it("gates corrections, restarts a failed eSign and creates new reviews after rejection and approval", async () => {
    let draft = await ready(await create({ mobile: "9999000007" }));
    draft = await agreement(draft);
    draft = await sign(draft);
    expect(draft.esign!.status).toBe("failed");
    draft = await sign(draft);
    draft = await change(draft, "submit");
    const source = await review(draft.reviewId!);
    const sourceReviewId = draft.reviewId!;
    // Model a source timestamp ahead of the submitter's clock. Review ordering must
    // still put the newly submitted correction after its source.
    await store.sql`update kyc_reviews set submitted_at=clock_timestamp() + interval '1 minute'
      where review_id=${sourceReviewId}`;
    const createCorrection = (id: string, corrections: object[]) =>
      post(`${base}/rekyc`, { clientRef: ref(), sourceReviewId: id, corrections });
    const correction = { kind: "document", key: "bank_proof", reasonCode: "DOCUMENT_UNREADABLE" };
    const pendingSource = await createCorrection(sourceReviewId, [correction]);
    expect(pendingSource.statusCode, pendingSource.body).toBe(409);
    expect(pendingSource.json()).toMatchObject({
      code: "ONBOARDING_STATE_CONFLICT",
      reason: "SIM_REKYC_SOURCE_PENDING",
    });
    const decide = (
      detail: {
        reviewId: string;
        version: number;
        documents: { documentId: string; type: string }[];
      },
      outcome: string,
    ) =>
      post(`/v1/kyc/reviews/${detail.reviewId}/decision`, {
        clientRef: ref(),
        expectedVersion: detail.version,
        actorRef: "officer_1",
        outcome,
        remark: "Reviewed fictional evidence",
        documents: detail.documents.map(({ documentId, type }) =>
          type === "bank_proof" && outcome === "rejected"
            ? { documentId, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" }
            : { documentId, outcome: "approved" },
        ),
      });
    expect((await decide(source, "rejected")).statusCode).toBe(200);
    expect((await get(draft)).reviewStatus).toBe("rejected");
    expect(
      (await createCorrection(sourceReviewId, [{ ...correction, reasonCode: "UNKNOWN" }]))
        .statusCode,
    ).toBe(422);
    const rekycPayload = {
      clientRef: ref(),
      sourceReviewId,
      corrections: [correction],
    };
    const created = await post(`${base}/rekyc`, rekycPayload);
    expect(created.statusCode, created.body).toBe(201);
    const rekycReplay = await post(`${base}/rekyc`, rekycPayload);
    expect(rekycReplay.statusCode, rekycReplay.body).toBe(200);
    expect(rekycReplay.json()).toEqual(created.json());
    let rekyc = onboardingApplicationSchema.parse(created.json());
    expect(rekyc).toMatchObject({
      agentId: draft.agentId,
      sourceReviewId,
      corrections: [correction],
    });
    expect((await createCorrection(sourceReviewId, [correction])).statusCode).toBe(409);
    await write(rekyc, "sections", { section: "personal", data: person }, 409);
    expect((await write(rekyc, "submit", {}, 422)).required).toEqual(["document:bank_proof"]);
    rekyc = await upload(rekyc, "bank_proof", samplePdf("Replacement cheque"));
    rekyc = await change(rekyc, "submit");
    expect(rekyc.reviewId).not.toBe(sourceReviewId);
    expect(await review(sourceReviewId)).toMatchObject({ status: "rejected" });
    const second = await review(rekyc.reviewId!);
    expect(second).toMatchObject({ status: "pending", agentId: source.agentId });
    expect(Date.parse(second.submittedAt)).toBeGreaterThan(
      Date.parse((await review(sourceReviewId)).submittedAt),
    );
    expect((await decide(second, "approved")).statusCode).toBe(200);

    const approved = await createCorrection(rekyc.reviewId!, [
      { kind: "section", key: "address", reasonCode: "INFORMATION_MISMATCH" },
    ]);
    expect(approved.statusCode, approved.body).toBe(201);
    rekyc = onboardingApplicationSchema.parse(approved.json());
    expect((await write(rekyc, "submit", {}, 422)).required).toEqual(["section:address"]);
    rekyc = await change(rekyc, "sections", {
      section: "address",
      data: { ...address, line1: "2 Fictional Lane" },
    });
    rekyc = await change(rekyc, "submit");
    expect(rekyc.reviewId).not.toBe(second.reviewId);
    expect(await review(rekyc.reviewId!)).toMatchObject({ status: "pending" });
  });

  it("recovers an earlier approved agreement when the latest review has no signed file", async () => {
    const original = await change(
      await sign(await agreement(await ready(await create()))),
      "submit",
    );
    const { reviewId, agentId, mobile } = original;
    const approve = async (id: string) => {
      const detail = await review(id);
      const response = await post(`/v1/kyc/reviews/${id}/decision`, {
        clientRef: ref(),
        expectedVersion: detail.version,
        actorRef: "officer_1",
        outcome: "approved",
        remark: "Reviewed fictional files",
        documents: detail.documents.map(({ documentId }) => ({ documentId, outcome: "approved" })),
      });
      expect(response.statusCode, response.body).toBe(200);
    };
    await approve(reviewId!);
    const seeded = await app.inject({
      method: "POST",
      url: simulatorControlPaths.kycReviewSeed,
      payload: { agents: [{ agentId, mobile }] },
    });
    expect(seeded.statusCode, seeded.body).toBe(204);
    const [legacy] = await store.sql<{ review_id: string }[]>`
      update kyc_reviews set submitted_at=clock_timestamp()
      where agent_id=${agentId} and review_id<>${reviewId!} returning review_id`;
    const sourceReviewId = legacy!.review_id;
    expect((await review(sourceReviewId)).documents.map(({ type }) => type)).not.toContain(
      "signed_agreement",
    );
    await approve(sourceReviewId);

    const created = await post(`${base}/rekyc`, {
      clientRef: ref(),
      sourceReviewId,
      corrections: [{ kind: "section", key: "declarations", reasonCode: "INFORMATION_MISMATCH" }],
    });
    expect(created.statusCode, created.body).toBe(201);
    let correction = onboardingApplicationSchema.parse(created.json());
    const signed = {
      ...original.documents.find(({ type }) => type === "signed_agreement")!,
      // Inherited from an approved review, so its reviewStatus is accepted.
      reviewStatus: "accepted" as const,
    };
    expect(correction).toMatchObject({ agreementConsent: original.agreementConsent, esign: null });
    expect(correction.documents).toContainEqual(signed);
    correction = await change(correction, "sections", {
      section: "declarations",
      data: { politicallyExposed: true, selfDeclared: true },
    });
    // A draft saved before draft.23 has neither an inherited file nor its review reference.
    const old = {
      ...correction,
      agreementConsent: null,
      documents: correction.documents.filter(({ type }) => type !== "signed_agreement"),
    };
    await store.sql`update onboarding_applications
      set state=jsonb_set(state - 'agreementSourceReviewId', '{app}', ${store.sql.json(old)})
      where application_id=${correction.applicationId}`;
    expect((await get(correction)).documents).toContainEqual(signed);
    correction = await change(correction, "submit");
    expect((await review(correction.reviewId!)).documents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ documentId: signed.documentId, type: "signed_agreement" }),
      ]),
    );
  });

  it("requires fresh terms and signing when the source is a legacy draft.19 review", async () => {
    const agent = { agentId: ref(), mobile: "9999000001" };
    const seeded = await app.inject({
      method: "POST",
      url: simulatorControlPaths.kycReviewSeed,
      payload: { agents: [agent] },
    });
    expect(seeded.statusCode, seeded.body).toBe(204);
    const cases = await app.inject({
      url: "/v1/kyc/reviews",
      query: { agentMobile: agent.mobile },
    });
    const prior = await review(cases.json().items[0].reviewId);
    const finalized = await post(`/v1/kyc/reviews/${prior.reviewId}/decision`, {
      clientRef: ref(),
      expectedVersion: 1,
      actorRef: "officer_1",
      outcome: "approved",
      remark: "Reviewed fictional files",
      documents: prior.documents.map(({ documentId }: { documentId: string }) => ({
        documentId,
        outcome: "approved",
      })),
    });
    expect(finalized.statusCode, finalized.body).toBe(200);
    const created = await post(`${base}/rekyc`, {
      clientRef: ref(),
      sourceReviewId: prior.reviewId,
      corrections: [{ kind: "section", key: "declarations", reasonCode: "INFORMATION_MISMATCH" }],
    });
    expect(created.statusCode, created.body).toBe(201);
    let draft = onboardingApplicationSchema.parse(created.json());
    draft = await change(draft, "sections", {
      section: "declarations",
      data: { politicallyExposed: true, selfDeclared: true },
    });
    expect(draft.correctedSections).toEqual(["declarations"]);
    expect((await write(draft, "submit", {}, 422)).required).toEqual([
      "agreement_consent",
      "signed_agreement",
    ]);
    draft = await sign(await agreement(draft));
    draft = await change(draft, "submit");
    expect(draft.reviewId).not.toBe(prior.reviewId);
    const next = await review(draft.reviewId!);
    expect(next).toMatchObject({
      agentId: agent.agentId,
      status: "pending",
      documentCount: prior.documentCount + 1,
    });
  });
});
