// One long-lived reader for the local test inbox, with the same guards as
// bff/src/tools/test-inbox.ts. Challenge IDs come in on stdin, one per line;
// "<id> <code>" goes out, or "<id>" alone when there is no code.
import { createInterface } from "node:readline";
import { loadConfig } from "../bff/src/platform/config.js";
import { createRedis } from "../bff/src/platform/redis.js";
import {
  assertTestAuth,
  assertTestAuthHost,
  challengeIdPattern,
  createTestInbox,
} from "../bff/src/modules/test-auth/test-auth.js";

const config = loadConfig();
assertTestAuth(config);
assertTestAuthHost(config);
const redis = createRedis(config);
await redis.connect();
const inbox = createTestInbox(redis, config.OTP_TTL_SECONDS);

async function take(id: string) {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const code = await inbox.take(id);
    if (code || Date.now() >= deadline) return code;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

createInterface({ input: process.stdin })
  .on("line", (id) => {
    if (!challengeIdPattern.test(id)) return;
    void take(id)
      .catch(() => null)
      .then((code) => process.stdout.write(code ? `${id} ${code}\n` : `${id}\n`));
  })
  .on("close", () => redis.disconnect());
