import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import type { createKeyring } from "../../platform/keyring.js";
import { redisPrefix } from "../../platform/redis.js";
import type { EmailOtpSender } from "../onboarding/auth.js";

const jobSchema = z.strictObject({
  purpose: z.literal("otp"),
  envelope: z.strictObject({ version: z.string(), value: z.string() }),
});
const messageSchema = z.strictObject({
  email: z.string(),
  code: z.string(),
  challengeId: z.string(),
  mobile: z.string(),
});
type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

export function createEmailQueue(connection: Redis, config: Config, keyring: Keyring) {
  const queue = new Queue("email", {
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
    available: () =>
      config.TEST_AUTH_ENABLED ||
      config.EMAIL_TRANSPORT === "smtp" ||
      (config.EMAIL_TRANSPORT === "fake" &&
        config.DEPLOY_ENV !== "production" &&
        config.NODE_ENV !== "production"),
    async send(email: string, code: string, challengeId: string, mobile: string) {
      const envelope = keyring.encrypt(JSON.stringify({ email, code, challengeId, mobile }));
      await queue.add("send", { purpose: "otp", envelope });
    },
    close: () => queue.close(),
  } satisfies EmailOtpSender & { close(): Promise<void> };
}

export function createEmailWorker(
  connection: Redis,
  config: Config,
  keyring: Keyring,
  sender: EmailOtpSender,
) {
  return new Worker(
    "email",
    async (job) => {
      if (Date.now() - job.timestamp >= config.OTP_TTL_SECONDS * 1000) return;
      try {
        const { envelope } = jobSchema.parse(job.data);
        const { email, code, challengeId, mobile } = messageSchema.parse(
          JSON.parse(keyring.decrypt(envelope.version, envelope.value)),
        );
        await sender.send(email, code, challengeId, mobile);
      } catch {
        throw new Error("Email delivery failed");
      }
    },
    { connection, prefix: `${redisPrefix(config)}queue`, concurrency: 5 },
  );
}
