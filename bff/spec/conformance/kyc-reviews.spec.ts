import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  agentKycSchema,
  kycDocumentFileSchema,
  kycCorrectionResultSchema,
  kycReviewChangesPageSchema,
  kycReviewClassificationSchema,
  kycReviewDetailSchema,
  kycReviewReasonsSchema,
  kycReviewsPageSchema,
  kycReviewSummarySchema,
} from "../../src/core/contract/kyc.js";
import { simulatorControlPaths } from "../../src/core/contract/simulator-control.js";
import {
  createConformanceHarness,
  envVar,
  externalUrl,
  missingExternalEnv,
  runtimeAvailable,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core KYC reviews conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, control, editDatabase, post, problemCode, put, raw } = harness;
  const base = "/v1/kyc/reviews";
  const actorRef = envVar("CORE_CONTRACT_KYC_ACTOR_REF") ?? "staff_conformance";

  it("lists KYC review reasons, reviews and changes, and rejects invalid queries and unknown reviews", async () => {
    const reasons = (await call("/v1/kyc/reasons", 200, kycReviewReasonsSchema)).body;
    expect(reasons.items.length).toBeGreaterThan(0);

    const reviews = (await call(`${base}?limit=2`, 200, kycReviewsPageSchema)).body;
    expect(reviews.items.length).toBeLessThanOrEqual(2);
    for (const query of [
      "cursor=not-a-cursor",
      "submittedFrom=2026-01-01&submittedTo=2026-02-01",
      "agentMobile=999900",
    ]) {
      expect(await problemCode(`${base}?${query}`, 422)).toBe("VALIDATION_ERROR");
    }

    expect(await problemCode(`${base}/kr_unknown_review`, 404)).toBe("KYC_REVIEW_NOT_FOUND");
    const changes = (await call("/v1/kyc/review-changes?limit=10", 200, kycReviewChangesPageSchema))
      .body;
    expect(changes.nextCursor).toBeTruthy();
    expect(await problemCode("/v1/kyc/review-changes?after=invalid", 422)).toBe("VALIDATION_ERROR");
  });

  it.skipIf(missingExternalEnv("CORE_CONTRACT_KYC_REVIEW_ID"))(
    "reads review detail/documents, classifies, decides idempotently, emits review-changes and submits a profile correction (external requires CORE_CONTRACT_KYC_REVIEW_ID)",
    async () => {
      let reviewId = envVar("CORE_CONTRACT_KYC_REVIEW_ID");
      if (!reviewId) {
        const seeded = [
          { agentId: randomUUID(), mobile: "9999000001" },
          { agentId: randomUUID(), mobile: "9999000002" },
          { agentId: randomUUID(), mobile: "9999000003" },
        ];
        await control(simulatorControlPaths.kycReviewSeed, { agents: seeded });
        const page1 = (await call(`${base}?status=pending&limit=2`, 200, kycReviewsPageSchema))
          .body;
        expect(page1.items.length).toBe(2);
        expect(page1.nextCursor).not.toBeNull();
        const page2 = (
          await call(
            `${base}?status=pending&limit=2&cursor=${page1.nextCursor!}`,
            200,
            kycReviewsPageSchema,
          )
        ).body;
        expect(
          page2.items.some(({ reviewId: id }) => page1.items.some((p) => p.reviewId === id)),
        ).toBe(false);
        reviewId =
          [...page1.items, ...page2.items].find((item) => item.agentId === seeded[0]!.agentId)
            ?.reviewId ?? page1.items[0]!.reviewId;
      }

      const detail = (await call(`${base}/${reviewId}`, 200, kycReviewDetailSchema)).body;
      expect(detail.status).toBe("pending");
      expect(detail.documents.length).toBeGreaterThan(0);

      const doc = detail.documents[0]!;
      const file = (
        await call(`${base}/${reviewId}/documents/${doc.documentId}`, 200, kycDocumentFileSchema)
      ).body;
      expect(Buffer.from(file.contentBase64, "base64").length).toBe(file.sizeBytes);
      expect(await problemCode(`${base}/${reviewId}/documents/d_missing_doc`, 404)).toBe(
        "KYC_DOCUMENT_NOT_FOUND",
      );

      const classifyBody = {
        clientRef: randomUUID(),
        actorRef,
        expectedVersion: detail.version,
        type: "classified_photo",
      };
      expect(
        await problemCode(
          `${base}/${reviewId}/documents/${doc.documentId}/type`,
          422,
          put(classifyBody, randomUUID()),
        ),
      ).toBe("VALIDATION_ERROR");

      const classified = (
        await call(
          `${base}/${reviewId}/documents/${doc.documentId}/type`,
          200,
          kycReviewClassificationSchema,
          put(classifyBody),
        )
      ).body;
      expect(classified.version).toBe(detail.version + 1);
      expect(
        (
          await call(
            `${base}/${reviewId}/documents/${doc.documentId}/type`,
            200,
            kycReviewClassificationSchema,
            put(classifyBody),
          )
        ).body,
      ).toEqual(classified);
      expect(
        await problemCode(
          `${base}/${reviewId}/documents/${doc.documentId}/type`,
          409,
          put({ ...classifyBody, type: "other_photo" }),
        ),
      ).toBe("IDEMPOTENCY_CONFLICT");

      const decideBody = {
        clientRef: randomUUID(),
        actorRef,
        expectedVersion: classified.version,
        outcome: "approved" as const,
        remark: "Verified uploaded documents.",
        documents: detail.documents.map(({ documentId }) => ({
          documentId,
          outcome: "approved" as const,
        })),
      };
      expect(
        await problemCode(
          `${base}/${reviewId}/decision`,
          409,
          post({ ...decideBody, expectedVersion: detail.version }),
        ),
      ).toBe("KYC_REVIEW_VERSION_MISMATCH");

      const approved = (
        await call(`${base}/${reviewId}/decision`, 200, kycReviewSummarySchema, post(decideBody))
      ).body;
      expect(approved).toMatchObject({ status: "approved", version: classified.version + 1 });
      expect(
        (await call(`${base}/${reviewId}/decision`, 200, kycReviewSummarySchema, post(decideBody)))
          .body,
      ).toEqual(approved);
      expect(
        await problemCode(
          `${base}/${reviewId}/decision`,
          409,
          post({ ...decideBody, clientRef: randomUUID(), expectedVersion: approved.version }),
        ),
      ).toBe("KYC_REVIEW_CLOSED");

      let after = "0";
      let foundEvent = false;
      for (let page = 0; page < 50; page += 1) {
        const feed = (
          await call(
            `/v1/kyc/review-changes?after=${encodeURIComponent(after)}&limit=100`,
            200,
            kycReviewChangesPageSchema,
          )
        ).body;
        if (feed.items.some((item) => item.reviewId === reviewId && item.outcome === "approved")) {
          foundEvent = true;
          break;
        }
        if (feed.items.length === 0 || feed.nextCursor === after) break;
        after = feed.nextCursor;
      }
      expect(foundEvent).toBe(true);

      const reasons = (await call("/v1/kyc/reasons", 200, kycReviewReasonsSchema)).body;
      const correctionBody = {
        clientRef: randomUUID(),
        actorRef,
        expectedVersion: approved.version,
        reasonCode: reasons.items[0]!.code,
        reason: "Verified against updated shop evidence.",
        fields: { shopAddress: "18 Sample Lane" },
      };
      const correction = (
        await call(
          `${base}/${reviewId}/corrections`,
          200,
          kycCorrectionResultSchema,
          post(correctionBody),
        )
      ).body;
      expect(correction.status).toBe("pending");
      expect(
        (
          await call(
            `${base}/${reviewId}/corrections`,
            200,
            kycCorrectionResultSchema,
            post(correctionBody),
          )
        ).body,
      ).toEqual(correction);
      expect(
        await problemCode(
          `${base}/${reviewId}/corrections`,
          409,
          post({ ...correctionBody, reason: "Changed reason" }),
        ),
      ).toBe("IDEMPOTENCY_CONFLICT");
      expect(
        await problemCode(
          `${base}/${reviewId}/corrections`,
          409,
          post({ ...correctionBody, clientRef: randomUUID() }),
        ),
      ).toBe("KYC_REVIEW_OPEN");
    },
  );

  describe.skipIf(Boolean(externalUrl))("KYC reviews (simulator fixtures)", () => {
    it("handles rejection reasons, corrupt file 503s and fixture reset/reseed", async () => {
      await control(simulatorControlPaths.reset);
      const agents = [{ agentId: randomUUID(), mobile: "9999000001" }];
      await control(simulatorControlPaths.kycReviewSeed, { agents });
      const reviewId = (
        await call(`${base}?agentMobile=${agents[0]!.mobile}`, 200, kycReviewsPageSchema)
      ).body.items[0]!.reviewId;
      const review = (await call(`${base}/${reviewId}`, 200, kycReviewDetailSchema)).body;

      const pdf = review.documents.find((doc) => doc.contentType === "application/pdf")!;
      const file = (
        await call(`${base}/${reviewId}/documents/${pdf.documentId}`, 200, kycDocumentFileSchema)
      ).body;
      await editDatabase(
        (sql) =>
          sql`update kyc_reviews set files = jsonb_set(files, array[${pdf.documentId}]::text[], ${sql.json(
            {
              ...file,
              sizeBytes: file.sizeBytes + 1,
            },
          )}) where review_id=${reviewId}`,
      );
      const corrupt = await raw(`${base}/${reviewId}/documents/${pdf.documentId}`);
      expect(corrupt.status).toBe(503);
      expect(corrupt.headers.get("retry-after")).toBe("5");

      const rejected = (
        await call(
          `${base}/${reviewId}/decision`,
          200,
          kycReviewSummarySchema,
          post({
            clientRef: randomUUID(),
            actorRef,
            expectedVersion: review.version,
            outcome: "rejected",
            remark: "Unreadable proof",
            documents: review.documents.map((doc, index) =>
              index === 0
                ? {
                    documentId: doc.documentId,
                    outcome: "rejected",
                    reasonCode: "DOCUMENT_UNREADABLE",
                    field: "pan.pan",
                  }
                : { documentId: doc.documentId, outcome: "approved" },
            ),
          }),
        )
      ).body;
      expect(rejected.status).toBe("rejected");
      expect(
        (await call(`/v1/agents/${review.agentId}/kyc`, 200, agentKycSchema)).body,
      ).toMatchObject({
        status: "rejected",
        reason: { code: "DOCUMENT_UNREADABLE" },
      });

      await control(simulatorControlPaths.fixturesReset, { agentIds: [review.agentId] });
      expect(await problemCode(`${base}/${reviewId}`, 404)).toBe("KYC_REVIEW_NOT_FOUND");
    });
  });
});
