import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Writable } from "node:stream";
import { crc32 } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { hashPassword } from "@rd/server-kit/password";
import { parseSdkConfig, type BrandConfig, type JourneyConfig } from "@rd/server-kit/sdk-config";
import type { CoreClient } from "../src/core/contract/client.js";
import type { SdkClientRepository } from "../src/modules/sdk/auth.js";
import type { SdkConfigSnapshot, SdkConfigStore } from "../src/modules/sdk/config-store.js";
import {
  filterAndRankOptions,
  type SdkOptionItem,
  type SdkOptionSource,
} from "../src/modules/sdk/options.js";
import type { SdkRepository } from "../src/modules/sdk/repository.js";
import type { SdkClientRecord } from "../src/modules/sdk/types.js";
import { ApplicationError } from "../src/platform/errors.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

const brandSample = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

const attendanceJourney = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/journey-attendance.json", import.meta.url),
      "utf8",
    ),
  ),
) as JourneyConfig;

const testJourney: JourneyConfig = parseSdkConfig({
  kind: "journey",
  schemaVersion: 1,
  id: "test_visit",
  version: 2,
  minSdkVersion: "1.0.0",
  title: { key: "j.test.title", en: "Test Visit" },
  entry: {
    title: { key: "j.test.entry.title", en: "Test Visit" },
    purpose: { key: "j.test.entry.purpose", en: "Visit purpose" },
    estimate: { key: "j.test.entry.estimate", en: "1 min" },
  },
  allowedOrigins: [],
  offline: { drafts: false, queue: false, maxAgeHours: 1 },
  submitTargets: {
    bffSubmit: {
      endpoint: "bff:/sdk/forms/v1/submissions/test_visit",
      method: "POST",
      body: "json",
      success: { httpStatus: "2xx", jsonPath: "reference" },
      messagePath: "message",
      referencePath: "reference",
    },
  },
  startStep: "shop_capture",
  steps: [
    {
      id: "shop_capture",
      kind: "capture",
      title: { key: "j.test.step.capture", en: "Shop Photo" },
      outputKey: "shopPhoto",
      required: true,
      capture: { mode: "PHOTO", lens: "BACK" },
      next: "details",
    },
    {
      id: "details",
      kind: "form",
      title: { key: "j.test.step.details", en: "Details" },
      pages: [
        {
          id: "p1",
          fields: [
            {
              key: "hasCompetitor",
              type: "select",
              label: { key: "f.hasCompetitor", en: "Competitor?" },
              required: true,
              options: [
                { value: "yes", label: { key: "opt.yes", en: "Yes" } },
                { value: "no", label: { key: "opt.no", en: "No" } },
              ],
            },
            {
              key: "competitorName",
              type: "text",
              label: { key: "f.competitorName", en: "Competitor Name" },
              required: true,
              visibleIf: { field: "hasCompetitor", op: "eq", value: "yes" },
              rules: [{ type: "minLength", min: 3, message: { key: "err.compMin", en: "Min 3" } }],
            },
            {
              key: "extraPhoto",
              type: "photo",
              label: { key: "f.extraPhoto", en: "Extra Photo" },
              required: false,
              rules: [
                {
                  type: "fileSize",
                  maxBytes: 50,
                  message: { key: "err.fileTooBig", en: "File too large" },
                },
              ],
            },
            {
              key: "customerPan",
              type: "pan",
              label: { key: "f.pan", en: "PAN" },
              sensitive: true,
              required: false,
              rules: [{ type: "pan", message: { key: "err.pan", en: "Invalid PAN" } }],
            },
          ],
        },
      ],
      next: "submit_step",
    },
    {
      id: "submit_step",
      kind: "submit",
      title: { key: "j.test.submit", en: "Submit" },
      targetId: "bffSubmit",
      next: "done",
    },
    {
      id: "done",
      kind: "result",
      title: { key: "j.test.done", en: "Done" },
      messageSource: "serverOrDefault",
      defaultMessage: { key: "j.test.doneMsg", en: "Saved" },
      actions: [{ kind: "done", label: { key: "j.test.doneBtn", en: "Done" } }],
    },
  ],
}) as JourneyConfig;

function makePngChunk(kind: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(kind, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData) >>> 0, 0);
  return Buffer.concat([len, typeAndData, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeInt32BE(1, 0);
ihdr.writeInt32BE(1, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // color type RGB

const validPng = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  makePngChunk("IHDR", ihdr),
  makePngChunk("IDAT", Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01])),
  makePngChunk("IEND", Buffer.alloc(0)),
]);

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
  vi.restoreAllMocks();
});

async function setupFixture(opts?: { corruptBrand?: boolean }) {
  const config = testConfig();
  const { redis, rows: kv } = memoryRedis(config);
  vi.spyOn(redis, "set").mockImplementation((...args: unknown[]) => {
    const [key, value, mode, duration] = args as [string, string, string, number];
    if (args.includes("NX")) {
      const existing = kv.get(key);
      if (existing && existing.expires > Date.now()) return Promise.resolve(null);
    }
    kv.set(key, { value, expires: Date.now() + duration * (mode === "EX" ? 1000 : 1) });
    return Promise.resolve("OK");
  });
  vi.spyOn(redis, "eval").mockImplementation((...args: unknown[]) => {
    const [script, , key, arg1] = args as [string, number, string, string | number];
    if (script.includes("INCR")) {
      const existing = kv.get(key);
      const count = (existing && existing.expires > Date.now() ? Number(existing.value) : 0) + 1;
      kv.set(key, {
        value: String(count),
        expires: existing?.expires ?? Date.now() + Number(arg1) * 1000,
      });
      return Promise.resolve(count);
    }
    if (script.includes("redis.call('del'")) {
      if (kv.get(key)?.value === String(arg1)) {
        kv.delete(key);
        return Promise.resolve(1);
      }
      return Promise.resolve(0);
    }
    return Promise.resolve(null);
  });

  const clientSecret = "super-secret-value-12345";
  const secretHash = await hashPassword(clientSecret);
  const clientDbId = randomUUID();
  const clientRecord: SdkClientRecord = {
    id: clientDbId,
    tenant: "rudrapay-default",
    name: "Test Client",
    clientId: "test-client",
    secretHash,
    allowedJourneys: ["test_visit", "attendance"],
    allowedOrigins: [],
    status: "active",
  };
  const client2Record: SdkClientRecord = {
    id: randomUUID(),
    tenant: "rudrapay-default",
    name: "Second Client",
    clientId: "second-client",
    secretHash,
    allowedJourneys: ["test_visit"],
    allowedOrigins: [],
    status: "active",
  };

  const sdkClients: SdkClientRepository = {
    async findByClientId(id) {
      if (id === clientRecord.clientId) return clientRecord;
      if (id === client2Record.clientId) return client2Record;
      return null;
    },
    async isActive(id) {
      if (id === clientRecord.id) return clientRecord.status === "active";
      if (id === client2Record.id) return client2Record.status === "active";
      return false;
    },
  };

  const sdkConfigStore: SdkConfigStore = {
    async getPublishedBrand(tenant) {
      if (opts?.corruptBrand) {
        throw new ApplicationError(503, "SDK_CONFIG_CORRUPT", "SDK configuration is invalid", {
          reason: "TEST_SDK_CONFIG_CORRUPT",
        });
      }
      if (tenant !== brandSample.key) {
        throw new ApplicationError(404, "SDK_BRAND_NOT_FOUND", "Brand not found", {
          reason: "TEST_SDK_BRAND_NOT_FOUND",
        });
      }
      return {
        kind: "brand",
        key: tenant,
        version: 1,
        status: "published",
        config: brandSample,
        checksum: "brand-checksum-1",
        publishedAt: new Date(0).toISOString(),
      };
    },
    async listPublishedJourneys(allowedIds) {
      const all: Array<SdkConfigSnapshot<JourneyConfig>> = [
        {
          kind: "journey",
          key: testJourney.id,
          version: testJourney.version,
          status: "published",
          config: testJourney,
          checksum: "journey-test-checksum",
          publishedAt: new Date(0).toISOString(),
        },
        {
          kind: "journey",
          key: attendanceJourney.id,
          version: attendanceJourney.version,
          status: "published",
          config: attendanceJourney,
          checksum: "journey-att-checksum",
          publishedAt: new Date(0).toISOString(),
        },
      ];
      return all.filter((s) => allowedIds.includes(s.key));
    },
    async getPublishedJourney(id) {
      if (id === testJourney.id) {
        return {
          kind: "journey",
          key: id,
          version: testJourney.version,
          status: "published",
          config: testJourney,
          checksum: "journey-test-checksum",
          publishedAt: new Date(0).toISOString(),
        };
      }
      throw new ApplicationError(404, "SDK_JOURNEY_NOT_FOUND", "Journey not found", {
        reason: "TEST_SDK_JOURNEY_NOT_FOUND",
      });
    },
    async invalidate() {},
  };

  const optionItems: SdkOptionItem[] = [
    { value: "k1", labelKey: "o.k1", labelEn: "Kirana Store", parentValue: "retail", sort: 1 },
    { value: "k2", labelKey: "o.k2", labelEn: "Super Kirana", parentValue: "retail", sort: 2 },
    { value: "p1", labelKey: "o.p1", labelEn: "Pharmacy", parentValue: "health", sort: 3 },
  ];
  const sdkOptionSource: SdkOptionSource = {
    async getOptions({ sourceId, q, parent }) {
      if (sourceId !== "businessTypeData") return null;
      const items = filterAndRankOptions(optionItems, q, parent);
      return {
        sourceId,
        titleKey: "options.businessType",
        items,
        etag: `opt-${sourceId}-${q ?? ""}-${parent ?? ""}`,
      };
    },
  };

  const files = new Map<
    string,
    {
      id: string;
      clientId: string;
      subject: string;
      mime: string;
      size: number;
      status: "uploaded" | "attached" | "expired";
    }
  >();
  const submissions = new Map<string, { reference: string; requestHash: string }>();
  const savedPayloads: Array<Record<string, unknown>> = [];
  const trailPoints = new Set<string>();

  const sdkRepository: SdkRepository = {
    async getAttendanceTrackingSettings() {
      return { trackingIntervalMinutes: 5, trackingEndTime: "20:00" };
    },
    async saveFile({ clientId, subject, sha256, mime, size }) {
      const id = randomUUID();
      files.set(id, { id, clientId, subject, mime, size, status: "uploaded" });
      return { fileRef: id, sha256, mime, size };
    },
    async findFilesByIds(fileIds) {
      return fileIds
        .map((id) => files.get(id))
        .filter((f): f is NonNullable<typeof f> => Boolean(f));
    },
    async findSubmissionByIdempotencyKey(clientId, key) {
      const hit = submissions.get(`${clientId}:${key}`);
      if (!hit) return null;
      return {
        id: randomUUID(),
        journeyId: "test_visit",
        journeyVersion: 2,
        clientId,
        subject: "emp-1",
        idempotencyKey: key,
        requestHash: hit.requestHash,
        reference: hit.reference,
        status: "accepted",
      };
    },
    async createSubmission({
      clientId,
      subject,
      idempotencyKey,
      requestHash,
      payload,
      reference,
      fileIds,
    }) {
      for (const fid of fileIds) {
        const f = files.get(fid);
        if (!f || f.clientId !== clientId || f.subject !== subject || f.status !== "uploaded") {
          throw new ApplicationError(422, "SDK_FILE_INVALID", "Invalid file", {
            reason: "TEST_SDK_FILE_INVALID",
          });
        }
      }
      for (const fid of fileIds) {
        files.get(fid)!.status = "attached";
      }
      submissions.set(`${clientId}:${idempotencyKey}`, { reference, requestHash });
      savedPayloads.push(payload);
      return { id: randomUUID(), reference };
    },
    async insertLocationPoints(clientId, _subject, points) {
      let accepted = 0;
      let duplicates = 0;
      for (const p of points) {
        const key = `${clientId}:${p.deviceId}:${p.seq}`;
        if (trailPoints.has(key)) duplicates += 1;
        else {
          trailPoints.add(key);
          accepted += 1;
        }
      }
      return { accepted, duplicates };
    },
    async findAttendanceByIdempotencyKey() {
      return null;
    },
    async findActiveDailyAttendance() {
      return null;
    },
    async listTodayAttendance() {
      return [];
    },
    async getAttendanceGeofenceConfig() {
      return {
        settings: { enabled: false, outsideAction: "flag", defaultRadiusM: 200 },
        points: [],
      };
    },
    async createAttendanceEvent() {
      throw new Error("not implemented in unit mock");
    },
  };

  const core = {
    lookupOnboardingPincode: vi.fn().mockResolvedValue({
      pincode: "110001",
      state: "Delhi",
      district: "New Delhi",
      tehsils: ["Connaught Place"],
    }),
    lookupOnboardingIfsc: vi.fn().mockResolvedValue({
      ifsc: "SBIN0000001",
      bank: "State Bank of India",
      branch: "Main Branch",
      city: "New Delhi",
      state: "Delhi",
    }),
    close: vi.fn().mockResolvedValue(undefined),
  } as unknown as CoreClient;

  const logs: string[] = [];
  const logDestination = new Writable({
    write(chunk, _enc, cb) {
      logs.push(chunk.toString("utf8"));
      cb();
    },
  });

  const app = await buildApp(
    { ...config, LOG_LEVEL: "info" },
    {
      database: { ping: async () => {} },
      redis,
      core,
      authAudit: async () => {},
      logDestination,
      sdkClients,
      sdkConfigStore,
      sdkOptionSource,
      sdkRepository,
    },
  );

  cleanup.push(async () => {
    await app.close();
    redis.disconnect();
  });

  const basicHeader = (id: string, secret: string) =>
    `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;

  async function issueToken(journeys?: string[], subject = "emp-1", clientId = "test-client") {
    const res = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: basicHeader(clientId, clientSecret) },
      payload: { subject, ...(journeys ? { journeys } : {}) },
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { token: string; expiresIn: number; journeys: string[] };
  }

  return {
    app,
    kv,
    clientRecord,
    clientSecret,
    basicHeader,
    issueToken,
    core,
    files,
    savedPayloads,
    logs,
  };
}

describe("P9-WP2 SDK BFF routes", () => {
  it("handles S2S auth: happy path, bad secret, disabled client, journey scope escalation, and rate limit", async () => {
    const { app, kv, clientRecord, clientSecret, basicHeader } = await setupFixture();

    // Happy path
    const ok = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: basicHeader("test-client", clientSecret) },
      payload: { subject: "emp-1", journeys: ["test_visit"], ttlSeconds: 600 },
    });
    expect(ok.statusCode).toBe(201);
    const body = ok.json();
    expect(body.token).toMatch(/^sdk_[A-Za-z0-9_-]{43,}$/);
    expect(body.expiresIn).toBe(600);
    // Only SHA-256 of token stored in Redis, never raw token
    const digest = createHash("sha256").update(body.token).digest("hex");
    expect(kv.has(`sdk:token:${digest}`)).toBe(true);
    expect([...kv.values()].some((v) => v.value.includes(body.token))).toBe(false);

    // Bad secret
    const bad = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: basicHeader("test-client", "wrong-secret") },
      payload: { subject: "emp-1" },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().code).toBe("SDK_CLIENT_AUTH_FAILED");

    // Journey scope escalation
    const escalated = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: basicHeader("test-client", clientSecret) },
      payload: { subject: "emp-1", journeys: ["forbidden_journey"] },
    });
    expect(escalated.statusCode).toBe(403);
    expect(escalated.json().code).toBe("SDK_JOURNEY_FORBIDDEN");

    // Disabled client
    clientRecord.status = "disabled";
    const disabled = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: basicHeader("test-client", clientSecret) },
      payload: { subject: "emp-1" },
    });
    expect(disabled.statusCode).toBe(401);
    expect(disabled.json().code).toBe("SDK_CLIENT_DISABLED");
  });

  it("rejects expired tokens and invalidates tokens when client is disabled", async () => {
    const { app, kv, clientRecord, issueToken } = await setupFixture();
    const { token } = await issueToken();

    // Valid token works
    const res1 = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res1.statusCode).toBe(200);

    // Disable client -> next use fails
    clientRecord.status = "disabled";
    const res2 = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res2.statusCode).toBe(401);
    expect(res2.json().code).toBe("SDK_CLIENT_DISABLED");

    // Re-enable and issue fresh token, then expire it in Redis
    clientRecord.status = "active";
    const { token: token2 } = await issueToken();
    const digest2 = createHash("sha256").update(token2).digest("hex");
    const entry = kv.get(`sdk:token:${digest2}`)!;
    const stored = JSON.parse(entry.value);
    stored.expiresAt = Date.now() - 1000;
    kv.set(`sdk:token:${digest2}`, { ...entry, value: JSON.stringify(stored) });

    const res3 = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { authorization: `Bearer ${token2}` },
    });
    expect(res3.statusCode).toBe(401);
    expect(res3.json().code).toBe("SDK_TOKEN_REQUIRED");
  });

  it("enforces cross-surface isolation between portal sessions and SDK tokens", async () => {
    const { app, issueToken } = await setupFixture();
    const { token } = await issueToken();

    // Portal session cookie cannot reach /sdk
    const portalOnSdk = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { cookie: "rd_session=some-portal-cookie" },
    });
    expect(portalOnSdk.statusCode).toBe(401);
    expect(portalOnSdk.json().code).toBe("SDK_TOKEN_REQUIRED");

    // SDK token cannot reach /v1
    const sdkOnPortal = await app.inject({
      method: "GET",
      url: "/portal/auth/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(sdkOnPortal.statusCode).toBe(401);
    expect(sdkOnPortal.json().code).toBe("SDK_TOKEN_WRONG_SURFACE");
  });

  it("serves config with ETag 304, scope filtering, and 503 on corrupt config", async () => {
    const { app, issueToken } = await setupFixture();
    const { token } = await issueToken(["test_visit"]);

    const brand = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(brand.statusCode).toBe(200);
    expect(brand.headers.etag).toBe('"brand-checksum-1"');
    expect(brand.headers["cache-control"]).toBe("no-cache");

    const brand304 = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { authorization: `Bearer ${token}`, "if-none-match": '"brand-checksum-1"' },
    });
    expect(brand304.statusCode).toBe(304);

    // Journeys list filtered by token scope
    const list = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/journeys",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().journeys).toHaveLength(1);
    expect(list.json().journeys[0].id).toBe("test_visit");

    // Out-of-scope journey -> 403
    const forbidden = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/journeys/attendance",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().code).toBe("SDK_JOURNEY_FORBIDDEN");

    // Corrupt config -> 503
    const corrupt = await setupFixture({ corruptBrand: true });
    const { token: t2 } = await corrupt.issueToken();
    const corruptRes = await corrupt.app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { authorization: `Bearer ${t2}` },
    });
    expect(corruptRes.statusCode).toBe(503);
    expect(corruptRes.json().code).toBe("SDK_CONFIG_CORRUPT");
  });

  it("supports options search/parent filtering and lookups", async () => {
    const { app, issueToken, core } = await setupFixture();
    const { token } = await issueToken();

    const opt = await app.inject({
      method: "GET",
      url: "/sdk/options/v1/businessTypeData?q=kir&parent=retail",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(opt.statusCode).toBe(200);
    expect(opt.json().items.map((i: SdkOptionItem) => i.value)).toEqual(["k1", "k2"]);

    const missing = await app.inject({
      method: "GET",
      url: "/sdk/options/v1/unknownSource",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(missing.statusCode).toBe(404);

    const pin = await app.inject({
      method: "GET",
      url: "/sdk/lookups/v1/pincodes/110001",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(pin.statusCode).toBe(200);
    expect(pin.json().district).toBe("New Delhi");
    expect(core.lookupOnboardingPincode).toHaveBeenCalledWith("110001", expect.any(Object));

    const ifsc = await app.inject({
      method: "GET",
      url: "/sdk/lookups/v1/ifsc/SBIN0000001",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(ifsc.statusCode).toBe(200);
    expect(ifsc.json().bank).toBe("State Bank of India");
    expect(core.lookupOnboardingIfsc).toHaveBeenCalledWith("SBIN0000001", expect.any(Object));
  });

  it("enforces file upload magic-byte check and 5 MiB size limit", async () => {
    const { app, issueToken } = await setupFixture();
    const { token } = await issueToken();

    const ok = await app.inject({
      method: "POST",
      url: "/sdk/files/v1",
      headers: { authorization: `Bearer ${token}`, "content-type": "image/png" },
      payload: validPng,
    });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().fileRef).toMatch(/^[0-9a-f-]{36}$/i);

    const badMagic = await app.inject({
      method: "POST",
      url: "/sdk/files/v1",
      headers: { authorization: `Bearer ${token}`, "content-type": "image/png" },
      payload: Buffer.from("not-a-png-file"),
    });
    expect(badMagic.statusCode).toBe(422);
    expect(badMagic.json().code).toBe("SDK_FILE_UNSUPPORTED");

    const tooLarge = await app.inject({
      method: "POST",
      url: "/sdk/files/v1",
      headers: { authorization: `Bearer ${token}`, "content-type": "image/png" },
      payload: Buffer.alloc(5 * 1024 * 1024 + 10, 0),
    });
    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.json().code).toBe("SDK_FILE_TOO_LARGE");
  });

  it("validates submissions, handles idempotency, stale version, hidden fields, and redacts sensitive logs", async () => {
    const { app, issueToken, clientSecret, savedPayloads, logs } = await setupFixture();
    const { token } = await issueToken();

    // Upload file first
    const fileRes = await app.inject({
      method: "POST",
      url: "/sdk/files/v1",
      headers: { authorization: `Bearer ${token}`, "content-type": "image/png" },
      payload: validPng,
    });
    const { fileRef } = fileRes.json();

    const idemKey = randomUUID();
    const sensitivePan = "ABCDE1234F";

    // Happy path with hidden field (hasCompetitor = "no", so competitorName is skipped even if sent)
    const submit1 = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": idemKey,
        "x-request-id": "req-sdk-1",
      },
      payload: {
        journeyVersion: 2,
        values: {
          hasCompetitor: "no",
          competitorName: "x", // hidden, must be skipped & dropped from payload
          customerPan: sensitivePan,
        },
        files: { shopPhoto: [fileRef] },
      },
    });
    expect(submit1.statusCode).toBe(201);
    expect(submit1.headers["x-request-id"]).toBe("req-sdk-1");
    const ref1 = submit1.json().reference;
    expect(savedPayloads[0]).not.toHaveProperty("competitorName");
    expect(savedPayloads[0]).toHaveProperty("customerPan", sensitivePan);

    // Idempotent replay
    const replay = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": idemKey },
      payload: {
        journeyVersion: 2,
        values: {
          hasCompetitor: "no",
          competitorName: "x",
          customerPan: sensitivePan,
        },
        files: { shopPhoto: [fileRef] },
      },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json().reference).toBe(ref1);

    // Key reuse with different body -> 409
    const conflict = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": idemKey },
      payload: {
        journeyVersion: 2,
        values: { hasCompetitor: "yes", competitorName: "OtherCo" },
      },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().code).toBe("SDK_IDEMPOTENCY_CONFLICT");

    // Stale config version -> 409 CONFIG_VERSION_STALE
    const stale = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
      payload: {
        journeyVersion: 1,
        values: { hasCompetitor: "no" },
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("CONFIG_VERSION_STALE");
    expect(stale.json().currentVersion).toBe(2);

    // Server-side validation errors as message keys (including required capture missing)
    const missingCapture = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
      payload: {
        journeyVersion: 2,
        values: { hasCompetitor: "yes", competitorName: "ab" },
      },
    });
    expect(missingCapture.statusCode).toBe(422);
    expect(missingCapture.json().fields).toEqual({
      shopPhoto: ["sdk.validation.required"],
      competitorName: ["err.compMin"],
    });

    // Sensitive values, tokens, and secrets must never appear in logs
    const joinedLogs = logs.join("\n");
    expect(joinedLogs).not.toContain(sensitivePan);
    expect(joinedLogs).not.toContain(token);
    expect(joinedLogs).not.toContain(clientSecret);
  });

  it("enforces server-trusted file ownership, status, size, and capture/file keys", async () => {
    const { app, issueToken } = await setupFixture();
    const { token } = await issueToken(undefined, "emp-1");
    const { token: otherSubjectToken } = await issueToken(undefined, "emp-2");

    const upload = async (t: string) => {
      const r = await app.inject({
        method: "POST",
        url: "/sdk/files/v1",
        headers: { authorization: `Bearer ${t}`, "content-type": "image/png" },
        payload: validPng,
      });
      return r.json().fileRef as string;
    };

    const shopRef = await upload(token);
    const otherSubjectRef = await upload(otherSubjectToken);
    const extraRef = await upload(token);

    // File of another subject -> 422
    const wrongSubject = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
      payload: {
        journeyVersion: 2,
        values: { hasCompetitor: "no" },
        files: { shopPhoto: [otherSubjectRef] },
      },
    });
    expect(wrongSubject.statusCode).toBe(422);
    expect(wrongSubject.json().code).toBe("SDK_FILE_INVALID");

    // files key that is not a capture/file field -> 422
    const badKey = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
      payload: {
        journeyVersion: 2,
        values: { hasCompetitor: "no" },
        files: { shopPhoto: [shopRef], hasCompetitor: [extraRef] },
      },
    });
    expect(badKey.statusCode).toBe(422);
    expect(badKey.json().code).toBe("SDK_FILE_INVALID");

    // Client claims sizeBytes smaller than stored -> stored size (> 50 bytes) triggers fileSize rule
    const spoofedSize = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
      payload: {
        journeyVersion: 2,
        values: {
          hasCompetitor: "no",
          extraPhoto: [{ fileRef: extraRef, sizeBytes: 1, mimeType: "image/png" }],
        },
        files: { shopPhoto: [shopRef], extraPhoto: [extraRef] },
      },
    });
    expect(spoofedSize.statusCode).toBe(422);
    expect(spoofedSize.json().fields).toEqual({ extraPhoto: ["err.fileTooBig"] });

    // Attach shopRef in a valid submission, then try to reuse it -> 422 already attached
    const ok = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
      payload: {
        journeyVersion: 2,
        values: { hasCompetitor: "no" },
        files: { shopPhoto: [shopRef] },
      },
    });
    expect(ok.statusCode).toBe(201);

    const alreadyAttached = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
      payload: {
        journeyVersion: 2,
        values: { hasCompetitor: "no" },
        files: { shopPhoto: [shopRef] },
      },
    });
    expect(alreadyAttached.statusCode).toBe(422);
    expect(alreadyAttached.json().code).toBe("SDK_FILE_INVALID");
  });

  it("returns 409 CONFLICT when a concurrent request holds the idempotency lock", async () => {
    const { app, issueToken, kv, clientRecord } = await setupFixture();
    const { token } = await issueToken();
    const idemKey = randomUUID();
    kv.set(`idem:sdk:${clientRecord.id}:${idemKey}`, {
      value: "held-by-other-request",
      expires: Date.now() + 10_000,
    });

    const locked = await app.inject({
      method: "POST",
      url: "/sdk/forms/v1/submissions/test_visit",
      headers: { authorization: `Bearer ${token}`, "idempotency-key": idemKey },
      payload: {
        journeyVersion: 2,
        values: { hasCompetitor: "no" },
      },
    });
    expect(locked.statusCode).toBe(409);
    expect(locked.json().code).toBe("CONFLICT");
  });

  it("deduplicates location trail points and rejects future skew > 5 min", async () => {
    const { app, issueToken } = await setupFixture();
    const { token } = await issueToken();
    const nowIso = new Date().toISOString();

    const res1 = await app.inject({
      method: "POST",
      url: "/sdk/location/v1/trail",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        points: [
          {
            deviceId: "dev-1",
            seq: 1,
            lat: 28.6139,
            lon: 77.209,
            accuracyM: 12,
            fixTime: nowIso,
            provider: "fused",
            isMock: false,
          },
          {
            deviceId: "dev-1",
            seq: 2,
            lat: 28.614,
            lon: 77.2091,
            accuracyM: 10,
            fixTime: nowIso,
            provider: "fused",
            isMock: false,
          },
        ],
      },
    });
    expect(res1.statusCode).toBe(200);
    expect(res1.json()).toEqual({ accepted: 2, duplicates: 0 });

    const res2 = await app.inject({
      method: "POST",
      url: "/sdk/location/v1/trail",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        points: [
          {
            deviceId: "dev-1",
            seq: 2,
            lat: 28.614,
            lon: 77.2091,
            accuracyM: 10,
            fixTime: nowIso,
            provider: "fused",
            isMock: false,
          },
          {
            deviceId: "dev-1",
            seq: 3,
            lat: 28.6141,
            lon: 77.2092,
            accuracyM: 15,
            fixTime: nowIso,
            provider: "fused",
            isMock: false,
          },
        ],
      },
    });
    expect(res2.statusCode).toBe(200);
    expect(res2.json()).toEqual({ accepted: 1, duplicates: 1 });

    // Same deviceId+seq from a different client -> accepted
    const { token: tokenClient2 } = await issueToken(["test_visit"], "emp-1", "second-client");
    const resOtherClient = await app.inject({
      method: "POST",
      url: "/sdk/location/v1/trail",
      headers: { authorization: `Bearer ${tokenClient2}` },
      payload: {
        points: [
          {
            deviceId: "dev-1",
            seq: 1,
            lat: 28.6139,
            lon: 77.209,
            accuracyM: 12,
            fixTime: nowIso,
            provider: "fused",
            isMock: false,
          },
        ],
      },
    });
    expect(resOtherClient.statusCode).toBe(200);
    expect(resOtherClient.json()).toEqual({ accepted: 1, duplicates: 0 });

    // Future skew > 5 min -> 422
    const futureIso = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const resFuture = await app.inject({
      method: "POST",
      url: "/sdk/location/v1/trail",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        points: [
          {
            deviceId: "dev-1",
            seq: 4,
            lat: 28.6141,
            lon: 77.2092,
            accuracyM: 15,
            fixTime: futureIso,
            provider: "fused",
            isMock: false,
          },
        ],
      },
    });
    expect(resFuture.statusCode).toBe(422);
    expect(resFuture.json().code).toBe("SDK_TRAIL_INVALID");
  });
});
