import { fileSchema } from "../agents/kyc.js";
import type { CoreTransport } from "../../platform/core.js";
import {
  coreAgentLookupSchema,
  kycReviewClassificationSchema,
  kycReviewDetailSchema,
  kycReviewReasonItemSchema,
  kycReviewReasonsSchema,
  kycReviewsPageSchema,
  kycReviewSummarySchema,
  profileCorrectionResult,
  type CreateKycReasonInput,
  type KycReasonStateInput,
  type ProfileCorrection,
  type Classification,
  type Decision,
  type UpdateKycReasonInput,
} from "./core-schemas.js";

const reviews = "/v1/kyc/reviews";
const reviewPath = (id: string) => `${reviews}/${encodeURIComponent(id)}`;
const documentPath = (id: string, doc: string) =>
  `${reviewPath(id)}/documents/${encodeURIComponent(doc)}`;

export function createCoreReviews(read: CoreTransport) {
  return {
    list(cursor: string | null, requestId: string, agentMobile?: string, agentPan?: string) {
      const query = new URLSearchParams({ limit: "25" });
      if (cursor) query.set("cursor", cursor);
      if (agentMobile) query.set("agentMobile", agentMobile);
      if (agentPan) query.set("agentPan", agentPan);
      return read(`${reviews}?${query}`, kycReviewsPageSchema, requestId);
    },
    lookupAgent: (body: { mobile?: string; pan?: string }, requestId: string) =>
      read("/v1/agents/lookup", coreAgentLookupSchema, requestId, {
        method: "POST",
        body,
        readOnly: true,
      }),
    detail: (id: string, requestId: string) =>
      read(reviewPath(id), kycReviewDetailSchema, requestId),
    document: (id: string, doc: string, requestId: string) =>
      read(documentPath(id, doc), fileSchema, requestId),
    classify: (
      id: string,
      doc: string,
      body: Classification,
      actorRef: string,
      requestId: string,
    ) =>
      read(`${documentPath(id, doc)}/type`, kycReviewClassificationSchema, requestId, {
        method: "PUT",
        body: { ...body, actorRef },
      }),
    decide: (id: string, body: Decision, actorRef: string, requestId: string) =>
      read(`${reviewPath(id)}/decision`, kycReviewSummarySchema, requestId, {
        method: "POST",
        body: { ...body, actorRef },
      }),
    correct: (
      id: string,
      body: Omit<ProfileCorrection, "agentMobile" | "reviewId">,
      actorRef: string,
      requestId: string,
    ) =>
      read(`${reviewPath(id)}/corrections`, profileCorrectionResult, requestId, {
        method: "POST",
        body: { ...body, actorRef },
      }),
    reasons: (requestId: string, includeRetired?: "true" | "false") => {
      const query = includeRetired ? `?includeRetired=${includeRetired}` : "";
      return read(`/v1/kyc/reasons${query}`, kycReviewReasonsSchema, requestId);
    },
    createReason: (
      body: Omit<CreateKycReasonInput, "reason">,
      actorRef: string,
      requestId: string,
    ) =>
      read("/v1/kyc/reasons", kycReviewReasonItemSchema, requestId, {
        method: "POST",
        body: { ...body, actorRef },
      }),
    updateReason: (
      code: string,
      body: Omit<UpdateKycReasonInput, "reason">,
      actorRef: string,
      requestId: string,
    ) =>
      read(`/v1/kyc/reasons/${encodeURIComponent(code)}`, kycReviewReasonItemSchema, requestId, {
        method: "PUT",
        body: { ...body, actorRef },
      }),
    retireReason: (
      code: string,
      body: Omit<KycReasonStateInput, "reason">,
      actorRef: string,
      requestId: string,
    ) =>
      read(
        `/v1/kyc/reasons/${encodeURIComponent(code)}/retire`,
        kycReviewReasonItemSchema,
        requestId,
        {
          method: "POST",
          body: { ...body, actorRef },
        },
      ),
    restoreReason: (
      code: string,
      body: Omit<KycReasonStateInput, "reason">,
      actorRef: string,
      requestId: string,
    ) =>
      read(
        `/v1/kyc/reasons/${encodeURIComponent(code)}/restore`,
        kycReviewReasonItemSchema,
        requestId,
        {
          method: "POST",
          body: { ...body, actorRef },
        },
      ),
  };
}

export type CoreReviews = ReturnType<typeof createCoreReviews>;
