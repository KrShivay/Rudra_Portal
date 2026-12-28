import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance, RouteOptions } from "fastify";
import type { OpenAPIV3 } from "openapi-types";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accessKey } from "../src/modules/app-auth/auth.js";
import { createSessionStore, sessionCookieName } from "../src/platform/session.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";
import {
  assertNoPathsInSnapshot,
  compareOrUpdateSnapshot,
  extractOpenApiMetadata,
  materializeUrl,
  normalizeRateLimit,
  resolveOperationId,
  sortSnapshot,
  type BffRoutePolicy,
} from "./route-policy-helper.js";

const capturedRoutes: RouteOptions[] = [];

vi.mock("fastify", async (importOriginal) => {
  const actual = await importOriginal<typeof import("fastify")>();
  const wrapped = (...args: unknown[]) => {
    const app = (actual.default as (...a: unknown[]) => FastifyInstance)(...args);
    app.addHook("onRoute", (route) => {
      capturedRoutes.push(route);
    });
    return app;
  };
  return { ...actual, default: Object.assign(wrapped, actual.default) };
});

vi.mock("bullmq", async (importOriginal) => ({
  ...(await importOriginal<typeof import("bullmq")>()),
  Queue: class {
    on() {}
    async add() {}
    async close() {}
  },
}));

vi.unmock("../src/app.js");

const { buildApp } = await import("../src/app.js");

const snapshotUrl = new URL("./route-policy.snapshot.json", import.meta.url);
const updateCommand =
  "UPDATE_ROUTE_POLICY=1 pnpm --filter @rd/bff exec vitest run spec/route-policy.spec.ts";

let app: FastifyInstance;
let redis: ReturnType<typeof memoryRedis>["redis"];
let portalOrigin: string;
let portalCookie: string;
let appBearer: string;
let sdkBearer: string;
let applicantBearer: string;
let partnerBasic: string;

function sha256Hex(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function geoHeader(mock = false) {
  return `19.076,72.8777,10,${Date.now()},precise${mock ? ",mock" : ""}`;
}

function parseCode(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { code?: unknown };
    return typeof parsed.code === "string" ? parsed.code : null;
  } catch {
    return null;
  }
}

beforeAll(async () => {
  capturedRoutes.length = 0;
  const config = testConfig();
  // Never reach a simulator that happens to run on this machine: its answers would change the record.
  config.CORE_BASE_URL = "http://127.0.0.1:9";
  portalOrigin = config.PORTAL_ORIGIN;
  const mem = memoryRedis(config);
  redis = mem.redis;
  vi.spyOn(redis, "ping").mockResolvedValue("PONG");
  const origEval = vi.mocked(redis.eval).getMockImplementation()!;
  vi.mocked(redis.eval).mockImplementation((...args: unknown[]) => {
    const [script, , key] = args as [string, number, string];
    if (typeof script === "string" && script.includes("onboarding-token-touch")) {
      return Promise.resolve(mem.rows.get(key)?.value ?? null);
    }
    return origEval(...(args as Parameters<typeof origEval>));
  });

  const agentId = randomUUID();
  const deviceId = randomUUID();
  const familyId = randomUUID();
  const appToken = `app_${randomBytes(32).toString("base64url")}`;
  const sdkToken = `sdk_${randomBytes(32).toString("base64url")}`;
  const applicantToken = `oa_${randomBytes(32).toString("base64url")}`;
  appBearer = `Bearer ${appToken}`;
  sdkBearer = `Bearer ${sdkToken}`;
  applicantBearer = `Bearer ${applicantToken}`;
  partnerBasic = `Basic ${Buffer.from("partner-client:partner-secret").toString("base64")}`;

  app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    authAudit: async () => {},
    appAuthRepository: {
      liveSession: async () => ({
        agent: {
          agentId,
          agentCode: "10000001",
          name: "Policy Fixture",
          mobile: "9876543210",
          status: "active",
          kycStatus: "approved",
          entitled: true,
          required: [],
          moneyBlockedUntil: null,
          tpinChangedAt: null,
          createdAt: new Date(0).toISOString(),
          generation: 1,
        },
      }),
    } as never,
  });
  await app.ready();

  const session = await createSessionStore(redis, config).create(agentId, "active", undefined, {
    generation: 1,
  });
  portalCookie = `${sessionCookieName(config)}=${session.id}`;

  await redis.set(
    accessKey(appToken),
    JSON.stringify({ agentId, deviceId, familyId, generation: 1 }),
    "EX",
    600,
  );
  await redis.set(
    `sdk:token:${sha256Hex(sdkToken)}`,
    JSON.stringify({
      clientDbId: randomUUID(),
      clientId: "partner-client",
      tenant: "rudrapay-default",
      subject: "subject-1",
      journeys: ["onboarding"],
      origins: [portalOrigin],
      expiresAt: Date.now() + 600_000,
    }),
    "EX",
    600,
  );
  await redis.set(
    `onboarding:token:${sha256Hex(applicantToken)}`,
    JSON.stringify({
      mobileKey: "test-mobile-key",
      applicationId: randomUUID(),
      expiresAt: Date.now() + 600_000,
    }),
    "EX",
    600,
  );
});

afterAll(async () => {
  await app?.close();
  redis?.disconnect();
});

it("matches the committed BFF route policy baseline", async () => {
  const openApiDoc = app.swagger() as OpenAPIV3.Document;
  const defaultBodyLimit = app.initialConfig.bodyLimit ?? null;

  const entries: Array<{ key: string; operationId: string; method: string; route: RouteOptions }> =
    [];
  const seenKeys = new Set<string>();
  const seenRouteOps = new Set<string>();
  const registeredUrls = new Set<string>();

  for (const route of capturedRoutes) {
    registeredUrls.add(route.url);
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) {
      const upper = method.toUpperCase();
      const operationId = resolveOperationId(upper, route);
      const isTrailingSlashTwin =
        route.url.length > 1 &&
        route.url.endsWith("/") &&
        seenRouteOps.has(`${upper} ${route.url.slice(0, -1)} ${operationId}`);
      seenRouteOps.add(`${upper} ${route.url} ${operationId}`);
      const key = isTrailingSlashTwin
        ? `${upper} ${operationId}#trailingSlash`
        : `${upper} ${operationId}`;
      if (seenKeys.has(key)) {
        throw new Error(`Duplicate operation key detected: ${key} (${upper} ${route.url})`);
      }
      seenKeys.add(key);
      entries.push({ key, operationId, method: upper, route });
    }
  }

  const operations: Record<string, BffRoutePolicy> = {};
  const batchSize = 40;
  // All probes share one login per surface, so routes that end it run after every other route.
  const endsLogin = ({ operationId }: { operationId: string }) => /logout/i.test(operationId);
  const ordered = [...entries.filter((e) => !endsLogin(e)), ...entries.filter(endsLogin)];

  for (let i = 0; i < ordered.length; i += batchSize) {
    const batch = ordered.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async ({ key, operationId, method, route }) => {
        const url = materializeUrl(route.url);
        const isWrite = !["GET", "HEAD", "OPTIONS"].includes(method);
        const validGeo = geoHeader(false);
        const mockedGeo = geoHeader(true);
        const portalWriteHeaders = { origin: portalOrigin, "x-requested-with": "portal" };
        const baseWritePayload = isWrite ? {} : undefined;

        const naturalAuthHeaders: Record<string, string> = route.url.startsWith("/app/")
          ? { authorization: appBearer }
          : route.url.startsWith("/sdk/onboarding/")
            ? { authorization: applicantBearer }
            : route.url.startsWith("/sdk/")
              ? { authorization: sdkBearer }
              : route.url.startsWith("/partner/")
                ? { authorization: partnerBasic }
                : { cookie: portalCookie };

        const [
          noCredRes,
          missingGeoRes,
          mockGeoRes,
          cookieRes,
          appRes,
          sdkRes,
          applicantRes,
          naturalRes,
          csrfMissingRes,
          csrfWrongOriginRes,
          csrfMissingHeaderRes,
        ] = await Promise.all([
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, "x-geo": validGeo },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, ...naturalAuthHeaders },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, ...naturalAuthHeaders, "x-geo": mockedGeo },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, "x-geo": validGeo, cookie: portalCookie },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, "x-geo": validGeo, authorization: appBearer },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, "x-geo": validGeo, authorization: sdkBearer },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, "x-geo": validGeo, authorization: applicantBearer },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...portalWriteHeaders, ...naturalAuthHeaders, "x-geo": validGeo },
            ...(baseWritePayload ? { payload: baseWritePayload } : {}),
          }),
          isWrite
            ? app.inject({
                method: method as never,
                url,
                headers: { ...naturalAuthHeaders, "x-geo": validGeo },
                payload: baseWritePayload,
              })
            : Promise.resolve(null),
          isWrite
            ? app.inject({
                method: method as never,
                url,
                headers: {
                  ...naturalAuthHeaders,
                  "x-geo": validGeo,
                  origin: "https://other.invalid",
                  "x-requested-with": "portal",
                },
                payload: baseWritePayload,
              })
            : Promise.resolve(null),
          isWrite
            ? app.inject({
                method: method as never,
                url,
                headers: { ...naturalAuthHeaders, "x-geo": validGeo, origin: portalOrigin },
                payload: baseWritePayload,
              })
            : Promise.resolve(null),
        ]);

        const toOutcome = (
          res: Awaited<ReturnType<typeof app.inject>>,
          rejectStatuses: number[],
        ) => ({
          rejected: rejectStatuses.includes(res.statusCode),
          status: res.statusCode,
          code: parseCode(res.body),
        });

        const toRefusal = (res: Awaited<ReturnType<typeof app.inject>>) => ({
          refused: res.statusCode === 401,
          status: res.statusCode,
          code: parseCode(res.body),
        });

        const hidden = Boolean((route.schema as { hide?: boolean } | undefined)?.hide);

        operations[key] = {
          operationId,
          method,
          noCredentials: toOutcome(noCredRes, [401]),
          missingGeo: toOutcome(missingGeoRes, [428]),
          mockGeo: toOutcome(mockGeoRes, [403]),
          tokenKindsRefused: {
            cookie: toRefusal(cookieRes),
            appBearer: toRefusal(appRes),
            sdkBearer: toRefusal(sdkRes),
            applicantBearer: toRefusal(applicantRes),
          },
          csrf: isWrite
            ? {
                missingOriginAndHeader: toOutcome(csrfMissingRes!, [403]),
                wrongOrigin: toOutcome(csrfWrongOriginRes!, [403]),
                missingHeader: toOutcome(csrfMissingHeaderRes!, [403]),
              }
            : null,
          headers: {
            cacheControl:
              typeof naturalRes.headers["cache-control"] === "string"
                ? naturalRes.headers["cache-control"]
                : null,
            xContentTypeOptions:
              typeof naturalRes.headers["x-content-type-options"] === "string"
                ? naturalRes.headers["x-content-type-options"]
                : null,
            referrerPolicy:
              typeof naturalRes.headers["referrer-policy"] === "string"
                ? naturalRes.headers["referrer-policy"]
                : null,
            crossOriginResourcePolicy:
              typeof naturalRes.headers["cross-origin-resource-policy"] === "string"
                ? naturalRes.headers["cross-origin-resource-policy"]
                : null,
          },
          rateLimit: normalizeRateLimit(
            (route.config as { rateLimit?: unknown } | undefined)?.rateLimit,
          ),
          bodyLimit: route.bodyLimit ?? defaultBodyLimit,
          openapi: extractOpenApiMetadata(openApiDoc, method, route.url, hidden),
        };
      }),
    );
  }

  expect(Object.keys(operations).length).toBe(entries.length);

  const snapshot = sortSnapshot(operations);
  assertNoPathsInSnapshot(snapshot, registeredUrls);
  compareOrUpdateSnapshot(snapshotUrl, snapshot, updateCommand);
}, 60_000);
