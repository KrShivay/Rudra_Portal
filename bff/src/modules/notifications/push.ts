import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { z } from "zod";
import { ConfigurationError, type Config } from "../../platform/config.js";
import { redisPrefix } from "../../platform/redis.js";
import type { createPushTokenRepository } from "../agents/push-tokens.js";

import { securityEvents, type SecurityAlertChannel } from "./alerts.js";
import { fcmPushSender, PushTokenInvalidError } from "./fcm.js";

// Jobs carry agent IDs, never registration tokens or arbitrary notification text.
export const pushJobSchema = z.strictObject({
  agentId: z.uuid(),
  event: z.enum(securityEvents),
});
export type PushJob = z.infer<typeof pushJobSchema>;
export interface PushSender {
  send(token: string, event: PushJob["event"], platform?: string): Promise<void>;
}
export function fakePushSender(config: Config, log: (event: PushJob["event"]) => void): PushSender {
  return {
    async send(_token, event) {
      if (
        config.PUSH_TRANSPORT !== "fake" ||
        config.DEPLOY_ENV === "production" ||
        config.NODE_ENV === "production"
      )
        throw new Error("Push sender unavailable");
      log(event);
    },
  };
}
export function createPushSender(
  config: Config,
  log: (event: PushJob["event"]) => void,
): PushSender {
  if (config.PUSH_TRANSPORT === "fake") return fakePushSender(config, log);
  if (config.PUSH_TRANSPORT === "fcm") return fcmPushSender(config);
  throw new ConfigurationError(
    ["PUSH_TRANSPORT"],
    `Push provider adapter for "${config.PUSH_TRANSPORT}" is not implemented`,
  );
}
export function createPushQueue(connection: Redis, config: Config) {
  const queue = new Queue("push", {
    connection,
    prefix: `${redisPrefix(config)}queue`,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  });
  return {
    enqueue: (job: PushJob) => queue.add("send", pushJobSchema.parse(job)),
    close: () => queue.close(),
  };
}
export function pushAlertChannel(queue: ReturnType<typeof createPushQueue>): SecurityAlertChannel {
  return {
    async send(agentId, event) {
      await queue.enqueue({ agentId, event });
    },
  };
}
export async function sendPushJob(
  job: unknown,
  repository: {
    tokens(agentId: string): Promise<Array<{ token: string; platform?: string }>>;
    revoke?(token: string): Promise<void>;
  },
  sender: PushSender,
) {
  const input = pushJobSchema.parse(job);
  for (const { token, platform } of await repository.tokens(input.agentId)) {
    try {
      await (platform === undefined
        ? sender.send(token, input.event)
        : sender.send(token, input.event, platform));
    } catch (error) {
      if (error instanceof PushTokenInvalidError) {
        await repository.revoke?.(token);
        continue;
      }
      throw error;
    }
  }
}
export function createPushWorker(
  connection: Redis,
  config: Config,
  repository: ReturnType<typeof createPushTokenRepository>,
  sender: PushSender,
) {
  return new Worker("push", async (job) => sendPushJob(job.data, repository, sender), {
    connection,
    prefix: `${redisPrefix(config)}queue`,
    concurrency: 5,
  });
}
