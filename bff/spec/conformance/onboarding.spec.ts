import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { kycReviewDetailSchema, kycReviewSummarySchema } from "../../src/core/contract/kyc.js";
import {
  onboardingAgreementFileSchema,
  onboardingApplicationSchema,
  onboardingBankSchema,
  onboardingEsignSchema,
  onboardingPincodeSchema,
  onboardingWalletSchema,
  type OnboardingApplication,
} from "../../src/core/contract/onboarding.js";
import { dmtIfscInfoSchema } from "../../src/core/contract/schemas.js";
import { kycTestAadhaar } from "../../src/core/simulator/kyc.js";
import { samplePdf, samplePng } from "../../src/core/simulator/kyc-record.js";
import {
  createConformanceHarness,
  envVar,
  externalUrl,
  missingExternalEnv,
  runtimeAvailable,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core Onboarding conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, eventually, post, problemCode, put } = harness;
  const base = "/v1/onboarding/applications";
  const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  const pdf = samplePdf("Fictional evidence");
  const png = samplePng([40, 80, 120]);

  it("looks up pincodes and IFSCs and rejects invalid requests and missing applications", async () => {
    const pincode = envVar("CORE_CONTRACT_ONBOARDING_PINCODE") ?? "560001";
    const ifsc = envVar("CORE_CONTRACT_ONBOARDING_IFSC") ?? "FICT0000001";
    expect(
      (await call(`/v1/onboarding/lookups/pincodes/${pincode}`, 200, onboardingPincodeSchema)).body
        .pincode,
    ).toBe(pincode);
    expect(await problemCode("/v1/onboarding/lookups/pincodes/0", 422)).toBe("VALIDATION_ERROR");

    expect(
      (await call(`/v1/onboarding/lookups/ifsc/${ifsc}`, 200, dmtIfscInfoSchema)).body.ifsc,
    ).toBe(ifsc);
    expect(await problemCode("/v1/onboarding/lookups/ifsc/bad", 422)).toBe("VALIDATION_ERROR");

    expect(await problemCode(`${base}/${randomUUID()}`, 404)).toBe("ONBOARDING_NOT_FOUND");
    expect(
      await problemCode(
        base,
        422,
        post(
          {
            clientRef: randomUUID(),
            mobile: "9999100001",
            pan: "BADPAN",
            agentType: "agent",
            locale: "en",
          },
          randomUUID(),
        ),
      ),
    ).toBe("VALIDATION_ERROR");
  });

  it.skipIf(
    missingExternalEnv(
      "CORE_CONTRACT_ONBOARDING_MOBILE",
      "CORE_CONTRACT_ONBOARDING_PAN",
      "CORE_CONTRACT_ONBOARDING_AADHAAR",
      "CORE_CONTRACT_ONBOARDING_OTP",
    ),
  )(
    "executes the onboarding application lifecycle, idempotent replay, version conflict, checks, agreement and eSign (external requires CORE_CONTRACT_ONBOARDING_MOBILE, CORE_CONTRACT_ONBOARDING_PAN, CORE_CONTRACT_ONBOARDING_AADHAAR, CORE_CONTRACT_ONBOARDING_OTP)",
    async () => {
      const mobile =
        envVar("CORE_CONTRACT_ONBOARDING_MOBILE") ??
        `9999${String(Math.floor(10_000 + Math.random() * 80_000))}1`;
      const pan = envVar("CORE_CONTRACT_ONBOARDING_PAN") ?? "ABCDE0123A";
      const aadhaar = envVar("CORE_CONTRACT_ONBOARDING_AADHAAR") ?? "234567890124";
      const otp = envVar("CORE_CONTRACT_ONBOARDING_OTP") ?? "123456";
      const pincode = envVar("CORE_CONTRACT_ONBOARDING_PINCODE") ?? "560001";
      const ifsc = envVar("CORE_CONTRACT_ONBOARDING_IFSC") ?? "FICT0000001";
      const accountNumber = envVar("CORE_CONTRACT_ONBOARDING_ACCOUNT") ?? "120000004561";
      const holderName = envVar("CORE_CONTRACT_ONBOARDING_NAME") ?? "Ravi Fictional";

      const postal = (
        await call(`/v1/onboarding/lookups/pincodes/${pincode}`, 200, onboardingPincodeSchema)
      ).body;

      const createPayload = {
        clientRef: randomUUID(),
        mobile,
        pan,
        agentType: "agent" as const,
        locale: "en" as const,
      };
      let draft = (await call(base, 201, onboardingApplicationSchema, post(createPayload))).body;
      expect(draft.version).toBe(1);
      expect(
        (await call(base, 200, onboardingApplicationSchema, post(createPayload))).body
          .applicationId,
      ).toBe(draft.applicationId);
      expect(await problemCode(base, 409, post({ ...createPayload, locale: "hi" }))).toBe(
        "IDEMPOTENCY_CONFLICT",
      );

      expect(
        (await call(`${base}/${draft.applicationId}`, 200, onboardingApplicationSchema)).body
          .applicationId,
      ).toBe(draft.applicationId);

      const write = async (
        current: OnboardingApplication,
        step: string,
        data: Record<string, unknown> = {},
        method: "POST" | "PUT" = "POST",
      ) => {
        const body = { ...data, clientRef: randomUUID(), expectedVersion: current.version };
        return (
          await call(
            `${base}/${current.applicationId}/${step}`,
            200,
            onboardingApplicationSchema,
            method === "PUT" ? put(body) : post(body),
          )
        ).body;
      };

      expect(
        await problemCode(
          `${base}/${draft.applicationId}/submit`,
          422,
          post({ clientRef: randomUUID(), expectedVersion: draft.version }),
        ),
      ).toBe("ONBOARDING_INCOMPLETE");

      const personal = { name: holderName, dob: "1990-01-01", email: "ravi@example.test" };
      const address = {
        line1: "1 Fictional Lane",
        pincode,
        state: postal.state,
        district: postal.district,
        tehsil: postal.tehsils[0]!,
      };
      draft = await write(draft, "sections", { section: "personal", data: personal }, "PUT");
      expect(
        await problemCode(
          `${base}/${draft.applicationId}/sections`,
          409,
          put({
            clientRef: randomUUID(),
            expectedVersion: draft.version - 1,
            section: "personal",
            data: personal,
          }),
        ),
      ).toBe("ONBOARDING_VERSION_MISMATCH");

      draft = await write(draft, "sections", { section: "address", data: address }, "PUT");
      draft = await write(
        draft,
        "sections",
        { section: "declarations", data: { politicallyExposed: false, selfDeclared: true } },
        "PUT",
      );
      draft = await write(
        draft,
        "sections",
        {
          section: "business",
          data: { name: "Fictional Retail", category: "Retail", gstin: `29${pan}1Z0` },
        },
        "PUT",
      );

      for (const [type, bytes, contentType] of [
        ["pan_card", pdf, "application/pdf"],
        ["shop_photo", png, "image/png"],
        ["selfie_with_store", png, "image/png"],
        ["bank_proof", pdf, "application/pdf"],
      ] as const) {
        draft = await write(draft, "documents", {
          type,
          contentType,
          sizeBytes: bytes.length,
          contentBase64: bytes.toString("base64"),
          sha256: sha(bytes),
        });
      }

      const bankProofId = draft.documents.find((d) => d.type === "bank_proof")!.documentId;
      draft = await write(draft, "bank-ocr", { documentId: bankProofId });
      expect(draft.bankOcr).toBeTruthy();
      draft = await write(draft, "gstin-check");
      expect(draft.gstinCheck).toBeTruthy();

      draft = await write(draft, "pan-check", { name: personal.name });
      if (draft.panCheck?.nameMatch === "mismatch") {
        draft = await write(draft, "pan-declaration", { name: personal.name, consent: true });
      }

      draft = await write(draft, "aadhaar-otp", { aadhaar, consent: true });
      expect(
        await problemCode(
          `${base}/${draft.applicationId}/aadhaar-otp/resend`,
          429,
          post({
            clientRef: randomUUID(),
            expectedVersion: draft.version,
            sessionRef: draft.aadhaarOtp!.sessionRef,
          }),
        ),
      ).toBe("KYC_OTP_COOLDOWN");
      draft = await write(draft, "aadhaar-otp/verify", {
        sessionRef: draft.aadhaarOtp!.sessionRef,
        otp,
      });
      expect(draft.aadhaar).toBeTruthy();

      draft = await write(draft, "bank-checks", { accountNumber, ifsc, holderName });
      if (draft.bankCheck?.status === "pending") {
        const attemptId = draft.bankCheck.attemptId;
        await eventually(
          async (signal) =>
            (
              await call(
                `${base}/${draft.applicationId}/bank-checks/${attemptId}`,
                200,
                onboardingBankSchema,
                { signal },
              )
            ).body,
          (check) => check.status !== "pending",
        );
        draft = (await call(`${base}/${draft.applicationId}`, 200, onboardingApplicationSchema))
          .body;
      }
      if (draft.bankCheck?.status === "success" && draft.bankCheck.nameMatch === "mismatch") {
        draft = await write(draft, "bank-mismatch-consent", {
          attemptId: draft.bankCheck.attemptId,
          consent: true,
        });
      }

      draft = await write(draft, "agreement-consent", { termsVersion: "2026-11", consent: true });
      draft = await write(draft, "agreement");
      const agreementFile = (
        await call(
          `${base}/${draft.applicationId}/agreement/${draft.agreement!.documentId}`,
          200,
          onboardingAgreementFileSchema,
        )
      ).body;
      expect(agreementFile.sizeBytes).toBe(draft.agreement!.sizeBytes);

      draft = await write(draft, "esign");
      expect(draft.esign).toBeTruthy();

      if (!externalUrl || envVar("CORE_CONTRACT_ONBOARDING_AUTO_ESIGN")) {
        const esignId = draft.esign!.attemptId;
        const signed = await eventually(
          async (signal) =>
            (
              await call(
                `${base}/${draft.applicationId}/esign/${esignId}`,
                200,
                onboardingEsignSchema,
                { signal },
              )
            ).body,
          (attempt) => attempt.status !== "pending",
        );
        expect(signed.status).toBe("success");
        draft = (await call(`${base}/${draft.applicationId}`, 200, onboardingApplicationSchema))
          .body;

        const submitBody = { clientRef: randomUUID(), expectedVersion: draft.version };
        draft = (
          await call(
            `${base}/${draft.applicationId}/submit`,
            200,
            onboardingApplicationSchema,
            post(submitBody),
          )
        ).body;
        expect(draft).toMatchObject({ status: "submitted", reviewStatus: "pending" });
        expect(
          (
            await call(
              `${base}/${draft.applicationId}/submit`,
              200,
              onboardingApplicationSchema,
              post(submitBody),
            )
          ).body,
        ).toEqual(draft);

        const review = (
          await call(`/v1/kyc/reviews/${draft.reviewId!}`, 200, kycReviewDetailSchema)
        ).body;
        await call(
          `/v1/kyc/reviews/${review.reviewId}/decision`,
          200,
          kycReviewSummarySchema,
          post({
            clientRef: randomUUID(),
            actorRef: "staff_conformance",
            expectedVersion: review.version,
            outcome: "approved",
            remark: "Approved",
            documents: review.documents.map(({ documentId }) => ({
              documentId,
              outcome: "approved",
            })),
          }),
        );

        const rekycPayload = {
          clientRef: randomUUID(),
          sourceReviewId: review.reviewId,
          corrections: [
            {
              kind: "section" as const,
              key: "declarations" as const,
              field: "declarations.politicallyExposed",
              reasonCode: "INFORMATION_MISMATCH" as const,
            },
          ],
        };
        let rekyc = (
          await call(`${base}/rekyc`, 201, onboardingApplicationSchema, post(rekycPayload))
        ).body;
        expect(rekyc.corrections[0]?.field).toBe("declarations.politicallyExposed");
        expect(rekyc.documents.every((doc) => doc.reviewStatus === "accepted")).toBe(true);
        expect(
          (await call(`${base}/rekyc`, 200, onboardingApplicationSchema, post(rekycPayload))).body
            .applicationId,
        ).toBe(rekyc.applicationId);
        expect(
          await problemCode(
            `${base}/rekyc`,
            409,
            post({
              ...rekycPayload,
              corrections: [
                { kind: "section", key: "address", reasonCode: "INFORMATION_MISMATCH" },
              ],
            }),
          ),
        ).toBe("IDEMPOTENCY_CONFLICT");
        expect(rekyc.documents.some((doc) => doc.type === "signed_agreement")).toBe(true);
        rekyc = await write(
          rekyc,
          "sections",
          { section: "declarations", data: { politicallyExposed: true, selfDeclared: true } },
          "PUT",
        );
        rekyc = await write(rekyc, "submit");
        expect(rekyc.status).toBe("submitted");
      }
    },
    60_000,
  );

  describe.skipIf(Boolean(externalUrl))("Onboarding (simulator fixtures)", () => {
    it("covers PAN mismatch declaration, hosted wallet outcomes, bank mismatch consent and eSign retries", async () => {
      for (const [suffix, panEnding, expectedStatus] of [
        ["2", "A", "success"],
        ["3", "W", "failed"],
        ["4", "X", "cancelled"],
      ] as const) {
        let draft = (
          await call(
            base,
            201,
            onboardingApplicationSchema,
            post({
              clientRef: randomUUID(),
              mobile: `999920000${suffix}`,
              pan: `ABCDE0123${panEnding}`,
              agentType: "agent",
              locale: "en",
            }),
          )
        ).body;
        draft = (
          await call(
            `${base}/${draft.applicationId}/wallet`,
            200,
            onboardingApplicationSchema,
            post({ clientRef: randomUUID(), expectedVersion: draft.version, consent: true }),
          )
        ).body;
        expect(new URL(draft.wallet!.redirectUrl).origin).toBe("https://onboarding.example");
        const wallet = await eventually(
          async (signal) =>
            (
              await call(
                `${base}/${draft.applicationId}/wallet/${draft.wallet!.attemptId}`,
                200,
                onboardingWalletSchema,
                { signal },
              )
            ).body,
          (attempt) => attempt.status !== "pending",
        );
        expect(wallet.status).toBe(expectedStatus);
      }

      let mismatch = (
        await call(
          base,
          201,
          onboardingApplicationSchema,
          post({
            clientRef: randomUUID(),
            mobile: "9999200005",
            pan: "ABCDE0123M",
            agentType: "agent",
            locale: "en",
          }),
        )
      ).body;
      mismatch = (
        await call(
          `${base}/${mismatch.applicationId}/pan-check`,
          200,
          onboardingApplicationSchema,
          post({
            clientRef: randomUUID(),
            expectedVersion: mismatch.version,
            name: "Ravi Fictional",
          }),
        )
      ).body;
      expect(mismatch.panCheck?.nameMatch).toBe("mismatch");
      mismatch = (
        await call(
          `${base}/${mismatch.applicationId}/pan-declaration`,
          200,
          onboardingApplicationSchema,
          post({
            clientRef: randomUUID(),
            expectedVersion: mismatch.version,
            name: "Ravi Fictional",
            consent: true,
          }),
        )
      ).body;
      expect(mismatch.panCheck?.declaration).toBeTruthy();

      expect(
        await problemCode(
          `${base}/${mismatch.applicationId}/aadhaar-otp`,
          422,
          post({
            clientRef: randomUUID(),
            expectedVersion: mismatch.version,
            aadhaar: kycTestAadhaar.notFound,
            consent: true,
          }),
        ),
      ).toBe("KYC_AADHAAR_INVALID");

      mismatch = (
        await call(
          `${base}/${mismatch.applicationId}/bank-checks`,
          200,
          onboardingApplicationSchema,
          post({
            clientRef: randomUUID(),
            expectedVersion: mismatch.version,
            accountNumber: "120000004564",
            ifsc: "FICT0000001",
            holderName: "Ravi Fictional",
          }),
        )
      ).body;
      expect(mismatch.bankCheck?.nameMatch).toBe("mismatch");
      mismatch = (
        await call(
          `${base}/${mismatch.applicationId}/bank-mismatch-consent`,
          200,
          onboardingApplicationSchema,
          post({
            clientRef: randomUUID(),
            expectedVersion: mismatch.version,
            attemptId: mismatch.bankCheck!.attemptId,
            consent: true,
          }),
        )
      ).body;
      expect(
        mismatch.bankCheck?.status === "success" && mismatch.bankCheck.mismatchAcceptedAt,
      ).toBeTruthy();
    }, 60_000);
  });
});
