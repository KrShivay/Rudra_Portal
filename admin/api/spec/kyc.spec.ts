import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createCoreReviews } from "../src/modules/kyc/core.js";
import { reportCsv, verifiedDocument } from "../src/modules/kyc/content.js";
import {
  decodeCursor,
  encodeCursor,
  instantRange,
  openCasesQuery,
  queueQuery,
  dashboardQuery,
  submissionRange,
} from "../src/modules/kyc/schemas.js";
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

it("validates officer mobile search and manager open-cases filters", () => {
  expect(queueQuery.parse({ agentMobile: "9876543210" }).agentMobile).toBe("9876543210");
  expect(queueQuery.safeParse({ agentMobile: "1234567890" }).success).toBe(false);
  expect(queueQuery.safeParse({ agentMobile: "98765" }).success).toBe(false);
  expect(openCasesQuery.parse({ unassigned: "true" }).unassigned).toBe("true");
  expect(openCasesQuery.parse({ officerId: randomUUID() }).unassigned).toBe("false");
  expect(openCasesQuery.safeParse({ officerId: randomUUID(), unassigned: "true" }).success).toBe(
    false,
  );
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
