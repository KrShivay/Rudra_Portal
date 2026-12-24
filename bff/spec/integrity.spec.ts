import { generateKeyPairSync } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { PassThrough } from "node:stream";
import Fastify, { type FastifyRequest } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config.js";
import { computeRequestHash, rawBodyHashHook, sha256Hex } from "../src/platform/integrity/hash.js";
import { GoogleIntegrityVerifier } from "../src/platform/integrity/google.js";
import {
  createIntegrityEnforcer,
  evaluateIntegrityPolicy,
} from "../src/platform/integrity/policy.js";
import {
  flushPendingSessionGeoSave,
  getRequestIntegrity,
  getRequestLocationCheck,
  runWithRequestChecks,
} from "../src/platform/integrity/request-checks.js";
import { createSecuritySettingsStore } from "../src/platform/integrity/settings.js";
import { runWithRequestGeo } from "../src/platform/request-geo.js";
import { saveSessionGeo } from "../src/platform/session-geo.js";
import {
  SimulatedIntegrityVerifier,
  signSimulatedIntegrityToken,
} from "../src/platform/integrity/simulated.js";
import { defaultSecuritySettings, type IntegrityVerdict } from "../src/platform/integrity/types.js";
import {
  IntegrityTokenInvalidError,
  IntegrityUnavailableError,
} from "../src/platform/integrity/verifier.js";
import {
  createMoneyLocationEnforcer,
  evaluateMoneyLocation,
} from "../src/platform/location-check.js";

const vectorsPath = resolve(
  import.meta.dirname,
  "../../packages/biometric/vectors/integrity-request-hash-vectors.json",
);
const vectorFile = JSON.parse(readFileSync(vectorsPath, "utf8")) as {
  vectors: Array<{
    id: string;
    method: string;
    path: string;
    idempotencyKey: string;
    bodyUtf8: string;
    xGeo: string;
    requestHash: string;
  }>;
};

const saDir = resolve(import.meta.dirname, ".tmp-integrity-sa");
const saFile = resolve(saDir, "sa.json");

const baseEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  DEPLOY_ENV: "production",
  PORTAL_ORIGIN: "https://portal.example.com",
  DATABASE_URL: "postgres://user:pass@localhost:5432/rudra",
  REDIS_URL: "redis://localhost:6379",
  SESSION_PEPPER: "a".repeat(32),
  IDENTITY_PEPPER_V1: "b".repeat(32),
  DATA_KEY_V1: "00".repeat(32),
  EMAIL_TRANSPORT: "smtp",
  SMTP_HOST: "smtp.example.com",
  EMAIL_FROM: "noreply@example.com",
  SMS_TRANSPORT: "gateway",
  PUSH_TRANSPORT: "fcm",
  FCM_PROJECT_ID: "proj-1",
  FCM_SERVICE_ACCOUNT_FILE: saFile,
  CORE_BASE_URL: "https://core.internal",
  CORE_TLS_CA_FILE: "/etc/ssl/ca.pem",
  CORE_TLS_CERT_FILE: "/etc/ssl/cert.pem",
  CORE_TLS_KEY_FILE: "/etc/ssl/key.pem",
  HOSTED_PROVIDERS: JSON.stringify({
    aadhaarWallet: { allowedOrigins: ["https://wallet.example.com"] },
    esign: { allowedOrigins: ["https://esign.example.com"] },
    pg: { allowedOrigins: ["https://pg.example.com"] },
  }),
};

describe("Integrity requestHash vectors", () => {
  it.each(vectorFile.vectors)("matches shared vector $id", (v) => {
    const actual = computeRequestHash({
      method: v.method,
      path: v.path,
      idempotencyKey: v.idempotencyKey,
      bodySha256Hex: sha256Hex(Buffer.from(v.bodyUtf8, "utf8")),
      xGeo: v.xGeo,
    });
    expect(actual).toBe(v.requestHash);
  });
});

describe("Integrity config guards", () => {
  beforeAll(() => {
    mkdirSync(saDir, { recursive: true });
    writeFileSync(saFile, JSON.stringify({ client_email: "fcm@example.com", private_key: "key" }));
  });
  afterAll(() => {
    rmSync(saDir, { recursive: true, force: true });
  });

  it.each(["simulated", "off"] as const)(
    "refuses INTEGRITY_MODE=%s when DEPLOY_ENV=production",
    (mode) => {
      expect(() =>
        loadConfig({
          ...baseEnv,
          INTEGRITY_MODE: mode,
        }),
      ).toThrow(/INTEGRITY_MODE/);
    },
  );
});

describe("evaluateIntegrityPolicy", () => {
  const nowMs = 1_800_000_000_000;
  const baseVerdict: IntegrityVerdict = {
    requestHash: "hash-123",
    timestampMs: nowMs - 5_000,
    packageName: "com.application.rdagent",
    appRecognition: "PLAY_RECOGNIZED",
    certDigests: ["cert-a"],
    versionCode: "42",
    deviceLabels: ["MEETS_DEVICE_INTEGRITY"],
    licensing: "LICENSED",
    testing: false,
  };
  const basePolicy = {
    expectedPackageName: "com.application.rdagent",
    allowedCertDigests: ["cert-a"],
    expectedRequestHash: "hash-123",
    maxAgeSeconds: 120,
    requireStrong: false,
    requireLicensed: true,
    isProduction: true,
    nowMs,
  };

  it("passes a valid verdict and treats UNEVALUATED licensing as pass", () => {
    expect(evaluateIntegrityPolicy(baseVerdict, basePolicy)).toEqual({
      ok: true,
      matchedCertDigest: "cert-a",
    });
    expect(
      evaluateIntegrityPolicy({ ...baseVerdict, licensing: "UNEVALUATED" }, basePolicy).ok,
    ).toBe(true);
  });

  it("normalizes hex cert digests to base64url", () => {
    const hex = "00".repeat(32);
    const b64u = Buffer.from(hex, "hex").toString("base64url");
    expect(
      evaluateIntegrityPolicy(
        { ...baseVerdict, certDigests: [b64u] },
        { ...basePolicy, allowedCertDigests: [hex] },
      ),
    ).toEqual({ ok: true, matchedCertDigest: b64u });
  });

  it.each([
    ["INTEGRITY_TESTING_RESPONSE", { testing: true }, {}],
    ["INTEGRITY_PACKAGE_MISMATCH", { packageName: "com.evil.app" }, {}],
    ["INTEGRITY_APP_UNRECOGNIZED", { appRecognition: "UNRECOGNIZED_VERSION" }, {}],
    ["INTEGRITY_CERT_MISMATCH", { certDigests: ["wrong-cert"] }, {}],
    ["INTEGRITY_DEVICE_UNTRUSTED", { deviceLabels: ["MEETS_BASIC_INTEGRITY"] }, {}],
    ["INTEGRITY_DEVICE_UNTRUSTED", {}, { requireStrong: true }],
    ["INTEGRITY_UNLICENSED", { licensing: "UNLICENSED" }, {}],
    ["INTEGRITY_REQUEST_HASH_MISMATCH", { requestHash: "other-hash" }, {}],
    ["INTEGRITY_TOKEN_STALE", { timestampMs: nowMs - 121_000 }, {}],
    ["INTEGRITY_TOKEN_STALE", { timestampMs: nowMs + 11_000 }, {}],
  ])("fails with %s", (reason, verdictPatch, policyPatch) => {
    const result = evaluateIntegrityPolicy(
      { ...baseVerdict, ...verdictPatch },
      { ...basePolicy, ...policyPatch },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe(reason);
  });
});

describe("SimulatedIntegrityVerifier", () => {
  it("verifies signed tokens and rejects tampered ones", async () => {
    const verifier = new SimulatedIntegrityVerifier("secret-key");
    const token = signSimulatedIntegrityToken({ requestHash: "abc" }, "secret-key");
    const verdict = await verifier.verify({ token });
    expect(verdict.requestHash).toBe("abc");

    await expect(verifier.verify({ token: token + "x" })).rejects.toBeInstanceOf(
      IntegrityTokenInvalidError,
    );
  });
});

describe("GoogleIntegrityVerifier", () => {
  it("behaves as unavailable when credentials are missing", async () => {
    const verifier = new GoogleIntegrityVerifier({ packageName: "com.application.rdagent" });
    await expect(verifier.verify({ token: "tok" })).rejects.toBeInstanceOf(
      IntegrityUnavailableError,
    );
  });

  it("decodes via local fake HTTP server with OAuth caching, retry on 5xx, and error mapping", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

    let tokenCalls = 0;
    let decodeMode: "ok" | "retry-500-then-ok" | "429" | "401" | "400" | "timeout" = "ok";
    let decodeCalls = 0;

    const server = createServer((req, res) => {
      if (req.url === "/oauth/token") {
        tokenCalls++;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ access_token: "acc-1", expires_in: 3600 }));
        return;
      }
      if (req.url === "/v1/com.application.rdagent:decodeIntegrityToken") {
        decodeCalls++;
        if (decodeMode === "retry-500-then-ok" && decodeCalls === 1) {
          res.writeHead(503);
          res.end();
          return;
        }
        if (decodeMode === "429") {
          res.writeHead(429);
          res.end();
          return;
        }
        if (decodeMode === "401") {
          res.writeHead(401);
          res.end();
          return;
        }
        if (decodeMode === "400") {
          res.writeHead(400);
          res.end();
          return;
        }
        if (decodeMode === "timeout") {
          setTimeout(() => {
            res.writeHead(200);
            res.end("{}");
          }, 200);
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            tokenPayloadExternal: {
              requestDetails: {
                requestPackageName: "com.application.rdagent",
                timestampMillis: "1800000000000",
                requestHash: "req-hash-1",
              },
              appIntegrity: {
                appRecognitionVerdict: "PLAY_RECOGNIZED",
                packageName: "com.application.rdagent",
                certificateSha256Digest: ["cert-1"],
                versionCode: "10",
              },
              deviceIntegrity: {
                deviceRecognitionVerdict: ["MEETS_DEVICE_INTEGRITY"],
              },
              accountDetails: {
                appLicensingVerdict: "LICENSED",
              },
            },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected port");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const verifier = new GoogleIntegrityVerifier({
        packageName: "com.application.rdagent",
        endpointBase: baseUrl,
        timeoutMs: 50,
        serviceAccountJson: JSON.stringify({
          client_email: "sa@example.iam.gserviceaccount.com",
          private_key: pem,
          token_uri: `${baseUrl}/oauth/token`,
        }),
      });

      const verdict = await verifier.verify({ token: "secret-integrity-token" });
      expect(verdict.requestHash).toBe("req-hash-1");
      expect(verdict.appRecognition).toBe("PLAY_RECOGNIZED");
      expect(tokenCalls).toBe(1);

      decodeMode = "retry-500-then-ok";
      decodeCalls = 0;
      const retried = await verifier.verify({ token: "secret-integrity-token" });
      expect(retried.requestHash).toBe("req-hash-1");
      expect(decodeCalls).toBe(2);
      expect(tokenCalls).toBe(1);

      decodeMode = "429";
      await expect(verifier.verify({ token: "t" })).rejects.toMatchObject({
        reason: "GOOGLE_HTTP_429",
      });

      decodeMode = "400";
      await expect(verifier.verify({ token: "t" })).rejects.toBeInstanceOf(
        IntegrityTokenInvalidError,
      );

      decodeMode = "timeout";
      await expect(verifier.verify({ token: "t" })).rejects.toMatchObject({
        reason: "GOOGLE_TIMEOUT",
      });

      decodeMode = "401";
      await expect(verifier.verify({ token: "t" })).rejects.toMatchObject({
        reason: "GOOGLE_HTTP_401",
      });
    } finally {
      server.close();
    }
  });
});

describe("evaluateMoneyLocation", () => {
  const nowMs = 1_800_000_000_000;
  const mumbai = {
    latitude: 19.076,
    longitude: 72.8777,
    accuracyM: 25,
    fixAt: new Date(nowMs - 10_000).toISOString(),
    precision: "precise" as const,
    mock: false,
  };
  const pune = {
    latitude: 18.5204,
    longitude: 73.8567,
    accuracyM: 25,
    fixAt: new Date(nowMs - 600_000).toISOString(),
    precision: "precise" as const,
    mock: false,
  };

  it("passes valid app and web fixes", () => {
    const appRes = evaluateMoneyLocation({
      geo: mumbai,
      flagPresent: true,
      isAppRoute: true,
      settings: defaultSecuritySettings,
      nowMs,
    });
    expect(appRes.error).toBeUndefined();
    expect(appRes.summary.result).toBe("pass");
    expect(appRes.summary.baseline).toBe("none");

    const webRes = evaluateMoneyLocation({
      geo: mumbai,
      flagPresent: false,
      isAppRoute: false,
      settings: defaultSecuritySettings,
      nowMs,
    });
    expect(webRes.error).toBeUndefined();
  });

  it("rejects missing real|mock flag on app but not web", () => {
    const res = evaluateMoneyLocation({
      geo: mumbai,
      flagPresent: false,
      isAppRoute: true,
      settings: defaultSecuritySettings,
      nowMs,
    });
    expect(res.error?.code).toBe("LOCATION_UNTRUSTED");
    expect(res.error?.reason).toBe("REQUEST_LOCATION_FLAG_MISSING");
  });

  it("rejects mock, approximate, high accuracy, expired age, outside India, and impossible travel", () => {
    expect(
      evaluateMoneyLocation({
        geo: { ...mumbai, mock: true },
        flagPresent: true,
        isAppRoute: true,
        settings: defaultSecuritySettings,
        nowMs,
      }).error?.code,
    ).toBe("LOCATION_MOCKED");

    expect(
      evaluateMoneyLocation({
        geo: { ...mumbai, precision: "approximate" },
        flagPresent: true,
        isAppRoute: true,
        settings: defaultSecuritySettings,
        nowMs,
      }).error?.reason,
    ).toBe("REQUEST_LOCATION_APPROXIMATE_NOT_ALLOWED");

    expect(
      evaluateMoneyLocation({
        geo: { ...mumbai, accuracyM: 201 },
        flagPresent: true,
        isAppRoute: true,
        settings: defaultSecuritySettings,
        nowMs,
      }).error?.reason,
    ).toBe("REQUEST_LOCATION_ACCURACY_TOO_HIGH");

    expect(
      evaluateMoneyLocation({
        geo: { ...mumbai, fixAt: new Date(nowMs - 121_000).toISOString() },
        flagPresent: true,
        isAppRoute: true,
        settings: defaultSecuritySettings,
        nowMs,
      }).error?.reason,
    ).toBe("REQUEST_LOCATION_MONEY_FIX_EXPIRED");

    expect(
      evaluateMoneyLocation({
        geo: { ...mumbai, latitude: 51.5, longitude: -0.12 },
        flagPresent: true,
        isAppRoute: true,
        settings: defaultSecuritySettings,
        nowMs,
      }).error?.reason,
    ).toBe("REQUEST_LOCATION_OUTSIDE_INDIA");

    // Mumbai to Pune (~118 km) in 10 minutes = ~708 km/h > 250 km/h
    const travel = evaluateMoneyLocation({
      geo: mumbai,
      flagPresent: true,
      isAppRoute: true,
      settings: defaultSecuritySettings,
      baseline: { geo: pune, at: new Date(pune.fixAt), source: "session" },
      nowMs,
    });
    expect(travel.error?.reason).toBe("REQUEST_LOCATION_IMPOSSIBLE_TRAVEL");
  });

  it("ignores stale baseline (> 24h) and small jitter (<= 5km)", () => {
    const staleBaseline = evaluateMoneyLocation({
      geo: mumbai,
      flagPresent: true,
      isAppRoute: true,
      settings: defaultSecuritySettings,
      baseline: {
        geo: { ...pune, fixAt: new Date(nowMs - 25 * 3600_000).toISOString() },
        at: new Date(nowMs - 25 * 3600_000),
        source: "submission",
      },
      nowMs,
    });
    expect(staleBaseline.error).toBeUndefined();
    expect(staleBaseline.summary.baseline).toBe("none");

    const jitter = evaluateMoneyLocation({
      geo: mumbai,
      flagPresent: true,
      isAppRoute: true,
      settings: defaultSecuritySettings,
      baseline: {
        geo: {
          ...mumbai,
          latitude: mumbai.latitude + 0.01, // ~1.1 km
          fixAt: new Date(nowMs - 15_000).toISOString(),
        },
        at: new Date(nowMs - 15_000),
        source: "session",
      },
      nowMs,
    });
    expect(jitter.error).toBeUndefined();
  });
});

describe("owner decisions 23 Dec 2026", () => {
  const settingsStore = (over: Partial<typeof defaultSecuritySettings>) => ({
    get: async () => ({ ...defaultSecuritySettings, ...over }),
    invalidate: async () => {},
    startInvalidationListener: async () => async () => {},
  });
  const fakeRequest = (headers: Record<string, string>, url = "/app/dmt/v1/transfers") =>
    ({
      headers,
      url,
      method: "POST",
      ip: "127.0.0.1",
      id: "req-1",
      routeOptions: { url, schema: { operationId: "appCreateDmtTransfer" } },
    }) as unknown as FastifyRequest;

  it("defaults Play Integrity to off", () => {
    expect(defaultSecuritySettings.integrityEnforcement).toBe("off");
  });

  it("rejects a client-reported unavailable token when enforced, whatever onUnavailable says", async () => {
    const enforcer = createIntegrityEnforcer({
      config: { INTEGRITY_CERT_SHA256: "", INTEGRITY_MODE: "simulated" } as never,
      db: undefined,
      redis: { set: async () => "OK" } as never,
      verifier: new SimulatedIntegrityVerifier("k"),
      settingsStore: settingsStore({
        integrityEnforcement: "enforce",
        integrityOnUnavailable: "allow",
      }),
    });
    await expect(
      runWithRequestChecks(() =>
        (enforcer as unknown as (r: FastifyRequest) => Promise<void>)(
          fakeRequest({ "x-integrity": "unavailable;NO_PLAY_SERVICES" }),
        ),
      ),
    ).rejects.toMatchObject({ code: "INTEGRITY_UNAVAILABLE" });
  });

  it("records location checks without blocking app or web money writes", async () => {
    const enforcer = createMoneyLocationEnforcer({
      db: undefined,
      settingsStore: settingsStore({}),
    }) as unknown as (r: FastifyRequest) => Promise<void>;
    const outside = {
      latitude: 51.5,
      longitude: -0.12,
      accuracyM: 3000,
      fixAt: new Date(Date.now() - 200_000).toISOString(),
      precision: "approximate" as const,
      mock: false,
    };
    for (const url of ["/app/dmt/v1/transfers", "/portal/dmt/v1/transfers"]) {
      const summary = await runWithRequestChecks(
        () =>
          new Promise<ReturnType<typeof getRequestLocationCheck>>((resolveCheck, reject) =>
            runWithRequestGeo(outside, new Date(), () => {
              enforcer(fakeRequest({}, url))
                .then(() => resolveCheck(getRequestLocationCheck()))
                .catch(reject);
            }),
          ),
      );
      expect(summary?.result).toBe("fail");
      expect(summary?.reasons).toContain("REQUEST_LOCATION_OUTSIDE_INDIA");
    }
  });
});

describe("PI-1 server review fixes", () => {
  const settingsStore = (over: Partial<typeof defaultSecuritySettings>) => ({
    get: async () => ({ ...defaultSecuritySettings, ...over }),
    invalidate: async () => {},
    startInvalidationListener: async () => async () => {},
  });
  const fakeRequest = (headers: Record<string, string>, url = "/app/dmt/v1/transfers") =>
    ({
      headers,
      url,
      method: "POST",
      ip: "127.0.0.1",
      id: "req-1",
      routeOptions: { url, schema: { operationId: "appCreateDmtTransfer" } },
    }) as unknown as FastifyRequest;

  it("defers saveSessionGeo on money routes until flushPendingSessionGeoSave (Finding 1)", async () => {
    let writes = 0;
    const fakeDb = {
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: async () => {
            writes += 1;
          },
        }),
      }),
    };
    const geo = {
      latitude: 28.6139,
      longitude: 77.209,
      accuracyM: 25,
      fixAt: new Date().toISOString(),
      precision: "precise" as const,
      mock: false,
    };
    await runWithRequestChecks(
      async () => {
        await new Promise<void>((resolveRun, rejectRun) => {
          runWithRequestGeo(geo, new Date(), () => {
            saveSessionGeo(fakeDb as never, "sess-1", "agent-1")
              .then(async () => {
                expect(writes).toBe(0);
                await flushPendingSessionGeoSave();
                expect(writes).toBe(1);
                resolveRun();
              })
              .catch(rejectRun);
          });
        });
      },
      { deferSessionGeo: true },
    );
  });

  it("handles aborted and over-limit bodies in rawBodyHashHook without unhandled stream errors (Finding 4)", async () => {
    const app = Fastify({ bodyLimit: 16 });
    app.addHook("preParsing", rawBodyHashHook);
    app.post("/app/v1/money", async () => ({ ok: true }));

    // Over-limit body
    const overLimit = await app.inject({
      method: "POST",
      url: "/app/v1/money",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ data: "x".repeat(64) }),
    });
    expect(overLimit.statusCode).toBe(413);

    // Direct aborted payload stream
    const payload = new PassThrough();
    const raw = new EventEmitter();
    let returnedTee: NodeJS.ReadWriteStream | undefined;
    rawBodyHashHook.call(
      app,
      { raw } as unknown as FastifyRequest,
      {} as never,
      payload as never,
      (_err, stream) => {
        returnedTee = stream as unknown as NodeJS.ReadWriteStream;
      },
    );
    expect(returnedTee).toBeDefined();
    expect(() => {
      payload.emit("error", new Error("client aborted"));
      raw.emit("close");
    }).not.toThrow();

    await app.close();
  });

  it("maps bad SA key & stalled response.json() to IntegrityUnavailableError and single-flights OAuth refresh (Finding 5)", async () => {
    const badKeyVerifier = new GoogleIntegrityVerifier({
      packageName: "com.application.rdagent",
      serviceAccountJson: JSON.stringify({
        client_email: "sa@example.com",
        private_key: "not-a-valid-pem-key",
      }),
    });
    await expect(badKeyVerifier.verify({ token: "tok" })).rejects.toBeInstanceOf(
      IntegrityUnavailableError,
    );

    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    let authCalls = 0;
    const verifier = new GoogleIntegrityVerifier({
      packageName: "com.application.rdagent",
      serviceAccountJson: JSON.stringify({
        client_email: "sa@example.com",
        private_key: privateKey,
        token_uri: "https://oauth.invalid/token",
      }),
      fetch: async (url) => {
        if (String(url).includes("oauth.invalid")) {
          authCalls += 1;
          await new Promise((r) => setTimeout(r, 15));
          return new Response(JSON.stringify({ access_token: "at-1", expires_in: 3600 }), {
            status: 200,
          });
        }
        return {
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError("stalled/truncated JSON");
          },
        } as unknown as Response;
      },
    });
    const results = await Promise.allSettled([
      verifier.verify({ token: "tok-1" }),
      verifier.verify({ token: "tok-2" }),
    ]);
    expect(authCalls).toBe(1);
    expect(
      results.every(
        (r) => r.status === "rejected" && r.reason instanceof IntegrityUnavailableError,
      ),
    ).toBe(true);
  });

  it("handles exemption lookup DB errors according to enforcement mode (Finding 5)", async () => {
    const failingDb = {
      select: () => ({
        from: () => ({
          where: async () => {
            throw new Error("db down");
          },
        }),
      }),
    };
    const logOnly = createIntegrityEnforcer({
      config: { INTEGRITY_CERT_SHA256: "", INTEGRITY_MODE: "simulated" } as never,
      db: failingDb as never,
      redis: { set: async () => "OK" } as never,
      verifier: new SimulatedIntegrityVerifier("k"),
      settingsStore: settingsStore({ integrityEnforcement: "log_only" }),
    });
    const reqWithAgent = Object.assign(fakeRequest({}), { appSession: { agentId: "agent-1" } });
    const logOnlyRecord = await runWithRequestChecks(async () => {
      await (logOnly as unknown as (r: FastifyRequest) => Promise<void>)(reqWithAgent);
      return getRequestIntegrity();
    });
    expect(logOnlyRecord).toMatchObject({
      result: "unavailable",
      reason: "EXEMPTION_LOOKUP_FAILED",
    });

    const enforce = createIntegrityEnforcer({
      config: { INTEGRITY_CERT_SHA256: "", INTEGRITY_MODE: "simulated" } as never,
      db: failingDb as never,
      redis: { set: async () => "OK" } as never,
      verifier: new SimulatedIntegrityVerifier("k"),
      settingsStore: settingsStore({ integrityEnforcement: "enforce" }),
    });
    await expect(
      runWithRequestChecks(() =>
        (enforce as unknown as (r: FastifyRequest) => Promise<void>)(reqWithAgent),
      ),
    ).rejects.toMatchObject({ code: "INTEGRITY_UNAVAILABLE" });
  });

  it("skips attestation on completed idempotent retries without needing a new token (Finding 6)", async () => {
    const completedDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ key: "idem-1" }],
          }),
        }),
      }),
    };
    const enforcer = createIntegrityEnforcer({
      config: { INTEGRITY_CERT_SHA256: "", INTEGRITY_MODE: "simulated" } as never,
      db: completedDb as never,
      redis: { set: async () => "OK" } as never,
      verifier: new SimulatedIntegrityVerifier("k"),
      settingsStore: settingsStore({ integrityEnforcement: "enforce" }),
    });
    const req = Object.assign(fakeRequest({ "idempotency-key": "idem-1" }), {
      appSession: { agentId: "agent-1" },
    });
    const record = await runWithRequestChecks(async () => {
      await (enforcer as unknown as (r: FastifyRequest) => Promise<void>)(req);
      return getRequestIntegrity();
    });
    expect(record).toMatchObject({ result: "skipped", reason: "IDEMPOTENT_REPLAY" });
  });

  it("connects subscriber before SUBSCRIBE and prevents stale in-flight cache fill after invalidate (Finding 7)", async () => {
    const events: string[] = [];
    let resolveGet!: (v: string | null) => void;
    const fakeRedis = {
      get: () =>
        new Promise<string | null>((r) => {
          resolveGet = r;
        }),
      set: async () => "OK",
      del: async () => 1,
      duplicate: () => {
        const sub = new EventEmitter() as EventEmitter & {
          status: string;
          connect: () => Promise<void>;
          subscribe: (ch: string) => Promise<void>;
          unsubscribe: (ch: string) => Promise<void>;
          disconnect: () => void;
        };
        sub.status = "wait";
        sub.connect = async () => {
          events.push("connect");
          sub.status = "ready";
        };
        sub.subscribe = async () => {
          events.push("subscribe");
        };
        sub.unsubscribe = async () => {};
        sub.disconnect = () => {};
        return sub;
      },
    };
    const store = createSecuritySettingsStore(undefined, fakeRedis as never, "test");
    const stop = await store.startInvalidationListener();
    expect(events.slice(0, 2)).toEqual(["connect", "subscribe"]);
    await stop();

    // In-flight get() interrupted by invalidate() must not populate stale memoryCache
    const stale = { ...defaultSecuritySettings, integrityEnforcement: "enforce" as const };
    const pendingGet = store.get();
    await store.invalidate();
    resolveGet(JSON.stringify(stale));
    await pendingGet;
    const nextGet = store.get();
    resolveGet(null);
    expect((await nextGet).integrityEnforcement).toBe("off");
  });

  it("treats Redis SET NX failure as unavailable and requires INTEGRITY_SIM_KEY outside local/test (Finding 8)", async () => {
    const failingRedis = {
      set: async () => {
        throw new Error("redis down");
      },
    };
    const token = signSimulatedIntegrityToken(
      {
        requestHash: "h",
        packageName: "com.application.rdagent",
        certDigests: ["dev-cert-digest"],
      },
      "k",
    );

    const logOnly = createIntegrityEnforcer({
      config: {
        INTEGRITY_PACKAGE_NAME: "com.application.rdagent",
        INTEGRITY_CERT_SHA256: "",
        INTEGRITY_MODE: "simulated",
        INTEGRITY_MAX_AGE_SECONDS: 120,
        INTEGRITY_REQUIRE_STRONG: false,
        DEPLOY_ENV: "local",
      } as never,
      db: undefined,
      redis: failingRedis as never,
      verifier: new SimulatedIntegrityVerifier("k"),
      settingsStore: settingsStore({ integrityEnforcement: "log_only" }),
    });
    const record = await runWithRequestChecks(async () => {
      await (logOnly as unknown as (r: FastifyRequest) => Promise<void>)(
        fakeRequest({ "x-integrity": token }),
      );
      return getRequestIntegrity();
    });
    expect(record).toMatchObject({
      result: "unavailable",
      reason: "INTEGRITY_REPLAY_STORE_UNAVAILABLE",
    });

    const enforce = createIntegrityEnforcer({
      config: {
        INTEGRITY_PACKAGE_NAME: "com.application.rdagent",
        INTEGRITY_CERT_SHA256: "",
        INTEGRITY_MODE: "simulated",
        INTEGRITY_MAX_AGE_SECONDS: 120,
        INTEGRITY_REQUIRE_STRONG: false,
        DEPLOY_ENV: "local",
      } as never,
      db: undefined,
      redis: failingRedis as never,
      verifier: new SimulatedIntegrityVerifier("k"),
      settingsStore: settingsStore({ integrityEnforcement: "enforce" }),
    });
    await expect(
      runWithRequestChecks(() =>
        (enforce as unknown as (r: FastifyRequest) => Promise<void>)(
          fakeRequest({ "x-integrity": token }),
        ),
      ),
    ).rejects.toMatchObject({ code: "INTEGRITY_UNAVAILABLE" });

    expect(() =>
      loadConfig({
        ...baseEnv,
        DEPLOY_ENV: "test",
        NODE_ENV: "production",
        PUSH_TRANSPORT: "fake",
        INTEGRITY_MODE: "simulated",
      }),
    ).toThrow(/INTEGRITY_SIM_KEY/);
  });

  it("evaluates money-fix age at request receipt rather than after attestation latency (Finding 10)", async () => {
    const enforcer = createMoneyLocationEnforcer({
      db: undefined,
      settingsStore: settingsStore({ locationMoneyMaxAgeS: 120 }),
    }) as unknown as (r: FastifyRequest) => Promise<void>;
    const receivedAt = new Date(Date.now() - 5_000);
    const fixAt = new Date(receivedAt.getTime() - 119_000).toISOString();
    const geo = {
      latitude: 28.6139,
      longitude: 77.209,
      accuracyM: 25,
      fixAt,
      precision: "precise" as const,
      mock: false,
    };
    const summary = await runWithRequestChecks(
      () =>
        new Promise<ReturnType<typeof getRequestLocationCheck>>((resolveCheck, reject) =>
          runWithRequestGeo(
            geo,
            receivedAt,
            () => {
              enforcer(fakeRequest({}))
                .then(() => resolveCheck(getRequestLocationCheck()))
                .catch(reject);
            },
            true,
          ),
        ),
    );
    expect(summary?.ageMs).toBe(119_000);
    expect(summary?.reasons).not.toContain("REQUEST_LOCATION_MONEY_FIX_EXPIRED");
  });
});
