import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createCoreReviews } from "../src/modules/kyc/core.js";
import { createKycService } from "../src/modules/kyc/service.js";
import { reportCsv, verifiedDocument } from "../src/modules/kyc/content.js";
import {
  decodeCursor,
  detailResponse,
  encodeCursor,
  filtersSchema,
  instantRange,
  openCasesQuery,
  queueQuery,
  dashboardQuery,
  submissionRange,
} from "../src/modules/kyc/schemas.js";
import {
  classifyKycReviewDocumentSchema,
  decideKycReviewSchema,
  kycReviewDetailSchema,
  profileSubject,
  quickUploadInputSchema,
} from "../src/modules/kyc/core-schemas.js";
import { startKycSyncScheduler } from "../src/modules/kyc/sync-scheduler.js";
import { createCoreTransport } from "../src/platform/core.js";
import { loadConfig } from "../src/platform/config.js";
import { fakeEnv, testConfig } from "./helpers.js";

const reviewId = "review-test-0001";
const docId = "document-test";
const actor = randomUUID();
const clientRef = randomUUID();
const requestId = randomUUID();
const decision = {
  outcome: "approved",
  documents: [],
  remark: "Reviewed",
  expectedVersion: 1,
  clientRef,
} as const;
const coreConfig = { ...testConfig(), CORE_BASE_URL: "https://core.invalid" };

it("sends the staff actor, expected version and idempotency key to Core", async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      reviewId,
      agentId: randomUUID(),
      agentMobile: "9999000001",
      agentName: "Fictional test",
      submittedAt: "2026-11-01T00:00:00.000Z",
      status: "approved",
      decidedAt: "2026-11-02T00:00:00.000Z",
      version: 2,
      documentCount: 0,
    }),
  );
  const client = createCoreReviews(createCoreTransport(coreConfig, fetcher));
  await expect(
    client.decide(reviewId, { ...decision, documents: [] }, actor, requestId),
  ).resolves.toMatchObject({ version: 2 });
  const [url, options] = fetcher.mock.calls[0]!;
  expect(String(url)).toBe(`https://core.invalid/v1/kyc/reviews/${reviewId}/decision`);
  expect(options).toMatchObject({
    method: "POST",
    redirect: "error",
    headers: { "idempotency-key": clientRef, "x-request-id": requestId },
  });
  expect(JSON.parse(String(options?.body))).toEqual({ ...decision, actorRef: actor });
});

it.each([
  [409, "KYC_REVIEW_VERSION_MISMATCH", "KYC_REVIEW_VERSION_MISMATCH"],
  [409, "KYC_REVIEW_CLOSED", "KYC_REVIEW_CLOSED"],
  [409, "IDEMPOTENCY_CONFLICT", "IDEMPOTENCY_CONFLICT"],
  [422, "VALIDATION_ERROR", "VALIDATION_ERROR"],
  [404, "KYC_DOCUMENT_NOT_FOUND", "KYC_DOCUMENT_NOT_FOUND"],
  [404, "KYC_REASON_NOT_FOUND", "KYC_REASON_NOT_FOUND"],
  [409, "KYC_REASON_CODE_EXISTS", "KYC_REASON_CODE_EXISTS"],
  [409, "KYC_REASON_VERSION_MISMATCH", "KYC_REASON_VERSION_MISMATCH"],
])("maps Core %s %s to a sanitized problem", async (status, code, mappedCode) => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ code, detail: "sensitive fixture value" }, { status }),
  );
  const client = createCoreReviews(createCoreTransport(coreConfig, fetcher));
  const result = client.classify(
    reviewId,
    docId,
    { clientRef, expectedVersion: 1, type: "proof" },
    actor,
    requestId,
  );
  await expect(result).rejects.toMatchObject({ status, code: mappedCode });
  await expect(result).rejects.not.toThrow("sensitive fixture value");
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: "PUT" });
});

it("enforces inclusive UTC date caps and validates opaque cursors", () => {
  const filters = { submittedFrom: "2026-11-01", submittedTo: "2026-11-07" };
  expect(submissionRange(filters, 7)).toEqual({
    from: new Date("2026-11-01T00:00:00Z"),
    end: new Date("2026-11-08T00:00:00Z"),
  });
  expect(() => submissionRange({ ...filters, submittedTo: "2026-11-08" }, 7)).toThrow("up to 7");
  expect(() => submissionRange({ ...filters, submittedTo: "2026-10-31" }, 31)).toThrow("up to 31");
  expect(() => decodeCursor("wrong")).toThrow("Invalid cursor");
  const submittedAt = "2026-11-06T15:00:00.000Z";
  expect(decodeCursor(encodeCursor({ submittedAt, reviewId }))).toEqual({
    submittedAt: new Date(submittedAt),
    reviewId,
  });
});

it("accepts exact instants with an exclusive end and enforces order and the day cap", () => {
  const ist = { from: "2026-11-02T00:00:00+05:30", until: "2026-11-09T00:00:00+05:30" };
  expect(instantRange(ist, 7)).toEqual({
    from: new Date("2026-11-01T18:30:00Z"),
    end: new Date("2026-11-08T18:30:00Z"),
  });
  expect(() => instantRange({ ...ist, until: "2026-11-09T00:00:01+05:30" }, 7)).toThrow("up to 7");
  expect(() => instantRange({ from: ist.until, until: ist.from }, 7)).toThrow("in order");
  expect(() => instantRange({ from: ist.from, until: ist.from }, 7)).toThrow("in order");
});

it("accepts only document bytes matching the declared type and size", () => {
  const bytes = Buffer.from("89504e470d0a1a0a", "hex");
  const file = {
    documentId: docId,
    filename: "test.png",
    contentBase64: bytes.toString("base64"),
    sizeBytes: bytes.length,
    contentType: "image/png" as const,
  };
  expect(verifiedDocument(file)).toEqual(bytes);
  expect(verifiedDocument({ ...file, contentType: "application/pdf" })).toBeUndefined();
  expect(verifiedDocument({ ...file, sizeBytes: bytes.length + 1 })).toBeUndefined();
});

it("uses an exact HTTPS KYC origin distinct from admin web, or leaves it unset", () => {
  const origin = "https://kyc.v2.localhost:8443";
  expect(loadConfig({ ...fakeEnv, KYC_WEB_ORIGIN: origin }).KYC_WEB_ORIGIN).toBe(origin);
  expect(loadConfig({ ...fakeEnv, KYC_WEB_ORIGIN: "" }).KYC_WEB_ORIGIN).toBeUndefined();
  for (const value of [origin + "/", origin.replace("https", "http"), fakeEnv.ADMIN_WEB_ORIGIN])
    expect(() => loadConfig({ ...fakeEnv, KYC_WEB_ORIGIN: value })).toThrow("KYC_WEB_ORIGIN");
});

it("exports the seven fixed columns and neutralizes CSV formulas", () => {
  const csv = reportCsv([
    [reviewId, "9999000001", "APPROVED", '  =CONCAT("fixture")', "2026-11-01", "2026-11-02", null],
  ]);
  expect(csv).toContain(
    '"review_ref","agent_mobile","status","officer","submitted","decided","reason_codes"\r\n',
  );
  expect(csv).toContain('"\'  =CONCAT(""fixture"")"');
  expect(csv).not.toMatch(/aadhaar|pan/i);
});

it("supports IST dashboard days while preserving the default UTC contract", () => {
  const days = { submittedFrom: "2026-11-01", submittedTo: "2026-11-07" };
  expect(submissionRange({ ...days, dateBasis: "IST" }, 7)).toEqual({
    from: new Date("2026-10-31T18:30:00Z"),
    end: new Date("2026-11-07T18:30:00Z"),
  });
  expect(submissionRange({ ...days, dateBasis: "UTC" }, 7)).toEqual(submissionRange(days, 7));
  expect(dashboardQuery.safeParse({ ...days, dateBasis: "local" }).success).toBe(false);
});

it("allowlists queue sort values and round-trips status cursors", () => {
  expect(queueQuery.parse({}).sort).toBe("submitted_desc");
  for (const sort of ["submitted_desc", "submitted_asc", "status_asc", "status_desc"])
    expect(queueQuery.parse({ sort }).sort).toBe(sort);
  expect(queueQuery.safeParse({ sort: "submittedAt; DROP TABLE" }).success).toBe(false);
  const row = { submittedAt: "2026-11-06T15:00:00.000Z", reviewId, status: "ASSIGNED" as const };
  expect(decodeCursor(encodeCursor(row))).toEqual({
    ...row,
    submittedAt: new Date(row.submittedAt),
  });
});

it("validates officer mobile or PAN search and manager open-cases filters", () => {
  expect(queueQuery.parse({ agentMobile: "9876543210" }).agentMobile).toBe("9876543210");
  expect(queueQuery.parse({ agentMobile: " abcde1234f " }).agentMobile).toBe("ABCDE1234F");
  expect(queueQuery.parse({ agentPan: "abcde1234f" }).agentPan).toBe("ABCDE1234F");
  expect(queueQuery.safeParse({ agentMobile: "1234567890" }).success).toBe(false);
  expect(queueQuery.safeParse({ agentMobile: "98765" }).success).toBe(false);
  expect(queueQuery.safeParse({ agentMobile: "9876543210", agentPan: "ABCDE1234F" }).success).toBe(
    false,
  );
  expect(
    filtersSchema.parse({
      from: "2026-11-01T00:00:00Z",
      until: "2026-11-02T00:00:00Z",
      agentMobile: "abcde1234f",
    }).agentMobile,
  ).toBe("ABCDE1234F");
  expect(
    filtersSchema.safeParse({
      from: "2026-11-01T00:00:00Z",
      until: "2026-11-02T00:00:00Z",
      agentMobile: "9876543210",
      agentPan: "ABCDE1234F",
    }).success,
  ).toBe(false);
  expect(profileSubject.parse({ agentMobile: "abcde1234f" }).agentMobile).toBe("ABCDE1234F");
  expect(profileSubject.parse({ agentPan: "abcde1234f" }).agentPan).toBe("ABCDE1234F");
  expect(profileSubject.safeParse({}).success).toBe(false);
  expect(
    profileSubject.safeParse({ agentMobile: "9876543210", agentPan: "ABCDE1234F" }).success,
  ).toBe(false);
  expect(openCasesQuery.parse({ unassigned: "true" }).unassigned).toBe("true");
  expect(openCasesQuery.parse({ officerId: randomUUID() }).unassigned).toBe("false");
  expect(openCasesQuery.safeParse({ officerId: randomUUID(), unassigned: "true" }).success).toBe(
    false,
  );
});

it("resolves agents by PAN or mobile via Core POST /v1/agents/lookup without an idempotency key", async () => {
  const agentId = randomUUID();
  const payload = {
    agentId,
    mobile: "9999000001",
    mobileMasked: "XXXXXX0001",
    panMasked: "XXXXXX234F",
    name: "Ravi Fictional",
    status: "active",
  };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(payload))
    .mockResolvedValueOnce(Response.json({ code: "NOT_FOUND" }, { status: 404 }));
  const client = createCoreReviews(createCoreTransport(coreConfig, fetcher));
  await expect(client.lookupAgent({ pan: "ABCDE1234F" }, requestId)).resolves.toEqual(payload);
  const [url, options] = fetcher.mock.calls[0]!;
  expect(String(url)).toBe("https://core.invalid/v1/agents/lookup");
  expect(options).toMatchObject({
    method: "POST",
    body: JSON.stringify({ pan: "ABCDE1234F" }),
  });
  expect((options?.headers as Record<string, string>)["idempotency-key"]).toBeUndefined();
  await expect(client.lookupAgent({ pan: "ZZZZZ9999Z" }, requestId)).rejects.toMatchObject({
    status: 404,
    code: "NOT_FOUND",
  });
});

it("skips a background sync tick when the Redis lock is held by another instance", async () => {
  const held = new Map<string, string>();
  const redis = {
    set: vi.fn(async (key: string, value: string) => {
      if (held.has(key)) return null;
      held.set(key, value);
      return "OK";
    }),
    eval: vi.fn(async (_script: string, _numKeys: number, key: string, value: string) => {
      if (held.get(key) !== value) return 0;
      held.delete(key);
      return 1;
    }),
    del: vi.fn(async (key: string) => {
      held.delete(key);
      return 1;
    }),
  } as unknown as Parameters<typeof startKycSyncScheduler>[0]["redis"];
  const logger = {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  } as unknown as Parameters<typeof startKycSyncScheduler>[0]["logger"];
  let releaseFirst!: () => void;
  const firstDone = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const sync = vi.fn(async () => {
    await firstDone;
    return { syncPending: false, pages: 1 };
  });
  const first = startKycSyncScheduler({ intervalMs: 60_000, redis, logger, sync });
  const second = startKycSyncScheduler({ intervalMs: 60_000, redis, logger, sync });
  try {
    const firstRun = first.tick();
    await Promise.resolve();
    await expect(second.tick()).resolves.toBe(false);
    releaseFirst();
    await expect(firstRun).resolves.toBe(true);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith(
      { pages: 1, syncPending: false },
      "KYC background sync completed",
    );
  } finally {
    await Promise.all([first.stop(), second.stop()]);
  }
});

it("passes captureContext and the captured address entry mode through the review detail", async () => {
  const agentId = randomUUID();
  const captureContext = {
    device: {
      manufacturer: "Samsung",
      model: "A53",
      os: "android;14;34",
      appVersion: "1.0.0+1",
      installId: randomUUID(),
    },
    geo: {
      latitude: 28.613939,
      longitude: 77.209023,
      accuracyM: 12,
      fixAt: "2026-12-02T11:40:00.000Z",
      mock: false,
      precision: "precise",
    },
    geocode: null,
    serverIp: "2001:db8::1",
  };
  const baseDetail = {
    reviewId,
    agentId,
    agentMobile: "9999000001",
    agentName: "Fictional test",
    submittedAt: "2026-11-01T00:00:00.000Z",
    status: "pending" as const,
    decidedAt: null,
    version: 1,
    documentCount: 0,
    captureContext,
    captured: [
      {
        key: "address",
        title: "Address",
        fields: [
          { key: "line1", label: "Line 1", value: "1 Main St", masked: false },
          { key: "entry_mode", label: "Entry mode", value: "manual", masked: false },
        ],
      },
    ],
    documents: [],
    decisionHistory: [],
  };
  const service = createKycService(
    {
      current: async () => [{ officer: null }],
      assignments: async () => [],
    } as never,
    {
      detail: async () => kycReviewDetailSchema.parse(baseDetail),
    } as never,
  );
  const result = await service.detail(
    { actor: { id: actor, role: "kyc_manager" } as never, requestId, ip: "127.0.0.1" },
    reviewId,
  );
  expect(detailResponse.parse(result)).toMatchObject({
    addressEntryMode: "manual",
    captureContext,
  });
  expect(
    kycReviewDetailSchema.parse({ ...baseDetail, captureContext: undefined }).captureContext,
  ).toBeUndefined();
});

it("accepts 8-digit agentCode, manager officerId filter, and the 3 legacy document types", () => {
  expect(profileSubject.parse({ agentCode: "10000001" })).toEqual({ agentCode: "10000001" });
  expect(() => profileSubject.parse({ agentCode: "1234567" })).toThrow();
  expect(() =>
    profileSubject.parse({ agentMobile: "9999000001", agentCode: "10000001" }),
  ).toThrow();
  expect(queueQuery.parse({ agentCode: "10000001" })).toMatchObject({ agentCode: "10000001" });
  const officerId = randomUUID();
  expect(
    filtersSchema.parse({
      from: "2026-11-01T00:00:00Z",
      until: "2026-11-02T00:00:00Z",
      agentCode: "10000001",
      officerId,
    }),
  ).toMatchObject({ agentCode: "10000001", officerId });
  for (const type of ["aadhaar_photo", "business_goods_photo", "employee_photo_with_owner"]) {
    expect(
      classifyKycReviewDocumentSchema.parse({ clientRef, expectedVersion: 1, type }),
    ).toMatchObject({ type });
  }
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
  expect(
    quickUploadInputSchema.parse({
      agentMobile: "9999000001",
      imageType: "employee_photo_with_owner",
      remarks: "Retake clear photo",
      clientRef,
      file: {
        filename: "employee.png",
        contentType: "image/png",
        sizeBytes: png.length,
        contentBase64: png.toString("base64"),
      },
    }),
  ).toMatchObject({ imageType: "employee_photo_with_owner" });
});

it("accepts per-document remarks and open reason codes on decisions, and refuses Aadhaar/PAN in remarks", () => {
  expect(
    decideKycReviewSchema.parse({
      clientRef,
      expectedVersion: 1,
      outcome: "rejected",
      remark: "See document remark",
      documents: [
        {
          documentId: "doc_12345678",
          outcome: "rejected",
          reasonCode: "CUSTOM_BLURRY",
          remark: "  Corner cropped  ",
        },
      ],
    }).documents[0],
  ).toMatchObject({
    outcome: "rejected",
    reasonCode: "CUSTOM_BLURRY",
    remark: "Corner cropped",
  });

  expect(
    decideKycReviewSchema.safeParse({
      clientRef,
      expectedVersion: 1,
      outcome: "rejected",
      remark: "See document",
      documents: [
        {
          documentId: "doc_12345678",
          outcome: "rejected",
          reasonCode: "DOCUMENT_UNREADABLE",
          remark: "Aadhaar 123456789012 visible",
        },
      ],
    }).success,
  ).toBe(false);

  expect(
    decideKycReviewSchema.safeParse({
      clientRef,
      expectedVersion: 1,
      outcome: "rejected",
      remark: "PAN ABCDE1234F invalid",
      documents: [{ documentId: "doc_12345678", outcome: "approved" }],
    }).success,
  ).toBe(false);
});

it("passes review changes through admin detail without old or new field values", async () => {
  const reviewId = "kr_review_changes_1";
  const detailWithChanges = kycReviewDetailSchema.parse({
    reviewId,
    agentId: randomUUID(),
    agentMobile: "9999000001",
    agentName: "Test Agent",
    submittedAt: "2026-12-28T00:00:00Z",
    status: "pending",
    decidedAt: null,
    version: 1,
    documentCount: 1,
    captured: [],
    documents: [],
    decisionHistory: [],
    changes: {
      sourceReviewId: "kr_review_source_0",
      documents: [{ documentId: "doc_12345678", type: "pan_card", change: "replaced" }],
      removedDocumentTypes: ["shop_photo"],
      fields: ["personal.dob"],
    },
  });
  const service = createKycService(
    {
      current: async () => [{ officer: null }],
      assignments: async () => [],
    } as never,
    {
      detail: async () => detailWithChanges,
    } as never,
  );
  const result = detailResponse.parse(
    await service.detail(
      {
        actor: { id: randomUUID(), role: "kyc_manager" } as never,
        requestId: randomUUID(),
        ip: "127.0.0.1",
      },
      reviewId,
    ),
  );
  expect(result.changes).toEqual({
    sourceReviewId: "kr_review_source_0",
    documents: [{ documentId: "doc_12345678", type: "pan_card", change: "replaced" }],
    removedDocumentTypes: ["shop_photo"],
    fields: ["personal.dob"],
  });
});

it("passes previousDecision on unchanged documents in changes and still loads old reviews without it", () => {
  const withPreviousDecision = kycReviewDetailSchema.parse({
    reviewId: "kr_review_changes_2",
    agentId: randomUUID(),
    agentMobile: "9999000001",
    agentName: "Test Agent",
    submittedAt: "2026-12-28T00:00:00Z",
    status: "pending",
    decidedAt: null,
    version: 1,
    documentCount: 2,
    captured: [],
    documents: [],
    decisionHistory: [],
    changes: {
      sourceReviewId: "kr_review_source_1",
      documents: [
        {
          documentId: "doc_12345678",
          type: "pan_card",
          change: "unchanged",
          previousDecision: { outcome: "approved" },
        },
        {
          documentId: "doc_87654321",
          type: "shop_photo",
          change: "unchanged",
          previousDecision: {
            outcome: "rejected",
            reasonCode: "BLURRY_IMAGE",
            reasonLabel: { en: "Blurry image", hi: "धुंधली तस्वीर" },
            remark: "Shop board unreadable",
            field: "shop.address",
          },
        },
      ],
      removedDocumentTypes: [],
      fields: [],
    },
  });
  expect(withPreviousDecision.changes?.documents[0]?.previousDecision).toEqual({
    outcome: "approved",
  });
  expect(withPreviousDecision.changes?.documents[1]?.previousDecision).toMatchObject({
    outcome: "rejected",
    reasonCode: "BLURRY_IMAGE",
    remark: "Shop board unreadable",
    field: "shop.address",
  });
});

it("refuses a rejection that names no rejected document and no field", () => {
  expect(
    decideKycReviewSchema.safeParse({
      clientRef,
      expectedVersion: 1,
      outcome: "rejected",
      reasonCode: "OTHER",
      remark: "Whole case rejection without target",
      documents: [{ documentId: "doc_12345678", outcome: "approved" }],
    }).success,
  ).toBe(false);

  expect(
    decideKycReviewSchema.safeParse({
      clientRef,
      expectedVersion: 1,
      outcome: "rejected",
      reasonCode: "OTHER",
      field: "personal.dob",
      remark: "DOB mismatch",
      documents: [{ documentId: "doc_12345678", outcome: "approved" }],
    }).success,
  ).toBe(true);
});
