import { fileSchema } from "../agents/kyc.js";
import type { CoreTransport } from "../../platform/core.js";
import {
  coreAgentLookupSchema,
  kycReviewClassificationSchema,
  kycReviewDetailSchema,
  kycReviewReasonsSchema,
  kycReviewsPageSchema,
  kycReviewSummarySchema,
  profileCorrectionResult,
  type ProfileCorrection,
  type Classification,
  type Decision,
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
    reasons: (requestId: string) => read("/v1/kyc/reasons", kycReviewReasonsSchema, requestId),
  };
}

export type CoreReviews = ReturnType<typeof createCoreReviews>;
