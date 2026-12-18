import type { Redis } from "ioredis";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import { userMessage } from "../../platform/messages/index.js";

const reasonSchema = z.enum(["TEST_MODE_NUMBER", "PROVIDER_UNAVAILABLE", "DELIVERY_FAILED"]);
type SmsDeliveryReason = z.infer<typeof reasonSchema>;

export const smsDeliverySchema = z.object({
  status: z.enum(["queued", "sent", "failed"]),
  reason: reasonSchema.optional(),
  message: z.string().optional(),
});

export class SmsDeliveryError extends ApplicationError {
  constructor(
    readonly deliveryReason: SmsDeliveryReason,
    reason: string,
  ) {
    super(503, deliveryReason, userMessage(deliveryReason, "en"), { reason });
  }
}

export function classifySmsFailure(error: unknown, testAuthEnabled: boolean): SmsDeliveryReason {
  if (error instanceof SmsDeliveryError) {
    if (error.deliveryReason !== "TEST_MODE_NUMBER" || testAuthEnabled) return error.deliveryReason;
  }
  return "DELIVERY_FAILED";
}

export function createSmsDeliveryStore(redis: Pick<Redis, "get" | "set">, ttlSeconds: number) {
  const key = (challengeId: string) => `sms:delivery:${challengeId}`;
  return {
    async get(
      challengeId: string,
      language: MessageLanguage = "en",
    ): Promise<z.infer<typeof smsDeliverySchema> | null> {
      const raw = await redis.get(key(challengeId));
      if (!raw) return null;
      const state = smsDeliverySchema.parse(JSON.parse(raw));
      return state.reason ? { ...state, message: userMessage(state.reason, language) } : state;
    },
    async queued(challengeId: string) {
      await redis.set(key(challengeId), JSON.stringify({ status: "queued" }), "EX", ttlSeconds);
    },
    async sent(challengeId: string) {
      await redis.set(key(challengeId), JSON.stringify({ status: "sent" }), "KEEPTTL", "XX");
    },
    async failed(challengeId: string, reason: SmsDeliveryReason) {
      await redis.set(
        key(challengeId),
        JSON.stringify({ status: "failed", reason }),
        "KEEPTTL",
        "XX",
      );
    },
  };
}
