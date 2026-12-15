import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  agentLookupRequestSchema,
  agentLookupSchema,
  classifyKycReviewDocumentSchema,
  decideKycReviewSchema,
  correctKycProfileSchema,
  kycReviewsQuerySchema,
} from "../src/core/contract/kyc.js";
import { coreOperations } from "../src/core/contract/paths.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { testConfig } from "./helpers.js";

const doc = { documentId: "d_00000001", outcome: "approved" };
const rejectedDoc = { ...doc, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" };
const body = {
  actorRef: "staff_17",
  clientRef: randomUUID(),
  expectedVersion: 1,
  outcome: "approved",
  remark: "Reviewed",
  documents: [doc],
};

describe("Core KYC review contract", () => {
  it("defines the review operations and requires idempotency for writes", () => {
    const operations = Object.entries(coreOperations).filter(([, op]) =>
      op.path.startsWith("/v1/kyc/"),
    );
    expect(
      operations.map(([id, op]) => [id, op.method, op.path, "requiresIdempotencyKey" in op]),
    ).toEqual([
      ["listKycReviewChanges", "GET", "/v1/kyc/review-changes", false],
      ["listKycReviews", "GET", "/v1/kyc/reviews", false],
      ["getKycReview", "GET", "/v1/kyc/reviews/:reviewId", false],
      ["getKycReviewDocument", "GET", "/v1/kyc/reviews/:reviewId/documents/:documentId", false],
      [
        "classifyKycReviewDocument",
        "PUT",
        "/v1/kyc/reviews/:reviewId/documents/:documentId/type",
        true,
      ],
      ["decideKycReview", "POST", "/v1/kyc/reviews/:reviewId/decision", true],
      ["correctKycProfile", "POST", "/v1/kyc/reviews/:reviewId/corrections", true],
      ["listKycReviewReasons", "GET", "/v1/kyc/reasons", false],
    ]);
  });

  it("bounds the inclusive date range and coerces and validates page size", () => {
    expect(
      kycReviewsQuerySchema.parse({
        submittedFrom: "2026-01-01",
        submittedTo: "2026-01-31",
        limit: "1",
      }).limit,
    ).toBe(1);
    expect(kycReviewsQuerySchema.parse({ status: "pending" }).limit).toBe(25);
    expect(kycReviewsQuerySchema.parse({ agentPan: "ABCDE1234F" }).agentPan).toBe("ABCDE1234F");
    for (const query of [
      { submittedFrom: "2026-01-01", submittedTo: "2026-02-01" },
      { submittedFrom: "2026-01-02", submittedTo: "2026-01-01" },
      { submittedFrom: "2026-01-01" },
      { status: "assigned" },
      { agentMobile: "999900" },
      { agentPan: "abcde1234f" },
      { agentPan: "NOTAPAN123" },
      { agentMobile: "9999000001", agentPan: "ABCDE1234F" },
      { limit: 101 },
    ])
      expect(kycReviewsQuerySchema.safeParse(query).success).toBe(false);
  });

  it("validates lookupAgent request and response shapes and sends POST body", async () => {
    expect(coreOperations.lookupAgent).toMatchObject({
      method: "POST",
      path: "/v1/agents/lookup",
    });
    expect(agentLookupRequestSchema.parse({ pan: "ABCDE1234F" })).toEqual({ pan: "ABCDE1234F" });
    expect(agentLookupRequestSchema.parse({ mobile: "9999000001" })).toEqual({
      mobile: "9999000001",
    });
    for (const bad of [
      {},
      { mobile: "9999000001", pan: "ABCDE1234F" },
      { pan: "abcde1234f" },
      { mobile: "12345" },
    ])
      expect(agentLookupRequestSchema.safeParse(bad).success).toBe(false);

    const agentId = randomUUID();
    const payload = {
      agentId,
      mobile: "9999000001",
      mobileMasked: "XXXXXX0001",
      panMasked: "XXXXXX234F",
      name: "Ravi Fictional",
      status: "active",
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload));
    const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
    try {
      expect(await core.lookupAgent({ pan: "ABCDE1234F" }, { requestId: "lookup-1" })).toEqual(
        agentLookupSchema.parse(payload),
      );
      const [url, init] = fetcher.mock.calls[0]!;
      expect(new URL(String(url)).pathname).toBe("/v1/agents/lookup");
      expect(new URL(String(url)).search).toBe("");
      expect(init).toMatchObject({
        method: "POST",
        body: JSON.stringify({ pan: "ABCDE1234F" }),
      });
    } finally {
      await core.close();
    }
  });

  it("validates the outcome, unique document decisions, reason, actor and final remark", () => {
    for (const decision of [
      body,
      { ...body, outcome: "rejected", reasonCode: "INFORMATION_MISMATCH", field: "personal.dob" },
      { ...body, outcome: "rejected", reasonCode: "OTHER" },
      {
        ...body,
        outcome: "rejected",
        documents: [{ ...rejectedDoc, field: "pan.pan" }],
      },
    ])
      expect(decideKycReviewSchema.safeParse(decision).success).toBe(true);
    for (const decision of [
      { ...body, documents: [doc, doc] },
      { ...body, documents: [rejectedDoc] },
      { ...body, outcome: "rejected" },
      { ...body, outcome: "rejected", documents: [{ ...doc, outcome: "rejected" }] },
      { ...body, remark: "  " },
      { ...body, remark: "x".repeat(501) },
      { ...body, actorRef: "user@example.com" },
      { ...body, expectedVersion: 0 },
    ])
      expect(decideKycReviewSchema.safeParse(decision).success).toBe(false);
    expect(
      classifyKycReviewDocumentSchema.parse({
        type: "bank_proof",
        clientRef: body.clientRef,
        actorRef: body.actorRef,
        expectedVersion: 1,
      }).type,
    ).toBe("bank_proof");
  });

  it("restricts staff corrections to editable fields, a source version, actor and reason", () => {
    const correction = {
      actorRef: body.actorRef,
      clientRef: body.clientRef,
      expectedVersion: 3,
      reasonCode: "INFORMATION_MISMATCH",
      reason: "Verified address with agent",
      fields: { shopAddress: "18 Sample Lane", dob: "1990-12-01" },
    };
    expect(correctKycProfileSchema.parse(correction)).toEqual(correction);
    for (const invalid of [
      { actorRef: "email@example.test" },
      { expectedVersion: 0 },
      { reasonCode: "invalid" },
      { reason: " " },
      { fields: {} },
      { fields: { mobile: "9999000001" } },
      { fields: { email: "invalid" } },
      { fields: { dob: "2026-02-30" } },
    ])
      expect(correctKycProfileSchema.safeParse({ ...correction, ...invalid }).success).toBe(false);
  });

  it("validates final decision events and forwards the opaque cursor", async () => {
    const event = {
      type: "kyc_review_decided",
      reviewId: "kr_example",
      agentId: randomUUID(),
      applicationId: randomUUID(),
      applicationKind: "onboarding",
      outcome: "approved",
      agentType: "agent",
      distributorRef: null,
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ items: [event], nextCursor: "next" }))
      .mockResolvedValueOnce(
        Response.json({ items: [{ ...event, outcome: "pending" }], nextCursor: "next" }),
      );
    const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
    try {
      const read = () =>
        core.listKycReviewChanges({ after: "opaque", limit: 2 }, { requestId: "kyc-feed" });
      expect(await read()).toEqual({ items: [event], nextCursor: "next" });
      const url = new URL(String(fetcher.mock.calls[0]![0]));
      expect(url.pathname).toBe("/v1/kyc/review-changes");
      expect(Object.fromEntries(url.searchParams)).toEqual({ after: "opaque", limit: "2" });
      await expect(read()).rejects.toThrow();
    } finally {
      await core.close();
    }
  });

  it("passes request and idempotency headers through the Core HTTP client", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        reviewId: "kr_example",
        agentId: randomUUID(),
        agentMobile: "9999000001",
        agentName: "Ravi Fictional",
        submittedAt: "2026-11-23T00:00:00Z",
        status: "approved",
        decidedAt: "2026-11-23T01:00:00Z",
        version: 2,
        documentCount: 1,
      }),
    );
    const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
    try {
      const decision = decideKycReviewSchema.parse(body);
      expect(
        await core.decideKycReview("kr_example", decision, { requestId: "kyc-test" }),
      ).toMatchObject({
        status: "approved",
        version: 2,
      });
      const [url, init] = fetcher.mock.calls[0]!;
      expect(new URL(String(url)).pathname).toBe("/v1/kyc/reviews/kr_example/decision");
      expect(init).toMatchObject({
        method: "POST",
        headers: { "x-request-id": "kyc-test", "idempotency-key": body.clientRef },
        body: JSON.stringify(decision),
      });
    } finally {
      await core.close();
    }
  });
});

it("registers the simulator routes and validates requests before querying storage", async () => {
  const app = await buildSimulator(
    simulatorConfigSchema.parse({
      NODE_ENV: "test",
      SIM_DATABASE_URL: "postgres://unused@127.0.0.1/unused",
      LOG_LEVEL: "silent",
    }),
  );
  try {
    const reasons = await app.inject("/v1/kyc/reasons");
    expect(reasons.statusCode).toBe(200);
    expect(reasons.json().items).toContainEqual({
      code: "DOCUMENT_UNREADABLE",
      label: "Document is unreadable",
    });
    expect(reasons.json().items).toContainEqual({
      code: "OTHER",
      label: "Other (see remark)",
    });
    const range = await app.inject({
      url: "/v1/kyc/reviews",
      query: { submittedFrom: "2026-01-01", submittedTo: "2026-02-01" },
    });
    expect(range.statusCode).toBe(422);
    const decision = await app.inject({
      method: "POST",
      url: "/v1/kyc/reviews/kr_example/decision",
      payload: { ...body, remark: undefined },
      headers: { "x-request-id": "invalid-decision" },
    });
    expect(decision.statusCode).toBe(422);
    expect(decision.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      requestId: "invalid-decision",
    });
  } finally {
    await app.close();
  }
});
