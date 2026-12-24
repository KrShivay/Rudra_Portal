import { randomUUID } from "node:crypto";
import {
  expect,
  request as apiRequest,
  type APIRequestContext,
  type APIResponse,
} from "@playwright/test";
import { adminApiOrigin, kycOrigin, localSecrets } from "../support/local-deploy";
import { credential } from "../support/session";

export type Review = {
  reviewId: string;
  agentId: string;
  agentMobile: string;
  status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
  officer: { id: string } | null;
};
type ReviewDocument = {
  documentId: string;
  type: string;
  label: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
};

async function json<T>(response: APIResponse): Promise<T> {
  expect(response.status(), new URL(response.url()).pathname).toBe(200);
  return response.json();
}

export async function withKycStaff(
  run: (staff: {
    reviewsFor: (mobile: string) => Promise<Review[]>;
    decide: (review: Review, rejectDocument?: string) => Promise<ReviewDocument[]>;
    correctProfile: (review: Review) => Promise<{ reviewId: string }>;
  }) => Promise<void>,
) {
  const password = credential(await localSecrets("fixtures.env.enc"), "ADMIN_FIXTURE_PASSWORD");
  const contexts: APIRequestContext[] = [];
  const from = new Date(Date.now() - 86_400_000).toISOString();
  async function signIn(email: string, role: string) {
    const request = await apiRequest.newContext({
      baseURL: adminApiOrigin(),
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: { origin: kycOrigin(), "x-requested-with": "admin" },
    });
    contexts.push(request);
    const user = await json<{ id: string; role: string }>(
      await request.post("/admin/auth/v1/login", { data: { email, password } }),
    );
    expect(user.role).toBe(role);
    return { request, id: user.id };
  }

  try {
    const manager = await signIn("kyc_manager@backoffice.example", "kyc_manager");
    const officers = [
      await signIn("kyc_officer@backoffice.example", "kyc_officer"),
      await signIn("kyc_officer_2@backoffice.example", "kyc_officer"),
    ];
    await run({
      async reviewsFor(agentMobile) {
        // The manager report filters the shared queue projection across both officers.
        const { items, nextCursor } = await json<{ items: Review[]; nextCursor: string | null }>(
          await manager.request.post("/kyc/cases/v1/reports", {
            data: {
              agentMobile,
              from,
              until: new Date(Date.now() + 86_400_000).toISOString(),
            },
          }),
        );
        expect(nextCursor).toBeNull();
        return items;
      },
      async correctProfile(review) {
        const { version } = await json<{ version: number }>(
          await manager.request.post("/kyc/cases/v1/profile/lookup", {
            data: { agentMobile: review.agentMobile },
          }),
        );
        return json(
          await manager.request.patch("/kyc/cases/v1/profile", {
            data: {
              agentMobile: review.agentMobile,
              reviewId: review.reviewId,
              clientRef: randomUUID(),
              expectedVersion: version,
              fields: { shopAddress: "3 Fictional Lane" },
              reasonCode: "INFORMATION_MISMATCH",
              reason: "Applicant updated the shop address",
            },
          }),
        );
      },
      async decide(review, rejectDocument) {
        const officer = officers.find(({ id }) => id === review.officer?.id);
        expect(officer, "Review is assigned to a KYC officer fixture").toBeDefined();
        const path = `/kyc/cases/v1/reviews/${review.reviewId}`;
        const detail = await json<{
          version: number;
          documents: ReviewDocument[];
        }>(await officer!.request.get(path));
        if (rejectDocument)
          expect(detail.documents.filter(({ type }) => type === rejectDocument)).toHaveLength(1);
        const outcome = rejectDocument ? "rejected" : "approved";
        const decision = await json<Review>(
          await officer!.request.post(`${path}/decision`, {
            data: {
              clientRef: randomUUID(),
              expectedVersion: detail.version,
              outcome,
              remark: "Reviewed fictional onboarding evidence",
              documents: detail.documents.map(({ documentId, type }) =>
                type === rejectDocument
                  ? { documentId, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" }
                  : { documentId, outcome: "approved" },
              ),
            },
          }),
        );
        expect(decision).toMatchObject({
          reviewId: review.reviewId,
          status: outcome.toUpperCase(),
        });
        return detail.documents;
      },
    });
  } finally {
    await Promise.all(contexts.map((context) => context.dispose()));
  }
}
