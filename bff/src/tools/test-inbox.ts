// Test server only: print and consume one fixture OTP. Invoked through the SSH helper.
import { loadConfig } from "../platform/config.js";
import { createRedis } from "../platform/redis.js";
import {
  assertTestAuth,
  assertTestAuthHost,
  TestAuthError,
  testAuthDiagnostic,
  challengeIdPattern,
  createTestInbox,
} from "../modules/test-auth/test-auth.js";

async function main() {
  const id = process.argv[2] ?? "";
  if (!challengeIdPattern.test(id)) throw new TestAuthError("Usage: test-inbox <challenge-uuid>");
  const config = loadConfig();
  assertTestAuth(config);
  assertTestAuthHost(config);
  const redis = createRedis(config);
  try {
    await redis.connect();
    const inbox = createTestInbox(redis, config.OTP_TTL_SECONDS);
    const deadline = Date.now() + 10_000;
    let code = await inbox.take(id);
    while (!code && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(250, deadline - Date.now())));
      code = await inbox.take(id);
    }
    if (!code) throw new TestAuthError("No code for this challenge (expired or already read)");
    process.stdout.write(`${code}\n`);
  } finally {
    redis.disconnect();
  }
}
void main().catch((error: unknown) => {
  process.stderr.write(`test-inbox failed: ${testAuthDiagnostic(error)}\n`);
  process.exitCode = 1;
});
