import { randomUUID } from "node:crypto";
import type { FastifyInstance, RouteOptions } from "fastify";
import type { OpenAPIV3 } from "openapi-types";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { fakeEnv, testConfig } from "./helpers.js";
import {
  assertNoPathsInSnapshot,
  compareOrUpdateSnapshot,
  extractOpenApiMetadata,
  materializeUrl,
  normalizeRateLimit,
  resolveOperationId,
  sortSnapshot,
  type AdminRoutePolicy,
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

const staff = {
  id: randomUUID(),
  email: "policy-fixture@backoffice.example",
  name: "Policy Fixture",
  role: "admin" as const,
  grants: [],
  mustChange: false,
  disabledAt: null,
  generation: 1,
};

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));

const { buildApp } = await import("../src/app.js");

const snapshotUrl = new URL("./route-policy.snapshot.json", import.meta.url);
const updateCommand =
  "UPDATE_ROUTE_POLICY=1 pnpm --filter @rd/admin-api exec vitest run spec/route-policy.spec.ts";

const bootstrapToken = "test-bootstrap-token-at-least-32-chars";

let app: FastifyInstance;
let database: ReturnType<typeof createDatabase>;
let redis: ReturnType<typeof createRedis>;
let adminOrigin: string;
let kycOrigin: string;
let staffCookie: string;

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
  const config = {
    ...testConfig(),
    DATABASE_URL: "postgres://invalid:invalid@127.0.0.1:1/invalid",
    ADMIN_BOOTSTRAP_TOKEN: bootstrapToken,
  };
  adminOrigin = config.ADMIN_WEB_ORIGIN;
  kycOrigin = config.KYC_WEB_ORIGIN ?? String(fakeEnv.KYC_WEB_ORIGIN);
  database = createDatabase(config);
  vi.spyOn(database, "ping").mockResolvedValue(undefined);
  const failingDb = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return undefined;
        if (prop === "execute" || prop === "transaction") {
          return () => Promise.reject(new Error("test-db-unavailable"));
        }
        return () => failingDb;
      },
    },
  );
  Object.defineProperty(database, "db", { value: failingDb });
  redis = createRedis(config);
  vi.spyOn(redis, "ping").mockResolvedValue("PONG");
  Object.assign(redis, {
    get: async () => null,
    set: async () => "OK",
    del: async () => 0,
    eval: async () =>
      JSON.stringify({ userId: staff.id, generation: 1, expiresAt: Date.now() + 60_000 }),
    rateLimit(
      _key: string,
      window: number,
      _max: number,
      _continue: boolean,
      _backoff: boolean,
      reply: (error: null, result: [number, number]) => void,
    ) {
      reply(null, [1, window]);
    },
  });
  app = await buildApp(config, { database, redis });
  await app.ready();
  staffCookie = `${sessionCookie}=${"x".repeat(43)}`;
});

afterAll(async () => {
  await app?.close();
  await database?.close();
  redis?.disconnect();
});

it("matches the committed admin-api route policy baseline", async () => {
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

  const operations: Record<string, AdminRoutePolicy> = {};
  const batchSize = 30;

  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async ({ key, operationId, method, route }) => {
        const url = materializeUrl(route.url);
        const isWrite = !["GET", "HEAD", "OPTIONS"].includes(method);
        const adminWriteHeaders = { origin: adminOrigin, "x-requested-with": "admin" };
        const kycWriteHeaders = { origin: kycOrigin, "x-requested-with": "admin" };
        const authHeaders =
          operationId === "bootstrapAdmin"
            ? { authorization: `Bearer ${bootstrapToken}` }
            : { cookie: staffCookie };
        const payload = isWrite ? {} : undefined;

        const [
          noCredRes,
          kycRes,
          naturalRes,
          csrfMissingRes,
          csrfWrongOriginRes,
          csrfMissingHeaderRes,
        ] = await Promise.all([
          app.inject({
            method: method as never,
            url,
            headers: adminWriteHeaders,
            ...(payload ? { payload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...kycWriteHeaders, ...authHeaders },
            ...(payload ? { payload } : {}),
          }),
          app.inject({
            method: method as never,
            url,
            headers: { ...adminWriteHeaders, ...authHeaders },
            ...(payload ? { payload } : {}),
          }),
          isWrite
            ? app.inject({
                method: method as never,
                url,
                headers: authHeaders,
                payload,
              })
            : Promise.resolve(null),
          isWrite
            ? app.inject({
                method: method as never,
                url,
                headers: {
                  ...authHeaders,
                  origin: "https://other.invalid",
                  "x-requested-with": "admin",
                },
                payload,
              })
            : Promise.resolve(null),
          isWrite
            ? app.inject({
                method: method as never,
                url,
                headers: { ...authHeaders, origin: adminOrigin },
                payload,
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

        const kycCode = parseCode(kycRes.body);
        const hidden = Boolean((route.schema as { hide?: boolean } | undefined)?.hide);

        operations[key] = {
          operationId,
          method,
          noCredentials: toOutcome(noCredRes, [401]),
          kycOrigin: {
            allowed: !(kycRes.statusCode === 403 && kycCode === "ORIGIN_FORBIDDEN"),
            status: kycRes.statusCode,
            code: kycCode,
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
