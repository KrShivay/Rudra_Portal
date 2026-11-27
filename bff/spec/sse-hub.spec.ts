import { EventEmitter } from "node:events";
import type { ServerResponse } from "node:http";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSseHub, type SseSubscriber } from "../src/modules/transactions/events.js";
import { registerTransactionRoutes } from "../src/modules/transactions/routes.js";
import { mapError } from "../src/platform/errors.js";
import { testConfig } from "./helpers.js";

class Subscriber extends EventEmitter {
  subscribe = vi.fn<(channel: string) => Promise<void>>(async () => {});
  unsubscribe = vi.fn(async () => {});
  quit = vi.fn(async () => {});
}
class Stream extends EventEmitter {
  headersSent = true;
  destroyed = false;
  write = vi.fn();
  end = vi.fn(() => {
    this.destroyed = true;
    this.emit("close");
  });
}
const activeSession = {
  agentId: "agent",
  state: "active",
  generation: 0,
  createdAt: 0,
  lastSeen: 0,
  expiresAt: 10000,
} as const;

afterEach(() => vi.useRealTimers());
describe("SSE hub", () => {
  it("keeps the transaction event frame byte-identical", async () => {
    const subscriber = new Subscriber();
    const hub = createSseHub(testConfig(), () => subscriber as SseSubscriber);
    const stream = new Stream();
    await hub.open("agent", "session", stream as unknown as ServerResponse, vi.fn());
    const at = "2026-11-18T00:00:00.000Z";
    const view = {
      id: "d087aa09-0bcb-4fca-914f-83a311ba9692",
      service: "recharge",
      amount: 100,
      state: "pending",
      reason: null,
      partnerRef: null,
      createdAt: at,
      updatedAt: at,
      completedAt: null,
      reversedAt: null,
    };
    const channel = subscriber.subscribe.mock.calls[0]![0];
    subscriber.emit("message", channel, JSON.stringify(view));
    expect(stream.write.mock.calls).toEqual([
      [`id: ${view.id}:${at}\nevent: transaction\ndata: ${JSON.stringify(view)}\n\n`],
    ]);
    await hub.close();
  });
  it("shares subscriptions and closes on an expired session", async () => {
    vi.useFakeTimers();
    const subscriber = new Subscriber();
    const config = { ...testConfig(), SSE_HEARTBEAT_SECONDS: 1 };
    const hub = createSseHub(config, () => subscriber as SseSubscriber);
    const first = new Stream(),
      second = new Stream();
    const peek = vi.fn().mockResolvedValue(activeSession);
    await hub.open("agent", "session", first as unknown as ServerResponse, peek);
    await hub.open("agent", "session", second as unknown as ServerResponse, peek);
    expect(subscriber.subscribe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(first.write).toHaveBeenCalledWith(": heartbeat\n\n");
    first.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(subscriber.unsubscribe).not.toHaveBeenCalled();
    peek.mockResolvedValue(null);
    await vi.advanceTimersByTimeAsync(1000);
    expect(second.end).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(subscriber.unsubscribe).toHaveBeenCalledTimes(1);
    await hub.close();
  });

  it("returns 429 when the SSE reconnect route reaches the per-agent cap", async () => {
    const config = { ...testConfig(), SSE_MAX_PER_AGENT: 1 };
    const hub = createSseHub(config, () => new Subscriber());
    const peek = vi.fn().mockResolvedValue(activeSession);
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      void reply.code(problem.status).send(problem);
    });
    await app.register(cookie);
    const deps = {
      config,
      hub,
      factors: { current: async () => ({ session: activeSession }) },
      sessions: { peek },
    };
    await app.register(
      async (api) =>
        registerTransactionRoutes(
          api,
          deps as unknown as Parameters<typeof registerTransactionRoutes>[1],
        ),
      { prefix: "/v1" },
    );
    try {
      await hub.open("agent", "session", new Stream() as unknown as ServerResponse, peek);
      const response = await app.inject("/v1/transactions/events");
      expect(response.statusCode).toBe(429);
      expect(response.json()).toMatchObject({ code: "RATE_LIMITED" });
    } finally {
      await app.close();
    }
  });

  it("recovers after one failed check and closes after two consecutive failures", async () => {
    vi.useFakeTimers();
    const subscriber = new Subscriber();
    const config = { ...testConfig(), SSE_HEARTBEAT_SECONDS: 1 };
    const hub = createSseHub(config, () => subscriber as SseSubscriber);
    const stream = new Stream();
    const timeout = new Error("Command timed out");
    const peek = vi.fn().mockRejectedValue(timeout);
    peek.mockRejectedValueOnce(timeout).mockResolvedValueOnce(activeSession);

    await hub.open("agent", "session", stream as unknown as ServerResponse, peek);
    await vi.advanceTimersByTimeAsync(1000);
    expect(stream.end).not.toHaveBeenCalled();
    expect(stream.write).not.toHaveBeenCalled();
    expect(subscriber.unsubscribe).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(stream.end).not.toHaveBeenCalled();
    expect(stream.write).toHaveBeenCalledWith(": heartbeat\n\n");

    await vi.advanceTimersByTimeAsync(1000);
    expect(stream.end).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(stream.end).toHaveBeenCalledTimes(1);
    expect(stream.write).toHaveBeenCalledTimes(1);
    expect(subscriber.unsubscribe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(peek).toHaveBeenCalledTimes(4);
    await hub.close();
  });

  it.each([
    ["another agent's", { ...activeSession, agentId: "other" }],
    ["a pending", { ...activeSession, state: "pending_2fa" }],
  ])("immediately closes a stream with %s session", async (_label, session) => {
    vi.useFakeTimers();
    const subscriber = new Subscriber();
    const hub = createSseHub({ ...testConfig(), SSE_HEARTBEAT_SECONDS: 1 }, () => subscriber);
    const stream = new Stream();
    const peek = vi.fn().mockResolvedValue(session);
    await hub.open("agent", "session", stream as unknown as ServerResponse, peek);
    await vi.advanceTimersByTimeAsync(1000);
    expect(stream.end).toHaveBeenCalledTimes(1);
    expect(stream.write).not.toHaveBeenCalled();
    await hub.close();
  });
});
