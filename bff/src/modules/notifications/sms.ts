import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import type { createKeyring } from "../../platform/keyring.js";
import { redisPrefix } from "../../platform/redis.js";
import type { SmsSender } from "../auth/otp.js";

const jobSchema = z.strictObject({
  purpose: z.literal("otp"),
  envelope: z.strictObject({ version: z.string(), value: z.string() }),
});
const messageSchema = z.strictObject({
  mobile: z.string(),
  code: z.string(),
  challengeId: z.string(),
});
type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

export function createSmsQueue(connection: Redis, config: Config, keyring: Keyring) {
  const queue = new Queue("sms", {
    connection,
    prefix: `${redisPrefix(config)}queue`,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true,
      removeOnFail: 50,
    },
  });
  return {
    available: () => config.TEST_AUTH_ENABLED || config.NODE_ENV !== "production",
    async send(mobile: string, code: string, challengeId: string) {
      const envelope = keyring.encrypt(JSON.stringify({ mobile, code, challengeId }));
      await queue.add("send", { purpose: "otp", envelope });
    },
    close: () => queue.close(),
  } satisfies SmsSender & { close(): Promise<void> };
}

export function createSmsWorker(
  connection: Redis,
  config: Config,
  keyring: Keyring,
  sender: SmsSender,
) {
  return new Worker(
    "sms",
    async (job) => {
      if (Date.now() - job.timestamp >= config.OTP_TTL_SECONDS * 1000) return;
      try {
        const { envelope } = jobSchema.parse(job.data);
        const message = messageSchema.parse(
          JSON.parse(keyring.decrypt(envelope.version, envelope.value)),
        );
        await sender.send(message.mobile, message.code, message.challengeId);
      } catch {
        throw new Error("SMS delivery failed");
      }
    },
    {
      connection,
      prefix: `${redisPrefix(config)}queue`,
      concurrency: 5,
    },
  );
}
