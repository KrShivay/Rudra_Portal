import { Queue, UnrecoverableError, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { z } from "zod";
import { ConfigurationError, type Config } from "../../platform/config.js";
import type { createKeyring } from "../../platform/keyring.js";
import { redisPrefix } from "../../platform/redis.js";
import { fakeSmsSender, type SmsSender } from "../auth/otp.js";
import {
  classifySmsFailure,
  type createSmsDeliveryStore,
  SmsDeliveryError,
} from "./sms-delivery.js";

const jobSchema = z.strictObject({
  purpose: z.enum(["otp", "password_reset"]),
  envelope: z.strictObject({ version: z.string(), value: z.string() }),
});
const messageSchema = z.strictObject({
  mobile: z.string(),
  code: z.string(),
  challengeId: z.string(),
});
const passwordResetMessage = z.strictObject({ mobile: z.string() });
type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;
type DeliveryStore = ReturnType<typeof createSmsDeliveryStore>;

export function createSmsSender(
  config: Config,
  options: { log: (maskedMobile: string) => void; testSender?: SmsSender },
): SmsSender {
  if (config.TEST_AUTH_ENABLED && options.testSender)
    return {
      ...options.testSender,
      sendPasswordReset: async (mobile) => options.log(`******${mobile.slice(-4)}`),
    };
  if (config.SMS_TRANSPORT === "fake") return fakeSmsSender(config, options.log);
  throw new ConfigurationError(
    ["SMS_TRANSPORT"],
    `SMS provider adapter for "${config.SMS_TRANSPORT}" is not implemented`,
  );
}

export function trackInProcessSms(
  sender: SmsSender,
  delivery: DeliveryStore,
  testAuthEnabled: boolean,
): SmsSender {
  return {
    available: () => sender.available(),
    sendPasswordReset: (mobile) => sender.sendPasswordReset?.(mobile) ?? Promise.resolve(),
    async send(mobile, code, challengeId) {
      await delivery.queued(challengeId);
      try {
        if (!sender.available())
          throw new SmsDeliveryError(
            "PROVIDER_UNAVAILABLE",
            "NOTIFICATIONS_SMS_IN_PROCESS_PROVIDER_UNAVAILABLE",
          );
        await sender.send(mobile, code, challengeId);
      } catch (error) {
        const reason = classifySmsFailure(error, testAuthEnabled);
        await delivery.failed(challengeId, reason);
        throw new SmsDeliveryError(reason, "NOTIFICATIONS_SMS_IN_PROCESS_DELIVERY_FAILED");
      }
      await delivery.sent(challengeId);
    },
  };
}

export function createSmsQueue(
  connection: Redis,
  config: Config,
  keyring: Keyring,
  delivery: DeliveryStore,
) {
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
  const available = () =>
    config.TEST_AUTH_ENABLED ||
    (config.SMS_TRANSPORT === "fake" &&
      config.DEPLOY_ENV !== "production" &&
      config.NODE_ENV !== "production");
  return {
    available,
    async send(mobile: string, code: string, challengeId: string) {
      const envelope = keyring.encrypt(JSON.stringify({ mobile, code, challengeId }));
      await delivery.queued(challengeId);
      try {
        if (!available())
          throw new SmsDeliveryError(
            "PROVIDER_UNAVAILABLE",
            "NOTIFICATIONS_SMS_QUEUE_PROVIDER_UNAVAILABLE",
          );
        await queue.add("send", { purpose: "otp", envelope });
      } catch {
        await delivery.failed(challengeId, "PROVIDER_UNAVAILABLE");
        throw new SmsDeliveryError(
          "PROVIDER_UNAVAILABLE",
          "NOTIFICATIONS_SMS_QUEUE_ENQUEUE_FAILED",
        );
      }
    },
    async sendPasswordReset(mobile: string) {
      if (!available()) throw new Error("SMS sender unavailable");
      const envelope = keyring.encrypt(JSON.stringify({ mobile }));
      await queue.add("send", { purpose: "password_reset", envelope });
    },
    close: () => queue.close(),
  } satisfies SmsSender & { close(): Promise<void> };
}

export function createSmsWorker(
  connection: Redis,
  config: Config,
  keyring: Keyring,
  sender: SmsSender,
  delivery: DeliveryStore,
) {
  return new Worker(
    "sms",
    async (job) => {
      if (Date.now() - job.timestamp >= config.OTP_TTL_SECONDS * 1000) return;
      let decoded: unknown;
      let purpose: z.infer<typeof jobSchema>["purpose"];
      try {
        const jobData = jobSchema.parse(job.data);
        purpose = jobData.purpose;
        const { envelope } = jobData;
        decoded = JSON.parse(keyring.decrypt(envelope.version, envelope.value));
      } catch {
        throw new UnrecoverableError("SMS job could not be decoded");
      }
      if (purpose === "password_reset") {
        const alert = passwordResetMessage.safeParse(decoded);
        if (!alert.success) throw new UnrecoverableError("SMS job could not be decoded");
        if (!sender.sendPasswordReset)
          throw new UnrecoverableError("SMS alert provider unavailable");
        await sender.sendPasswordReset(alert.data.mobile);
        return;
      }
      const parsed = messageSchema.safeParse(decoded);
      if (!parsed.success) throw new UnrecoverableError("SMS job could not be decoded");
      const message = parsed.data;
      try {
        if (!sender.available())
          throw new SmsDeliveryError(
            "PROVIDER_UNAVAILABLE",
            "NOTIFICATIONS_SMS_WORKER_PROVIDER_UNAVAILABLE",
          );
        await sender.send(message.mobile, message.code, message.challengeId);
      } catch (error) {
        const reason = classifySmsFailure(error, config.TEST_AUTH_ENABLED);
        const permanent = reason !== "DELIVERY_FAILED";
        if (permanent || job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await delivery.failed(message.challengeId, reason);
        }
        if (permanent) throw new UnrecoverableError(reason);
        throw new Error(reason);
      }
      await delivery.sent(message.challengeId);
    },
    {
      connection,
      prefix: `${redisPrefix(config)}queue`,
      concurrency: 5,
    },
  );
}
