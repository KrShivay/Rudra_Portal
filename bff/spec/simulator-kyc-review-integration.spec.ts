import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  agentKycSchema,
  kycDocumentFileSchema,
  kycReviewDetailSchema,
  kycReviewChangesPageSchema,
  kycReviewsPageSchema,
  kycReviewSummarySchema,
  type KycReviewDetail,
} from "../src/core/contract/kyc.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);
const base = "/v1/kyc/reviews";
const agents = [
  { agentId: randomUUID(), mobile: "9999000001" },
  { agentId: randomUUID(), mobile: "9999000002" },
  { agentId: randomUUID(), mobile: "9999000003" },
];

describe.skipIf(!docker)("KYC review simulator", () => {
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
    expect((await post(simulatorControlPaths.reset)).statusCode).toBe(204);
    expect((await post(simulatorControlPaths.kycReviewSeed, { agents })).statusCode).toBe(204);
  });

  const post = (url: string, payload?: object) => app.inject({ method: "POST", url, payload });
  const list = async (query: Record<string, string> = {}) => {
    const response = await app.inject({ url: base, query });
    expect(response.statusCode).toBe(200);
    return kycReviewsPageSchema.parse(response.json());
  };
  const get = async (query: Record<string, string> = {}) => {
    const { items } = await list(query);
    const response = await app.inject(`${base}/${items[0]!.reviewId}`);
    expect(response.statusCode).toBe(200);
    return kycReviewDetailSchema.parse(response.json());
  };
  const issue = (review: KycReviewDetail) => ({
    clientRef: randomUUID(),
    actorRef: "staff_17",
    expectedVersion: review.version,
  });
  const officerDecision = (review: KycReviewDetail) => ({
    ...issue(review),
    outcome: "approved",
    remark: "Verified uploaded documents.",
    documents: review.documents.map(({ documentId }) => ({ documentId, outcome: "approved" })),
  });
  const classify = (
    review: KycReviewDetail,
    documentId: string,
    payload = { ...issue(review), type: "bank_statement" },
    key = payload.clientRef,
  ) =>
    app.inject({
      method: "PUT",
      url: `${base}/${review.reviewId}/documents/${documentId}/type`,
      payload,
      headers: { "idempotency-key": key, "x-request-id": "review-classify" },
    });
  const decide = (
    review: KycReviewDetail,
    payload: Record<string, unknown> & { clientRef: string } = officerDecision(review),
  ) =>
    app.inject({
      method: "POST",
      url: `${base}/${review.reviewId}/decision`,
      payload,
      headers: { "idempotency-key": payload.clientRef, "x-request-id": "review-decide" },
    });
  const agentKyc = async (agentId: string) =>
    agentKycSchema.parse((await app.inject(`/v1/agents/${agentId}/kyc`)).json());

  const correction = (source: KycReviewDetail) => ({
    ...issue(source),
    fields: { shopAddress: "18 Sample Lane", name: "Asha Example" },
    reasonCode: "INFORMATION_MISMATCH",
    reason: "Verified against updated shop evidence.",
  });
  const correct = (
    source: KycReviewDetail,
    payload = correction(source),
    key = payload.clientRef,
  ) =>
    app.inject({
      method: "POST",
      url: `${base}/${source.reviewId}/corrections`,
      payload,
      headers: { "idempotency-key": key },
    });

  it("emits one cursor-paged event per committed final decision", async () => {
    const first = await get({ agentMobile: agents[0]!.mobile });
    const second = await get({ agentMobile: agents[1]!.mobile });
    const approved = officerDecision(first);
    const rejected = {
      ...officerDecision(second),
      outcome: "rejected",
      reasonCode: "INFORMATION_MISMATCH",
      field: "personal.dob",
    };
    expect((await decide(first, approved)).statusCode).toBe(200);
    expect((await decide(first, approved)).statusCode).toBe(200);
    expect((await decide(second, rejected)).statusCode).toBe(200);
    const feed = async (after?: string) => {
      const response = await app.inject({
        url: "/v1/kyc/review-changes",
        query: { limit: "1", ...(after && { after }) },
      });
      expect(response.statusCode).toBe(200);
      return kycReviewChangesPageSchema.parse(response.json());
    };
    const one = await feed();
    expect(one.items).toEqual([
      {
        type: "kyc_review_decided",
        reviewId: first.reviewId,
        agentId: first.agentId,
        applicationId: null,
        applicationKind: null,
        outcome: "approved",
        agentType: "agent",
        distributorRef: null,
      },
    ]);
    const two = await feed(one.nextCursor);
    expect(two.items).toMatchObject([{ reviewId: second.reviewId, outcome: "rejected" }]);
    expect(await feed(two.nextCursor)).toEqual({ items: [], nextCursor: two.nextCursor });
    expect((await app.inject("/v1/kyc/review-changes?after=invalid")).statusCode).toBe(422);
  });

  it("opens exactly one pending correction with verified replacement bytes and publishes only after approval", async () => {
    const mobile = { agentMobile: agents[0]!.mobile };
    const open = await get(mobile);
    expect((await decide(open)).statusCode).toBe(200);
    const source = await get(mobile);
    const file = source.documents[0]!;
    const fileContent = kycDocumentFileSchema.parse(
      (await app.inject(`${base}/${source.reviewId}/documents/${file.documentId}`)).json(),
    );
    const request = { ...correction(source), replacements: [fileContent] };
    const [first, retry] = await Promise.all([correct(source, request), correct(source, request)]);
    expect(first.statusCode, first.body).toBe(200);
    expect(retry.json()).toEqual(first.json());
    expect((await correct(source, { ...request, reason: "Changed the reason" })).json().code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );

    const pending = await get(mobile);
    expect(pending.reviewId).not.toBe(source.reviewId);
    expect(pending).toMatchObject({
      status: "pending",
      agentName: "Asha Example",
      version: 1,
      correction: {
        sourceReviewId: source.reviewId,
        actorRef: request.actorRef,
        reason: request.reason,
      },
    });
    const replacement = pending.documents[0]!;
    expect(replacement.documentId).not.toBe(file.documentId);
    expect(replacement).toMatchObject({ type: file.type, status: "pending", reasonCode: null });
    expect(
      (await app.inject(`${base}/${pending.reviewId}/documents/${replacement.documentId}`)).json(),
    ).toMatchObject({ contentBase64: fileContent.contentBase64 });
    expect((await app.inject(`${base}/${source.reviewId}`)).json()).toEqual(source);
    expect((await list(mobile)).items).toHaveLength(2);
    expect((await agentKyc(source.agentId)).status).toBe("in_progress");

    const recordPath = `/v1/agents/${source.agentId}/kyc/record`;
    expect((await app.inject(recordPath)).body).not.toContain("18 Sample Lane");
    expect((await decide(pending)).statusCode).toBe(200);
    expect((await agentKyc(source.agentId)).status).toBe("verified");
    expect((await app.inject(recordPath)).body).toContain("18 Sample Lane");
    const stale = await correct(source);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("KYC_REVIEW_VERSION_MISMATCH");
  });

  it("rejects correction attempts while a review is open, on stale version and on invalid evidence", async () => {
    const mobile = { agentMobile: agents[0]!.mobile };
    const open = await get(mobile);
    const conflict = await correct(open);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().code).toBe("KYC_REVIEW_OPEN");
    expect((await decide(open)).statusCode).toBe(200);
    const source = await get(mobile);
    const request = correction(source);
    const stale = await correct(source, { ...request, expectedVersion: open.version });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("KYC_REVIEW_VERSION_MISMATCH");
    const invalid = [
      { ...request, reasonCode: "UNKNOWN_REASON" },
      { ...request, fields: { ...request.fields, dob: new Date().toISOString().slice(0, 10) } },
      {
        ...request,
        replacements: [
          {
            documentId: source.documents[0]!.documentId,
            contentType: "application/pdf",
            filename: "bad.pdf",
            sizeBytes: 3,
            contentBase64: "YWJj",
          },
        ],
      },
    ];
    for (const payload of invalid) expect((await correct(source, payload)).statusCode).toBe(422);
    expect((await correct(source, request, randomUUID())).statusCode).toBe(422);
    expect((await list(mobile)).items).toHaveLength(1);
  });

  it("filters summaries by status, exact mobile, exact PAN and inclusive submission date, with opaque pagination", async () => {
    const query = { status: "pending", limit: "2" };
    const first = await list(query);
    const second = await list({ ...query, cursor: first.nextCursor! });
    expect(first.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const summaries = [...first.items, ...second.items];
    expect(summaries.map((item) => item.agentMobile)).toEqual(agents.map((agent) => agent.mobile));
    const latest = summaries[0]!;
    expect(latest.agentPanMasked).toBe("XXXXXX231F");
    const day = latest.submittedAt.slice(0, 10);
    expect((await list({ submittedFrom: day, submittedTo: day })).items).toEqual([latest]);
    expect((await list({ agentMobile: latest.agentMobile })).items).toEqual([latest]);
    expect((await list({ agentPan: "ABCDE1231F" })).items).toEqual([latest]);
    expect((await list({ agentPan: "ZZZZZ9999Z" })).items).toEqual([]);
    expect((await list({ agentMobile: "9999000006" })).items).toEqual([]);
    expect((await list({ status: "approved" })).items).toEqual([]);
    const raw = (await app.inject({ url: base, query })).json();
    expect(Object.keys(raw.items[0]).sort()).toEqual(Object.keys(latest).sort());
    expect(JSON.stringify(raw)).not.toMatch(/aadhaar|pan_card|captured|ABCDE1231F/);
    const invalidQueries: Record<string, string>[] = [
      { cursor: "not-a-cursor" },
      { submittedFrom: "2026-01-01", submittedTo: "2026-02-01" },
      { agentMobile: "999900" },
      { agentPan: "abcde1231f" },
      { agentMobile: latest.agentMobile, agentPan: "ABCDE1231F" },
    ];
    for (const invalidQuery of invalidQueries)
      expect((await app.inject({ url: base, query: invalidQuery })).statusCode).toBe(422);

    const lookupByPan = await app.inject({
      method: "POST",
      url: "/v1/agents/lookup",
      payload: { pan: "ABCDE1231F" },
    });
    expect(lookupByPan.statusCode).toBe(200);
    expect(lookupByPan.headers["cache-control"]).toBe("no-store");
    expect(lookupByPan.json()).toEqual({
      agentId: latest.agentId,
      mobile: latest.agentMobile,
      mobileMasked: "XXXXXX0001",
      panMasked: "XXXXXX231F",
      name: latest.agentName,
      status: "pending",
    });
    expect(lookupByPan.body).not.toContain("ABCDE1231F");

    const lookupByMobile = await app.inject({
      method: "POST",
      url: "/v1/agents/lookup",
      payload: { mobile: latest.agentMobile },
    });
    expect(lookupByMobile.statusCode).toBe(200);
    expect(lookupByMobile.json()).toEqual(lookupByPan.json());

    expect(
      (
        await app.inject({
          method: "POST",
          url: "/v1/agents/lookup",
          payload: { pan: "ZZZZZ9999Z" },
        })
      ).statusCode,
    ).toBe(404);
    for (const badBody of [
      {},
      { mobile: latest.agentMobile, pan: "ABCDE1231F" },
      { pan: "abcde1231f" },
    ])
      expect(
        (await app.inject({ method: "POST", url: "/v1/agents/lookup", payload: badBody }))
          .statusCode,
      ).toBe(422);
  });

  it("shows masked captured identifiers and returns only the requested review's verified files", async () => {
    const review = await get();
    const other = await get({ agentMobile: agents[1]!.mobile });
    expect(review.status).toBe("pending");
    expect(review.decisionHistory).toEqual([]);
    expect(review.documents).toHaveLength(review.documentCount);
    for (const [key, pattern] of [
      ["aadhaar", /^X{8}[0-9]{4}$/],
      ["pan", /^X{6}[0-9]{3}[A-Z]$/],
    ] as const) {
      const number = review.captured
        .find((section) => section.key === key)
        ?.fields.find((field) => field.key === "number");
      expect(number).toMatchObject({ masked: true, value: expect.stringMatching(pattern) });
    }
    for (const type of ["image/png", "application/pdf"] as const) {
      const doc = review.documents.find((doc) => doc.contentType === type)!;
      const path = `${base}/${review.reviewId}/documents/${doc.documentId}`;
      const response = await app.inject({ url: path, headers: { "x-request-id": "review-file" } });
      expect(response.statusCode).toBe(200);
      expect(response.headers).toMatchObject({
        "cache-control": "no-store",
        "x-request-id": "review-file",
      });
      const file = kycDocumentFileSchema.parse(response.json());
      expect(file).toMatchObject({
        documentId: doc.documentId,
        contentType: type,
        sizeBytes: doc.sizeBytes,
      });
      const bytes = Buffer.from(file.contentBase64, "base64");
      expect(bytes.length).toBe(doc.sizeBytes);
      expect(
        type === "image/png"
          ? bytes.subarray(0, 8).toString("hex")
          : bytes.subarray(0, 5).toString(),
      ).toBe(type === "image/png" ? "89504e470d0a1a0a" : "%PDF-");
    }
    expect(
      (
        await app.inject(`${base}/${review.reviewId}/documents/${other.documents[0]!.documentId}`)
      ).json().code,
    ).toBe("KYC_DOCUMENT_NOT_FOUND");
    expect((await app.inject(`${base}/kr_unknown`)).json().code).toBe("KYC_REVIEW_NOT_FOUND");
  });

  it("refuses review files whose stored type or size does not match the bytes", async () => {
    const review = await get();
    const pdf = review.documents.find((doc) => doc.contentType === "application/pdf")!;
    const path = `${base}/${review.reviewId}/documents/${pdf.documentId}`;
    const file = kycDocumentFileSchema.parse((await app.inject(path)).json());
    for (const corrupt of [
      { ...file, sizeBytes: file.sizeBytes + 1 },
      { ...file, contentType: "image/png" },
    ]) {
      await store.sql`update kyc_reviews set files = jsonb_set(files, array[${pdf.documentId}]::text[], ${store.sql.json(corrupt)})
        where review_id=${review.reviewId}`;
      const response = await app.inject(path);
      expect(response.statusCode).toBe(503);
      expect(response.headers["retry-after"]).toBe("5");
      expect(response.json().code).toBe("SERVICE_UNAVAILABLE");
    }
  });

  it("classifies an open document, audits the write, and rejects stale versions and changed replays", async () => {
    const review = await get();
    const doc = review.documents[0]!;
    const payload = { ...issue(review), type: "classified_photo" };
    expect((await classify(review, doc.documentId, payload, randomUUID())).statusCode).toBe(422);
    const classified = await classify(review, doc.documentId, payload);
    expect(classified.statusCode).toBe(200);
    expect(classified.headers["x-request-id"]).toBe("review-classify");
    expect(classified.json()).toMatchObject({
      version: 2,
      document: { documentId: doc.documentId, type: "classified_photo", status: "pending" },
    });
    expect((await classify(review, doc.documentId, payload)).json()).toEqual(classified.json());
    expect(
      (await classify(review, doc.documentId, { ...payload, type: "other_photo" })).json().code,
    ).toBe("IDEMPOTENCY_CONFLICT");
    expect((await decide(review)).json().code).toBe("KYC_REVIEW_VERSION_MISMATCH");
    expect((await classify(review, doc.documentId)).json().code).toBe(
      "KYC_REVIEW_VERSION_MISMATCH",
    );
    const receipts = await store.sql`select actor_ref, action from kyc_review_writes
      where review_id=${review.reviewId}`;
    expect(Array.from(receipts)).toEqual([
      { actor_ref: payload.actorRef, action: `classify:${doc.documentId}` },
    ]);
    const updated = await get();
    expect(updated.documents[0]!.type).toBe("classified_photo");
    expect(
      (await classify(updated, "d_invalid", { ...issue(updated), type: "bank_proof" })).statusCode,
    ).toBe(404);
  });

  it("commits approval and agent KYC atomically and returns 409 for a concurrent second decision or edit", async () => {
    const review = await get();
    const first = officerDecision(review);
    const second = officerDecision(review);
    const results = await Promise.all([decide(review, first), decide(review, second)]);
    expect(results.map((result) => result.statusCode).sort()).toEqual([200, 409]);
    const winner = results.findIndex((result) => result.statusCode === 200);
    const approved = kycReviewSummarySchema.parse(results[winner]!.json());
    expect(approved).toMatchObject({
      status: "approved",
      version: 2,
      decidedAt: expect.any(String),
    });
    expect(results[1 - winner]!.json().code).toBe("KYC_REVIEW_CLOSED");
    expect((await decide(review, winner === 0 ? first : second)).json()).toEqual(approved);
    expect(await agentKyc(review.agentId)).toMatchObject({
      status: "verified",
      verifiedAt: approved.decidedAt,
      rekycDueAt: expect.any(String),
      reason: null,
    });
    const closed = await get({ status: "approved" });
    expect(closed.decisionHistory).toMatchObject([
      {
        outcome: "approved",
        reasonCode: null,
        actorRef: first.actorRef,
        remark: first.remark,
        version: 2,
      },
    ]);
    expect(closed.documents.every((doc) => doc.status === "approved")).toBe(true);
    const edit = await classify(closed, closed.documents[0]!.documentId);
    expect([edit.statusCode, edit.json().code]).toEqual([409, "KYC_REVIEW_CLOSED"]);
  });

  it("rejects invalid document sets, approved duplicate types, invalid reasons and missing remarks without mutating", async () => {
    const review = await get();
    const approved = officerDecision(review);
    const docs = approved.documents;
    const rejected = [
      { ...docs[0]!, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" },
      ...docs.slice(1),
    ];
    const other = await get({ agentMobile: agents[1]!.mobile });
    for (const payload of [
      {
        ...approved,
        documents: [{ ...docs[0]!, documentId: other.documents[0]!.documentId }, ...docs.slice(1)],
      },
      { ...approved, documents: docs.slice(1) },
      { ...approved, documents: [docs[0]!, ...docs.slice(0, -1)] },
      { ...approved, documents: rejected },
      { ...approved, outcome: "rejected" },
      { ...approved, outcome: "rejected", reasonCode: "UNKNOWN_REASON" },
      { ...approved, remark: "  " },
      { ...approved, remark: undefined },
    ]) {
      const res = await decide(review, payload);
      expect([res.statusCode, res.json().code]).toEqual([422, "VALIDATION_ERROR"]);
    }
    expect(await get()).toEqual(review);
    expect(
      (
        await classify(review, docs[0]!.documentId, {
          ...issue(review),
          type: review.documents[1]!.type,
        })
      ).statusCode,
    ).toBe(200);
    const updated = await get();
    expect((await decide(updated)).statusCode).toBe(422);
    expect(await get()).toEqual(updated);
    expect((await agentKyc(review.agentId)).status).toBe("not_started");
  });

  it("records document and case rejection reasons from the catalogue", async () => {
    const catalogue = (await app.inject("/v1/kyc/reasons")).json().items;
    for (const [index, code] of ["DOCUMENT_UNREADABLE", "INFORMATION_MISMATCH"].entries()) {
      const review = await get({ agentMobile: agents[index]!.mobile });
      const approved = officerDecision(review);
      const payload =
        index === 0
          ? {
              ...approved,
              outcome: "rejected",
              documents: [
                { ...approved.documents[0]!, outcome: "rejected", reasonCode: code },
                ...approved.documents.slice(1),
              ],
            }
          : { ...approved, outcome: "rejected", reasonCode: code, field: "personal.dob" };
      expect((await decide(review, payload)).statusCode).toBe(200);
      const summary = (await list({ status: "rejected", agentMobile: review.agentMobile }))
        .items[0]!;
      expect(summary).toMatchObject({ reviewId: review.reviewId, version: 2 });
      const closed = await get({ status: "rejected", agentMobile: review.agentMobile });
      expect(closed.decisionHistory).toMatchObject([
        { outcome: "rejected", reasonCode: index === 0 ? null : code },
      ]);
      expect(closed.documents[0]).toMatchObject({
        status: index === 0 ? "rejected" : "approved",
        reasonCode: index === 0 ? code : null,
      });
      expect(await agentKyc(review.agentId)).toMatchObject({
        status: "rejected",
        verifiedAt: null,
        reason: {
          code,
          message: catalogue.find((item: { code: string }) => item.code === code)!.label,
        },
      });
    }
  });

  it("clears review state and write receipts only for the requested fixtures, then reseeds pending", async () => {
    const review = await get();
    const other = await get({ agentMobile: agents[1]!.mobile });
    const payload = officerDecision(review);
    expect((await decide(review, payload)).statusCode).toBe(200);
    expect(
      (await post(simulatorControlPaths.fixturesReset, { agentIds: [review.agentId] })).statusCode,
    ).toBe(204);
    expect((await app.inject(`${base}/${review.reviewId}`)).statusCode).toBe(404);
    expect(await get({ agentMobile: other.agentMobile })).toEqual(other);
    expect((await agentKyc(review.agentId)).status).toBe("not_started");
    expect((await post(simulatorControlPaths.kycReviewSeed, { agents })).statusCode).toBe(204);
    const reseeded = await get();
    expect(reseeded).toMatchObject({
      reviewId: review.reviewId,
      version: 1,
      status: "pending",
      decisionHistory: [],
    });
    expect((await decide(reseeded, payload)).statusCode).toBe(200);
  });

  it("manages the reason catalogue with versions/idempotency, resolves labels, and refuses retired codes for new decisions", async () => {
    const createKey = randomUUID();
    const createBody = {
      clientRef: createKey,
      actorRef: "admin_1",
      code: "CUSTOM_GLARE_ON_ID",
      labelEn: "Flash glare on ID",
      labelHi: "आईडी पर चमक है",
      scope: "document",
    };
    const created = await app.inject({
      method: "POST",
      url: "/v1/kyc/reasons",
      headers: { "idempotency-key": createKey },
      payload: createBody,
    });
    expect(created.statusCode).toBe(200);
    expect(created.json()).toMatchObject({
      code: "CUSTOM_GLARE_ON_ID",
      label: "Flash glare on ID",
      labelEn: "Flash glare on ID",
      labelHi: "आईडी पर चमक है",
      status: "active",
      scope: "document",
      version: 1,
    });
    const replayedCreate = await app.inject({
      method: "POST",
      url: "/v1/kyc/reasons",
      headers: { "idempotency-key": createKey },
      payload: createBody,
    });
    expect(replayedCreate.statusCode).toBe(200);
    expect(replayedCreate.json()).toEqual(created.json());

    const editRes = await app.inject({
      method: "PUT",
      url: "/v1/kyc/reasons/CUSTOM_GLARE_ON_ID",
      headers: { "idempotency-key": randomUUID() },
      payload: {
        clientRef: randomUUID(),
        actorRef: "admin_1",
        expectedVersion: 1,
        labelEn: "Strong glare on ID",
        labelHi: "आईडी पर तेज़ चमक",
      },
    });
    // idempotency-key mismatch returns 422
    expect(editRes.statusCode).toBe(422);

    const editKey = randomUUID();
    const edited = await app.inject({
      method: "PUT",
      url: "/v1/kyc/reasons/CUSTOM_GLARE_ON_ID",
      headers: { "idempotency-key": editKey },
      payload: {
        clientRef: editKey,
        actorRef: "admin_1",
        expectedVersion: 1,
        labelEn: "Strong glare on ID",
        labelHi: "आईडी पर तेज़ चमक",
      },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ version: 2, labelEn: "Strong glare on ID" });

    // Stale version -> 409
    const staleKey = randomUUID();
    const stale = await app.inject({
      method: "PUT",
      url: "/v1/kyc/reasons/CUSTOM_GLARE_ON_ID",
      headers: { "idempotency-key": staleKey },
      payload: {
        clientRef: staleKey,
        actorRef: "admin_1",
        expectedVersion: 1,
        labelEn: "Stale",
        labelHi: "पुराना",
      },
    });
    expect(stale.statusCode).toBe(409);

    // Reject a document with the new code and a remark
    const review = await get({ agentMobile: agents[0]!.mobile });
    const approved = officerDecision(review);
    const decideRes = await decide(review, {
      ...approved,
      outcome: "rejected",
      documents: [
        {
          ...approved.documents[0]!,
          outcome: "rejected",
          reasonCode: "CUSTOM_GLARE_ON_ID",
          remark: "Retake without flash",
        },
        ...approved.documents.slice(1),
      ],
    });
    expect(decideRes.statusCode).toBe(200);
    const closed = await get({ status: "rejected", agentMobile: review.agentMobile });
    expect(closed.documents[0]).toMatchObject({
      reasonCode: "CUSTOM_GLARE_ON_ID",
      reasonLabel: { en: "Strong glare on ID", hi: "आईडी पर तेज़ चमक" },
      remark: "Retake without flash",
    });

    // Retire the reason
    const retireKey = randomUUID();
    const retired = await app.inject({
      method: "POST",
      url: "/v1/kyc/reasons/CUSTOM_GLARE_ON_ID/retire",
      headers: { "idempotency-key": retireKey },
      payload: { clientRef: retireKey, actorRef: "admin_1", expectedVersion: 2 },
    });
    expect(retired.statusCode).toBe(200);
    expect(retired.json()).toMatchObject({ status: "retired", version: 3 });

    // Default list omits retired; includeRetired=true includes it
    const activeList = (await app.inject("/v1/kyc/reasons")).json().items;
    expect(activeList.some((r: { code: string }) => r.code === "CUSTOM_GLARE_ON_ID")).toBe(false);
    const fullList = (await app.inject("/v1/kyc/reasons?includeRetired=true")).json().items;
    expect(fullList.some((r: { code: string }) => r.code === "CUSTOM_GLARE_ON_ID")).toBe(true);

    // Retired code refused for new decision (422), but old case still returns its label
    const review2 = await get({ agentMobile: agents[1]!.mobile });
    const approved2 = officerDecision(review2);
    const refused = await decide(review2, {
      ...approved2,
      outcome: "rejected",
      documents: [
        { ...approved2.documents[0]!, outcome: "rejected", reasonCode: "CUSTOM_GLARE_ON_ID" },
        ...approved2.documents.slice(1),
      ],
    });
    expect(refused.statusCode).toBe(422);
    const oldCaseAgain = await get({ status: "rejected", agentMobile: review.agentMobile });
    expect(oldCaseAgain.documents[0]?.reasonLabel).toEqual({
      en: "Strong glare on ID",
      hi: "आईडी पर तेज़ चमक",
    });

    // Restore works
    const restoreKey = randomUUID();
    const restored = await app.inject({
      method: "POST",
      url: "/v1/kyc/reasons/CUSTOM_GLARE_ON_ID/restore",
      headers: { "idempotency-key": restoreKey },
      payload: { clientRef: restoreKey, actorRef: "admin_1", expectedVersion: 3 },
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json()).toMatchObject({ status: "active", version: 4 });
  });

  it("tracks review changes across document replacement, field edits, unchanged resubmissions, rounds, and replays", async () => {
    const first = await get({ agentMobile: agents[0]!.mobile });
    expect(first.changes).toBeUndefined();

    // Close first review as rejected so we can submit a correction
    const rejectedPayload = {
      ...officerDecision(first),
      outcome: "rejected",
      reasonCode: "INFORMATION_MISMATCH",
      field: "personal.dob",
    };
    expect((await decide(first, rejectedPayload)).statusCode).toBe(200);

    // 1. Replace one document with new bytes + change one field (dob); remaining docs are unchanged
    const sourceFile = kycDocumentFileSchema.parse(
      (
        await app.inject(`${base}/${first.reviewId}/documents/${first.documents[0]!.documentId}`)
      ).json(),
    );
    const pngB = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7, 6]);
    const round1Key = randomUUID();
    const round1Res = await app.inject({
      method: "POST",
      url: `${base}/${first.reviewId}/corrections`,
      headers: { "idempotency-key": round1Key },
      payload: {
        clientRef: round1Key,
        actorRef: "staff_e1",
        expectedVersion: 2,
        reasonCode: "INFORMATION_MISMATCH",
        reason: "Updated DOB and first document",
        fields: { dob: "1992-05-14" },
        replacements: [
          {
            ...sourceFile,
            filename: "replaced-doc.png",
            sizeBytes: pngB.length,
            contentBase64: pngB.toString("base64"),
          },
        ],
      },
    });
    expect(round1Res.statusCode).toBe(200);

    // Replay returns identical response
    const round1Replay = await app.inject({
      method: "POST",
      url: `${base}/${first.reviewId}/corrections`,
      headers: { "idempotency-key": round1Key },
      payload: {
        clientRef: round1Key,
        actorRef: "staff_e1",
        expectedVersion: 2,
        reasonCode: "INFORMATION_MISMATCH",
        reason: "Updated DOB and first document",
        fields: { dob: "1992-05-14" },
        replacements: [
          {
            ...sourceFile,
            filename: "replaced-doc.png",
            sizeBytes: pngB.length,
            contentBase64: pngB.toString("base64"),
          },
        ],
      },
    });
    expect(round1Replay.statusCode).toBe(200);
    expect(round1Replay.json()).toEqual(round1Res.json());

    const round1Detail = await get({ agentMobile: agents[0]!.mobile, status: "pending" });
    expect(round1Detail.changes).toBeDefined();
    expect(round1Detail.changes?.sourceReviewId).toBe(first.reviewId);
    expect(round1Detail.changes?.fields).toEqual(["personal.dob"]);
    expect(round1Detail.changes?.removedDocumentTypes).toEqual([]);
    expect(round1Detail.changes?.documents[0]?.change).toBe("replaced");
    for (const docChange of round1Detail.changes?.documents.slice(1) ?? []) {
      expect(docChange.change).toBe("unchanged");
    }

    // Reject round 1 and submit round 2 with identical bytes (nothing changed) -> marked unchanged, compares against round1Detail
    expect(
      (
        await decide(round1Detail, {
          ...officerDecision(round1Detail),
          outcome: "rejected",
          reasonCode: "DOCUMENT_UNREADABLE",
          field: "personal.dob",
        })
      ).statusCode,
    ).toBe(200);
    const round1File0 = kycDocumentFileSchema.parse(
      (
        await app.inject(
          `${base}/${round1Detail.reviewId}/documents/${round1Detail.documents[0]!.documentId}`,
        )
      ).json(),
    );
    const round2Key = randomUUID();
    const round2Res = await app.inject({
      method: "POST",
      url: `${base}/${round1Detail.reviewId}/corrections`,
      headers: { "idempotency-key": round2Key },
      payload: {
        clientRef: round2Key,
        actorRef: "staff_e2",
        expectedVersion: 2,
        reasonCode: "DOCUMENT_UNREADABLE",
        reason: "Resubmitted unchanged",
        fields: { dob: "1992-05-14" },
        replacements: [{ ...round1File0, filename: "same-bytes-new-name.png" }],
      },
    });
    expect(round2Res.statusCode).toBe(200);
    const round2Detail = await get({ agentMobile: agents[0]!.mobile, status: "pending" });
    expect(round2Detail.changes?.sourceReviewId).toBe(round1Detail.reviewId);
    expect(round2Detail.changes?.fields).toEqual([]);
    expect(round2Detail.changes?.previousField).toBe("personal.dob");
    expect(round2Detail.changes?.documents.every((d) => d.change === "unchanged")).toBe(true);

    // Old stored review without changes column populated still loads cleanly
    await store.sql`update kyc_reviews set changes = null where review_id = ${first.reviewId}`;
    const legacyReload = kycReviewDetailSchema.parse(
      (await app.inject(`${base}/${first.reviewId}`)).json(),
    );
    expect(legacyReload.changes).toBeUndefined();
  });

  it("ONB-2 G follow-ups: previousDecision on unchanged docs, OTHER retire protection, specific reason errors, and targetless rejection", async () => {
    const first = await get();
    // 1. Rejection that names no rejected document and no field is refused
    const targetless = await decide(first, {
      ...officerDecision(first),
      outcome: "rejected",
      reasonCode: "OTHER",
      remark: "Whole case rejection without target",
      documents: first.documents.map((doc) => ({
        documentId: doc.documentId,
        outcome: "approved",
      })),
    });
    expect(targetless.statusCode).toBe(422);

    // 2. Unknown reason in decision gets KYC_REASON_UNKNOWN
    const unknownReason = await decide(first, {
      ...officerDecision(first),
      outcome: "rejected",
      reasonCode: "NONEXISTENT_REASON_XYZ",
      remark: "Unknown reason check",
      documents: first.documents.map((doc, i) =>
        i === 0
          ? {
              documentId: doc.documentId,
              outcome: "rejected",
              reasonCode: "NONEXISTENT_REASON_XYZ",
            }
          : { documentId: doc.documentId, outcome: "approved" },
      ),
    });
    expect(unknownReason.statusCode).toBe(422);
    expect(unknownReason.json().code).toBe("KYC_REASON_UNKNOWN");

    // 3. Refuses to retire OTHER with KYC_REASON_PROTECTED
    const retireOtherKey = randomUUID();
    const retireOther = await app.inject({
      method: "POST",
      url: "/v1/kyc/reasons/OTHER/retire",
      headers: { "idempotency-key": retireOtherKey },
      payload: {
        clientRef: retireOtherKey,
        actorRef: "staff_g1",
        expectedVersion: 1,
      },
    });
    expect(retireOther.statusCode).toBe(422);
    expect(retireOther.json().code).toBe("KYC_REASON_PROTECTED");

    // 4. Create + retire a custom reason, then use it in a decision -> KYC_REASON_RETIRED
    const customCode = "TEMP_RETIRED_REASON";
    const createKey = randomUUID();
    const createdReason = await app.inject({
      method: "POST",
      url: "/v1/kyc/reasons",
      headers: { "idempotency-key": createKey },
      payload: {
        clientRef: createKey,
        actorRef: "staff_g1",
        code: customCode,
        labelEn: "Temp reason",
        labelHi: "अस्थायी कारण",
        scope: "both",
      },
    });
    expect(createdReason.statusCode).toBe(200);
    const retireKey = randomUUID();
    const retiredReason = await app.inject({
      method: "POST",
      url: `/v1/kyc/reasons/${customCode}/retire`,
      headers: { "idempotency-key": retireKey },
      payload: {
        clientRef: retireKey,
        actorRef: "staff_g1",
        expectedVersion: 1,
      },
    });
    expect(retiredReason.statusCode).toBe(200);

    const retiredDecision = await decide(first, {
      ...officerDecision(first),
      outcome: "rejected",
      reasonCode: customCode,
      remark: "Retired reason check",
      documents: first.documents.map((doc, i) =>
        i === 0
          ? { documentId: doc.documentId, outcome: "rejected", reasonCode: customCode }
          : { documentId: doc.documentId, outcome: "approved" },
      ),
    });
    expect(retiredDecision.statusCode).toBe(422);
    expect(retiredDecision.json().code).toBe("KYC_REASON_RETIRED");

    // 5. Reject doc[0] with remark+field, approve doc[1..], then correct doc[0] -> unchanged docs carry previousDecision
    const rejRes = await decide(first, {
      ...officerDecision(first),
      outcome: "rejected",
      remark: "Check doc 0",
      documents: first.documents.map((doc, i) =>
        i === 0
          ? {
              documentId: doc.documentId,
              outcome: "rejected",
              reasonCode: "DOCUMENT_UNREADABLE",
              remark: "Blurry corner",
              field: "shop.address",
            }
          : { documentId: doc.documentId, outcome: "approved" },
      ),
    });
    expect(rejRes.statusCode).toBe(200);

    const file0 = kycDocumentFileSchema.parse(
      (
        await app.inject(`${base}/${first.reviewId}/documents/${first.documents[0]!.documentId}`)
      ).json(),
    );
    const corrKey = randomUUID();
    const corrRes = await app.inject({
      method: "POST",
      url: `${base}/${first.reviewId}/corrections`,
      headers: { "idempotency-key": corrKey },
      payload: {
        clientRef: corrKey,
        actorRef: "staff_g2",
        expectedVersion: 2,
        reasonCode: "OTHER",
        reason: "Updated doc 0",
        fields: {},
        replacements: [
          {
            ...file0,
            contentBase64: Buffer.concat([
              Buffer.from(file0.contentBase64, "base64"),
              Buffer.from("updated"),
            ]).toString("base64"),
            sizeBytes: file0.sizeBytes + 7,
          },
        ],
      },
    });
    expect(corrRes.statusCode).toBe(200);
    const nextDetail = await get({ agentMobile: agents[0]!.mobile, status: "pending" });
    expect(nextDetail.changes?.documents[0]?.change).toBe("replaced");
    expect(nextDetail.changes?.documents[0]?.previousDecision).toBeUndefined();
    for (const unchangedDoc of nextDetail.changes?.documents.slice(1) ?? []) {
      expect(unchangedDoc.change).toBe("unchanged");
      expect(unchangedDoc.previousDecision).toEqual({ outcome: "approved" });
    }

    // Old stored review with changes lacking previousDecision still loads cleanly
    const strippedChanges = {
      ...nextDetail.changes!,
      documents: nextDetail.changes!.documents.map(({ documentId, type, change }) => ({
        documentId,
        type,
        change,
      })),
    };
    await store.sql`update kyc_reviews set changes = ${store.sql.json(strippedChanges)} where review_id = ${nextDetail.reviewId}`;
    const oldChangesDetail = kycReviewDetailSchema.parse(
      (await app.inject(`${base}/${nextDetail.reviewId}`)).json(),
    );
    expect(oldChangesDetail.changes?.documents[1]?.previousDecision).toBeUndefined();
  });
});
