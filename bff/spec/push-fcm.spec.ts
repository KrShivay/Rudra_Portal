import { generateKeyPairSync, createVerify } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  buildFcmMessage,
  fcmPushSender,
  PushTokenInvalidError,
  PushTransientError,
} from "../src/modules/notifications/fcm.js";
import { createPushSender, sendPushJob } from "../src/modules/notifications/push.js";
import { testConfig } from "./helpers.js";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const credentials = {
  client_email: "fcm-test@example-project.iam.gserviceaccount.com",
  private_key: privateKey,
};

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("FCM push adapter", () => {
  let workDir: string;
  let saFile: string;

  beforeAll(() => {
    workDir = mkdtempSync(join(tmpdir(), "rudra-fcm-spec-"));
    saFile = join(workDir, "sa.json");
    writeFileSync(saFile, JSON.stringify(credentials), "utf8");
  });

  afterAll(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it("exchanges a signed RS256 service-account JWT and sends platform-specific FCM HTTP v1 payloads", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url) === "https://oauth2.googleapis.com/token") {
        return jsonResponse(200, { access_token: "ya29.fake-token-1", expires_in: 3600 });
      }
      return jsonResponse(200, { name: "projects/rudra-test/messages/1" });
    });

    const config = {
      ...testConfig(),
      PUSH_TRANSPORT: "fcm" as const,
      FCM_PROJECT_ID: "rudra-test",
      FCM_SERVICE_ACCOUNT_FILE: saFile,
    };

    const sender = fcmPushSender(config, { fetch: fakeFetch, now: () => 1_700_000_000_000 });
    await sender.send("web-token-1", "new_device_login", "web");
    await sender.send("android-token-1", "tpin_changed", "android");

    expect(calls).toHaveLength(3);
    // Verify JWT exchange
    const tokenCall = calls[0]!;
    expect(tokenCall.url).toBe("https://oauth2.googleapis.com/token");
    const params = new URLSearchParams(String(tokenCall.init?.body));
    expect(params.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const jwt = params.get("assertion")!;
    const [headerB64, claimsB64, sigB64] = jwt.split(".");
    expect(JSON.parse(Buffer.from(headerB64!, "base64url").toString("utf8"))).toEqual({
      alg: "RS256",
      typ: "JWT",
    });
    expect(JSON.parse(Buffer.from(claimsB64!, "base64url").toString("utf8"))).toEqual({
      iss: credentials.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${claimsB64}`);
    verifier.end();
    expect(verifier.verify(publicKey, Buffer.from(sigB64!, "base64url"))).toBe(true);

    // Verify web send
    expect(calls[1]!.url).toBe("https://fcm.googleapis.com/v1/projects/rudra-test/messages:send");
    expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({
      message: {
        token: "web-token-1",
        notification: {
          title: "New device sign-in",
          body: "Your account was signed in from a new device. If this was not you, contact support immediately.",
        },
        data: { event: "new_device_login" },
        webpush: { headers: { Urgency: "high" } },
      },
    });

    // Verify android send (and cached access token reused)
    expect(JSON.parse(String(calls[2]!.init?.body))).toEqual({
      message: {
        token: "android-token-1",
        notification: {
          title: "TPIN changed",
          body: "Your account TPIN was changed. If this was not you, contact support immediately.",
        },
        data: { event: "tpin_changed" },
        android: { priority: "HIGH" },
      },
    });
  });

  it("caches the access token until near expiry and refreshes on expiry or 401", async () => {
    let nowMs = 1_700_000_000_000;
    let tokenCounter = 0;
    let force401 = false;
    const fakeFetch = vi.fn<typeof globalThis.fetch>(async (url) => {
      if (String(url) === "https://oauth2.googleapis.com/token") {
        tokenCounter += 1;
        return jsonResponse(200, { access_token: `token-${tokenCounter}`, expires_in: 300 });
      }
      if (force401) {
        force401 = false;
        return jsonResponse(401, { error: { code: 401, status: "UNAUTHENTICATED" } });
      }
      return jsonResponse(200, { name: "ok" });
    });

    const config = {
      ...testConfig(),
      PUSH_TRANSPORT: "fcm" as const,
      FCM_PROJECT_ID: "rudra-test",
      FCM_SERVICE_ACCOUNT_FILE: saFile,
    };
    const sender = fcmPushSender(config, { fetch: fakeFetch, now: () => nowMs, credentials });

    await sender.send("t1", "wrong_pin");
    nowMs += 200_000; // still within 300s - 60s buffer
    await sender.send("t1", "wrong_pin");
    expect(tokenCounter).toBe(1);

    nowMs += 50_000; // past 240s buffer -> refreshes
    await sender.send("t1", "wrong_pin");
    expect(tokenCounter).toBe(2);

    force401 = true; // 401 forces immediate refresh & retry
    await sender.send("t1", "wrong_pin");
    expect(tokenCounter).toBe(3);
  });

  it("throws PushTokenInvalidError on UNREGISTERED/INVALID_ARGUMENT and sendPushJob revokes without failing remaining tokens", async () => {
    const fakeFetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      if (String(url) === "https://oauth2.googleapis.com/token") {
        return jsonResponse(200, { access_token: "ya29.fake", expires_in: 3600 });
      }
      const parsed = JSON.parse(String(init?.body)) as { message: { token: string } };
      if (parsed.message.token === "dead-token") {
        return jsonResponse(404, {
          error: {
            code: 404,
            status: "NOT_FOUND",
            details: [
              {
                "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                errorCode: "UNREGISTERED",
              },
            ],
          },
        });
      }
      if (parsed.message.token === "bad-token") {
        return jsonResponse(400, {
          error: {
            code: 400,
            status: "INVALID_ARGUMENT",
            details: [
              {
                "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                errorCode: "INVALID_ARGUMENT",
              },
            ],
          },
        });
      }
      return jsonResponse(200, { name: "ok" });
    });

    const config = {
      ...testConfig(),
      PUSH_TRANSPORT: "fcm" as const,
      FCM_PROJECT_ID: "rudra-test",
      FCM_SERVICE_ACCOUNT_FILE: saFile,
    };
    const sender = fcmPushSender(config, { fetch: fakeFetch, credentials });

    await expect(sender.send("dead-token", "factor_locked")).rejects.toBeInstanceOf(
      PushTokenInvalidError,
    );
    await expect(sender.send("bad-token", "factor_locked")).rejects.toBeInstanceOf(
      PushTokenInvalidError,
    );

    const revoked: string[] = [];
    const agentId = randomUUID();
    await sendPushJob(
      { agentId, event: "factor_locked" },
      {
        tokens: async () => [
          { token: "dead-token", platform: "android" },
          { token: "good-token", platform: "web" },
        ],
        revoke: async (token) => {
          revoked.push(token);
        },
      },
      sender,
    );
    expect(revoked).toEqual(["dead-token"]);
  });

  it("retries transient FCM errors honoring Retry-After and throws PushTransientError when exhausted", async () => {
    const sleeps: number[] = [];
    let attempts = 0;
    const fakeFetch = vi.fn<typeof globalThis.fetch>(async (url) => {
      if (String(url) === "https://oauth2.googleapis.com/token") {
        return jsonResponse(200, { access_token: "ya29.fake", expires_in: 3600 });
      }
      attempts += 1;
      if (attempts === 1) {
        return jsonResponse(
          429,
          { error: { status: "RESOURCE_EXHAUSTED", details: [{ errorCode: "QUOTA_EXCEEDED" }] } },
          { "retry-after": "3" },
        );
      }
      if (attempts === 2) {
        return jsonResponse(503, {
          error: { status: "UNAVAILABLE", details: [{ errorCode: "UNAVAILABLE" }] },
        });
      }
      return jsonResponse(200, { name: "ok" });
    });

    const config = {
      ...testConfig(),
      PUSH_TRANSPORT: "fcm" as const,
      FCM_PROJECT_ID: "rudra-test",
      FCM_SERVICE_ACCOUNT_FILE: saFile,
    };
    const sender = fcmPushSender(config, {
      fetch: fakeFetch,
      credentials,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      maxTransientRetries: 2,
      baseBackoffMs: 250,
    });

    await sender.send("t1", "new_device_login");
    expect(attempts).toBe(3);
    expect(sleeps).toEqual([3000, 500]);

    // Exhausted retries throw PushTransientError for BullMQ backoff
    const alwaysFail = vi.fn<typeof globalThis.fetch>(async (url) => {
      if (String(url) === "https://oauth2.googleapis.com/token") {
        return jsonResponse(200, { access_token: "ya29.fake", expires_in: 3600 });
      }
      return jsonResponse(500, {
        error: { status: "INTERNAL", details: [{ errorCode: "INTERNAL" }] },
      });
    });
    const failingSender = fcmPushSender(config, {
      fetch: alwaysFail,
      credentials,
      sleep: async () => {},
      maxTransientRetries: 1,
      baseBackoffMs: 10,
    });
    await expect(failingSender.send("t1", "new_device_login")).rejects.toBeInstanceOf(
      PushTransientError,
    );
  });

  it("createPushSender constructs an FCM sender when configured", () => {
    const config = {
      ...testConfig(),
      PUSH_TRANSPORT: "fcm" as const,
      FCM_PROJECT_ID: "rudra-test",
      FCM_SERVICE_ACCOUNT_FILE: saFile,
    };
    const sender = createPushSender(config, () => {});
    expect(typeof sender.send).toBe("function");
    expect(buildFcmMessage("t1", "wrong_otp", "ios").message).not.toHaveProperty("webpush");
    expect(buildFcmMessage("t1", "wrong_otp", "ios").message).not.toHaveProperty("android");
  });
});
