import { Queue } from "bullmq";
import { Redis } from "ioredis";
import type { ServerResponse } from "node:http";
import type { Gauge } from "prom-client";
import { ZodError } from "zod";
import { creditEventSchema } from "../credit/types.js";
import type { Config } from "../../platform/config.js";
import { redisPrefix } from "../../platform/redis.js";
import type { Session } from "../../platform/session.js";
import {
  transactionChannel,
  transactionViewSchema,
  txnStatusQueue,
  type TransactionEvents,
} from "./types.js";

export function createTransactionEvents(connection: Redis, redis: Redis, config: Config) {
  const queue = new Queue(txnStatusQueue, {
    connection,
    prefix: `${redisPrefix(config)}queue`,
    defaultJobOptions: { attempts: 3, removeOnComplete: 100, removeOnFail: 100 },
  });
  // Request-side failures are reported by the transaction service without Redis error details.
  queue.on("error", () => {});
  async function schedule(
    id: string,
    attempt: number,
    sweep = false,
    kind: "transaction" | "standalone" = "transaction",
  ) {
    await queue.add("check", kind === "standalone" ? { id, kind } : { id }, {
      jobId: `${kind === "standalone" ? "standalone-" : ""}${id}-${attempt}${sweep ? `-sweep-${Math.floor(Date.now() / 30_000)}` : ""}`,
      delay: sweep
        ? 0
        : config.TXN_STATUS_DELAYS_MS[Math.min(attempt, config.TXN_STATUS_DELAYS_MS.length - 1)]!,
    });
  }
  async function enqueueCheck(id: string, attempt: number, kind: "transaction" | "standalone") {
    if (["close", "reconnecting", "end"].includes(connection.status))
      throw new Error("Transaction queue unavailable");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        schedule(id, attempt, false, kind),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Transaction queue timed out")),
            config.REDIS_COMMAND_TIMEOUT_MS,
          );
          timer.unref();
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async changed(agentId, view) {
      await redis.publish(transactionChannel(redisPrefix(config), agentId), JSON.stringify(view));
    },
    scheduleCheck: (id, attempt) => enqueueCheck(id, attempt, "transaction"),
    scheduleSweep: (id: string) => schedule(id, 0, true, "transaction"),
    scheduleStandaloneCheck: (id: string, attempt: number) =>
      enqueueCheck(id, attempt, "standalone"),
    scheduleStandaloneSweep: (id: string) => schedule(id, 0, true, "standalone"),
    close: () => queue.close(),
  } satisfies TransactionEvents & {
    scheduleSweep(id: string): Promise<void>;
    scheduleStandaloneCheck(id: string, attempt: number): Promise<void>;
    scheduleStandaloneSweep(id: string): Promise<void>;
    close(): Promise<void>;
  };
}

export interface SseSubscriber {
  subscribe(channel: string): Promise<unknown>;
  unsubscribe(channel: string): Promise<unknown>;
  on(event: "message", listener: (channel: string, message: string) => void): unknown;
  on(event: "error", listener: () => void): unknown;
  quit(): Promise<unknown>;
}

// The ready check sends INFO, which fails once a first subscription has gone through and then
// drops the others that were waiting for the connection.
export const createSseSubscriber = (config: Config) =>
  new Redis(config.REDIS_URL, {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
    enableReadyCheck: false,
  });

export function createSseHub(
  config: Config,
  factory: () => SseSubscriber = () => createSseSubscriber(config),
  connections?: Pick<Gauge, "inc" | "dec">,
) {
  const subscriber = factory();
  const channels = new Map<string, Set<ServerResponse>>();
  const locks = new Map<string, Promise<void>>();
  let closing = false;
  subscriber.on("error", () => {});
  subscriber.on("message", (channel, message) => {
    let view;
    let event: "transaction" | "credit";
    try {
      const data: unknown = JSON.parse(message);
      const credit = creditEventSchema.safeParse(data);
      event = credit.success ? "credit" : "transaction";
      view = credit.success ? credit.data.view : transactionViewSchema.parse(data);
    } catch {
      return;
    }
    const frame = `id: ${view.id}:${view.updatedAt}\nevent: ${event}\ndata: ${JSON.stringify(view)}\n\n`;
    for (const stream of channels.get(channel) ?? [])
      if (stream.headersSent && !stream.destroyed) stream.write(frame);
  });
  function serialized(channel: string, action: () => Promise<void>) {
    const prior = locks.get(channel) ?? Promise.resolve();
    const next = prior.catch(() => {}).then(action);
    locks.set(channel, next);
    void next
      .finally(() => {
        if (locks.get(channel) === next) locks.delete(channel);
      })
      .catch(() => {});
    return next;
  }
  async function open(
    agentId: string,
    sessionId: string,
    stream: ServerResponse,
    peek: (id: string) => Promise<Session | null>,
  ) {
    const channel = transactionChannel(redisPrefix(config), agentId);
    await serialized(channel, async () => {
      if (closing) throw new Error("SSE hub closed");
      let streams = channels.get(channel);
      if ((streams?.size ?? 0) >= config.SSE_MAX_PER_AGENT) {
        const { ApplicationError } = await import("../../platform/errors.js");
        throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
          reason: "TRANSACTIONS_SSE_STREAM_LIMIT_REACHED",
        });
      }
      if (!streams) {
        await subscriber.subscribe(channel);
        streams = new Set();
        channels.set(channel, streams);
      }
      streams.add(stream);
      connections?.inc();
    });
    let ended = false;
    const cleanup = () => {
      if (ended) return;
      ended = true;
      connections?.dec();
      clearInterval(timer);
      void serialized(channel, async () => {
        const streams = channels.get(channel);
        streams?.delete(stream);
        if (streams?.size === 0) {
          channels.delete(channel);
          await subscriber.unsubscribe(channel);
        }
      }).catch(() => {});
    };
    let checking = false;
    let failedChecks = 0;
    const timer = setInterval(async () => {
      if (ended || stream.writableEnded || checking) return;
      checking = true;
      let session: Session | null;
      try {
        session = await peek(sessionId);
      } catch (error) {
        if (ended || stream.writableEnded) return;
        // A malformed record is invalid. Allow one missed check for Redis failures.
        if (error instanceof SyntaxError || error instanceof ZodError || ++failedChecks === 2)
          stream.end();
        return;
      } finally {
        checking = false;
      }
      if (ended || stream.writableEnded) return;
      if (!session || session.agentId !== agentId || session.state !== "active") {
        stream.end();
        return;
      }
      failedChecks = 0;
      stream.write(": heartbeat\n\n");
    }, config.SSE_HEARTBEAT_SECONDS * 1000);
    timer.unref();
    stream.once("close", cleanup);
    if (stream.destroyed) cleanup();
  }
  return {
    open,
    async close() {
      closing = true;
      await Promise.allSettled([...locks.values()]);
      for (const streams of channels.values()) for (const stream of streams) stream.end();
      await Promise.allSettled([...locks.values()]);
      await subscriber.quit();
    },
  };
}
