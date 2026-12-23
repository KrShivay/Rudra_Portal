import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import {
  applicantTestEmail,
  applicantTestMobile,
  assertTestAuth,
  assertTestAuthHost,
  challengeIdPattern,
  createTestInbox,
} from "../../../../bff/src/modules/test-auth/test-auth.ts";
import { loadConfig } from "../../../../bff/src/platform/config.ts";
import { createRedis } from "../../../../bff/src/platform/redis.ts";
import { localRoot, localSecrets } from "../../../../e2e/support/local-deploy.ts";

async function latestOtp(redis, inbox, recipient) {
  const index = createHash("sha256").update(recipient).digest("hex");
  const deadline = Date.now() + 10_000;
  do {
    // The same per-recipient index as deploy/local/otp.sh. All codes have the same TTL.
    const ids = (await redis.smembers(`test-sms:index:${index}`)).filter((id) =>
      challengeIdPattern.test(id),
    );
    if (ids.length) {
      const pipeline = redis.pipeline();
      for (const id of ids) pipeline.pttl(`test-sms:${id}`);
      const ttls = await pipeline.exec();
      let best = -1;
      let latest;
      for (const [i, [error, ttl]] of ttls.entries()) {
        if (error) throw error;
        if (ttl > best && ttl > 0) {
          best = ttl;
          latest = ids[i];
        }
      }
      if (latest) {
        const otp = await inbox.take(latest);
        if (/^\d{6}$/.test(otp ?? "")) return otp;
      }
    }
    await pause(250);
  } while (Date.now() < deadline);
  return null;
}

async function readJsonBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 1024) throw new Error("Body too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function handleHostedMode(req, res, send, coreBaseUrl) {
  if (req.method !== "POST") return send(405, { error: "Method not allowed" });
  const target = new URL("/_sim/onboarding/hosted-mode", coreBaseUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(target.hostname)) {
    return send(400, { error: "Core simulator URL must be loopback" });
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return send(400, { error: "Invalid JSON body" });
  }
  if (
    !body ||
    typeof body !== "object" ||
    (body.kind !== "wallet" && body.kind !== "esign") ||
    typeof body.openInBrowser !== "boolean" ||
    (body.remaining !== undefined && (!Number.isInteger(body.remaining) || body.remaining < 0 || body.remaining > 10))
  ) {
    return send(400, { error: "Expected { kind: wallet|esign, openInBrowser: boolean, remaining?: int }" });
  }
  const upstream = await fetch(target, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await upstream.text();
  res.writeHead(upstream.status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(text || "{}");
}

async function main() {
  const secrets = await localSecrets("local.env.enc");
  const config = loadConfig({ ...process.env, ...secrets });
  assertTestAuth(config);
  assertTestAuthHost(config, () => existsSync(resolve(localRoot(), "etc/rudra-test-auth")));
  const url = new URL(config.REDIS_URL);
  if (
    url.protocol !== "redis:" ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "56379" ||
    !url.password
  ) {
    throw new Error("Expected authenticated Redis on the local deploy port");
  }

  const redis = createRedis(config);
  await redis.connect();
  const inbox = createTestInbox(redis, config.OTP_TTL_SECONDS);
  const server = createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      const request = new URL(req.url, "http://127.0.0.1:3999");
      if (request.pathname === "/sim/onboarding/hosted-mode") {
        if (!config.CORE_BASE_URL) return send(500, { error: "Missing CORE_BASE_URL" });
        return await handleHostedMode(req, res, send, config.CORE_BASE_URL);
      }
      if (request.pathname !== "/otp") return send(404, { error: "Unknown path" });
      if (req.method !== "GET") return send(405, { error: "Method not allowed" });
      const mobile = request.searchParams.get("mobile") ?? "";
      const email = request.searchParams.get("email") ?? "";
      if (
        request.searchParams.size !== 1 ||
        (!applicantTestMobile.test(mobile) && !applicantTestEmail.test(email))
      ) {
        return send(400, { error: "Expected one fictional applicant mobile or email" });
      }

      const otp = await latestOtp(redis, inbox, mobile || `email:${email.toLowerCase()}`);
      return otp ? send(200, { otp }) : send(404, { error: "No unread OTP" });
    } catch {
      return send(500, { error: "Could not process local test relay request" });
    }
  });
  server.on("error", () => {
    redis.disconnect();
    process.stderr.write("Could not listen on 127.0.0.1:3999\n");
    process.exitCode = 1;
  });
  server.listen(3999, "127.0.0.1", () => process.stdout.write("OTP relay ready\n"));
}

main().catch(() => {
  // Do not log config values, decrypted environment, or Redis diagnostics.
  process.stderr.write("Could not connect to the local deploy test inbox\n");
  process.exit(1);
});
