import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  agentLookupRequestSchema,
  agentLookupSchema,
  classifyKycReviewDocumentSchema,
  decideKycReviewSchema,
  correctKycProfileSchema,
  kycReviewDetailSchema,
  kycReviewsQuerySchema,
} from "../src/core/contract/kyc.js";
import { coreOperations } from "../src/core/contract/paths.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { computeKycReviewChanges } from "../src/core/simulator/kyc-review.js";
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
      ["createKycReviewReason", "POST", "/v1/kyc/reasons", true],
      ["updateKycReviewReason", "PUT", "/v1/kyc/reasons/:code", true],
      ["retireKycReviewReason", "POST", "/v1/kyc/reasons/:code/retire", true],
      ["restoreKycReviewReason", "POST", "/v1/kyc/reasons/:code/restore", true],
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
      { ...body, outcome: "rejected", reasonCode: "OTHER" },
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

  it("supports per-document remarks, open reason codes, old reviews, and refuses Aadhaar/PAN in remarks", () => {
    const withDocRemark = decideKycReviewSchema.parse({
      ...body,
      outcome: "rejected",
      documents: [
        {
          documentId: "doc_12345678",
          outcome: "rejected",
          reasonCode: "CUSTOM_BLURRY_CORNER",
          remark: "  Top-left corner is cropped  ",
        },
      ],
    });
    expect(withDocRemark.documents[0]).toMatchObject({
      outcome: "rejected",
      reasonCode: "CUSTOM_BLURRY_CORNER",
      remark: "Top-left corner is cropped",
    });

    for (const badRemark of [
      "Aadhaar 123456789012 is visible",
      "Aadhaar 1234 5678 9012",
      "PAN ABCDE1234F mismatch",
    ]) {
      expect(
        decideKycReviewSchema.safeParse({
          ...body,
          outcome: "rejected",
          reasonCode: "OTHER",
          remark: badRemark,
          documents: [{ documentId: "doc_12345678", outcome: "approved" }],
        }).success,
      ).toBe(false);
      expect(
        decideKycReviewSchema.safeParse({
          ...body,
          outcome: "rejected",
          documents: [
            {
              documentId: "doc_12345678",
              outcome: "rejected",
              reasonCode: "DOCUMENT_UNREADABLE",
              remark: badRemark,
            },
          ],
        }).success,
      ).toBe(false);
    }

    const legacyDetail = kycReviewDetailSchema.parse({
      reviewId: "kr_legacy_123",
      agentId: randomUUID(),
      agentMobile: "9999000001",
      agentName: "Legacy Agent",
      submittedAt: "2026-11-23T00:00:00Z",
      status: "rejected",
      decidedAt: "2026-11-23T01:00:00Z",
      version: 2,
      documentCount: 1,
      captured: [],
      documents: [
        {
          documentId: "doc_12345678",
          type: "pan_card",
          label: "PAN card",
          contentType: "image/png",
          sizeBytes: 120,
          uploadedAt: "2026-11-23T00:00:00Z",
          status: "rejected",
          reasonCode: "DOCUMENT_UNREADABLE",
        },
      ],
      decisionHistory: [
        {
          outcome: "rejected",
          reasonCode: null,
          remark: "Old review without reasonLabel or doc remark",
          actorRef: "staff_1",
          decidedAt: "2026-11-23T01:00:00Z",
          version: 2,
          documents: [
            { documentId: "doc_12345678", outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" },
          ],
        },
      ],
    });
    expect(legacyDetail.documents[0]?.remark).toBeUndefined();
    expect(legacyDetail.decisionHistory[0]?.reasonLabel).toBeUndefined();
    expect(legacyDetail.changes).toBeUndefined();

    const withChanges = kycReviewDetailSchema.parse({
      ...legacyDetail,
      changes: {
        sourceReviewId: "kr_source_123",
        documents: [
          { documentId: "doc_12345678", type: "pan_card", change: "replaced" },
          { documentId: "doc_87654321", type: "bank_proof", change: "added" },
        ],
        removedDocumentTypes: ["shop_photo"],
        fields: ["personal.dob"],
      },
    });
    expect(withChanges.changes?.sourceReviewId).toBe("kr_source_123");
    expect(withChanges.changes?.fields).toEqual(["personal.dob"]);
  });

  it("computes added, replaced, unchanged, removedDocumentTypes, and field paths without values", () => {
    const pngA = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]).toString("base64");
    const pngB = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 4, 5, 6]).toString("base64");
    const doc = (documentId: string, type: string) => ({
      documentId,
      type,
      label: type,
      contentType: "image/png" as const,
      sizeBytes: 11,
      uploadedAt: "2026-12-28T00:00:00Z",
      status: "pending" as const,
      reasonCode: null,
    });
    const file = (documentId: string, filename: string, contentBase64: string) => ({
      documentId,
      contentType: "image/png" as const,
      filename,
      sizeBytes: 11,
      contentBase64,
    });
    const sourceCaptured = [
      {
        key: "personal",
        title: "Personal",
        fields: [
          { key: "name", label: "Name", value: "Asha", masked: false },
          { key: "dob", label: "DOB", value: "1990-01-01", masked: false },
        ],
      },
    ];
    const nextCaptured = [
      {
        key: "personal",
        title: "Personal",
        fields: [
          { key: "name", label: "Name", value: "Asha", masked: false },
          { key: "dob", label: "DOB", value: "1991-02-03", masked: false },
        ],
      },
    ];
    const diff = computeKycReviewChanges(
      "kr_source_1",
      {
        captured: sourceCaptured,
        documents: [doc("doc_old_pan", "pan_card"), doc("doc_old_shop", "shop_photo")],
        files: {
          doc_old_pan: file("doc_old_pan", "pan-v1.png", pngA),
          doc_old_shop: file("doc_old_shop", "shop.png", pngA),
        },
      },
      {
        captured: nextCaptured,
        documents: [doc("doc_new_pan", "pan_card"), doc("doc_new_bank", "bank_proof")],
        files: {
          doc_new_pan: file("doc_new_pan", "pan-renamed.png", pngA),
          doc_new_bank: file("doc_new_bank", "bank.png", pngB),
        },
      },
    );
    expect(diff).toEqual({
      sourceReviewId: "kr_source_1",
      documents: [
        { documentId: "doc_new_pan", type: "pan_card", change: "unchanged" },
        { documentId: "doc_new_bank", type: "bank_proof", change: "added" },
      ],
      removedDocumentTypes: ["shop_photo"],
      fields: ["personal.dob"],
    });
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
    const reasonsQuery = await app.inject({
      url: "/v1/kyc/reasons",
      query: { includeRetired: "maybe" },
    });
    expect(reasonsQuery.statusCode).toBe(422);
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

describe("review change comparison", () => {
  const file = (documentId: string, text: string) => ({
    documentId,
    filename: "a.pdf",
    contentType: "application/pdf" as const,
    sizeBytes: text.length,
    contentBase64: Buffer.from(text).toString("base64"),
  });
  const document = (documentId: string) => ({
    documentId,
    type: "bank_proof",
    label: "Bank proof",
    sizeBytes: 3,
    uploadedAt: "2026-12-01T00:00:00.000Z",
    contentType: "application/pdf" as const,
    status: "pending" as const,
    reasonCode: null,
  });
  const bank = [
    {
      key: "bank",
      title: "Bank",
      fields: [
        { key: "account_number", label: "Account", value: "XXXXXX1234", masked: true },
        { key: "ifsc", label: "IFSC", value: "TEST0000001", masked: false },
      ],
    },
  ];
  const snapshot = (docs: [string, string][], captured = bank) => ({
    captured,
    documents: docs.map(([id]) => document(id)),
    files: Object.fromEntries(docs.map(([id, text]) => [id, file(id, text)])),
  });

  it("lists a masked value as changed when its section was entered again", () => {
    const same = snapshot([]);
    expect(computeKycReviewChanges("kr_source_123", same, same).fields).toEqual([]);
    expect(computeKycReviewChanges("kr_source_123", same, same, ["bank"]).fields).toEqual([
      "bank.account_number",
    ]);
  });

  it("pairs unchanged documents first and reports one that was dropped", () => {
    const source = snapshot([
      ["d_00000001", "one"],
      ["d_00000002", "two"],
    ]);
    const next = snapshot([
      ["d_00000003", "new"],
      ["d_00000004", "one"],
    ]);
    const changes = computeKycReviewChanges("kr_source_123", source, next);
    expect(changes.documents.map(({ change }) => change)).toEqual(["replaced", "unchanged"]);
    expect(changes.removedDocumentTypes).toEqual([]);
    expect(
      computeKycReviewChanges("kr_source_123", source, snapshot([["d_00000004", "one"]]))
        .removedDocumentTypes,
    ).toEqual(["bank_proof"]);
  });
});
