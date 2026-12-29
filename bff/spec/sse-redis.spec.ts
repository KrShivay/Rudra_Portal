import { EventEmitter } from "node:events";
import type { ServerResponse } from "node:http";
import { GenericContainer, getContainerRuntimeClient } from "testcontainers";
import { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { createSseHub, createTransactionEvents } from "../src/modules/transactions/events.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
}
describe.skipIf(!available)("SSE Redis delivery", () => {
  it("publishes a transaction through the shared subscriber", async () => {
    const container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      REDIS_URL: `redis://${container.getHost()}:${container.getMappedPort(6379)}`,
    };
    const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
    const redis = new Redis(config.REDIS_URL);
    const events = createTransactionEvents(connection, redis, config);
    const hub = createSseHub(config);
    const emitter = new EventEmitter();
    const stream = Object.assign(emitter, {
      headersSent: true,
      destroyed: false,
      write: vi.fn(),
      end() {
        emitter.emit("close");
      },
    });
    try {
      await hub.open("agent", "session", stream as unknown as ServerResponse, async () => null);
      const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      await events.changed("agent", {
        id,
        service: "recharge",
        amount: 1,
        state: "pending",
        reason: null,
        partnerRef: null,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        completedAt: null,
        reversedAt: null,
      });
      await vi.waitFor(() =>
        expect(stream.write).toHaveBeenCalledWith(
          expect.stringContaining(`id: ${id}:2026-01-01T00:00:00Z`),
        ),
      );
    } finally {
      await hub.close();
      await events.close();
      redis.disconnect();
      connection.disconnect();
      await container.stop();
    }
  }, 30000);

  it("opens every stream that arrives while the subscriber is still connecting", async () => {
    const container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      REDIS_URL: `redis://${container.getHost()}:${container.getMappedPort(6379)}`,
    };
    const opened: Promise<string>[] = [];
    try {
      for (let hubIndex = 0; hubIndex < 10; hubIndex += 1) {
        const hub = createSseHub(config);
        for (let agent = 0; agent < 50; agent += 1) {
          const stream = Object.assign(new EventEmitter(), {
            headersSent: true,
            destroyed: false,
            write: vi.fn(),
            end: vi.fn(),
          });
          opened.push(
            hub
              .open(
                `agent-${agent}`,
                "session",
                stream as unknown as ServerResponse,
                async () => null,
              )
              .then(
                () => "open",
                (error: Error) => error.message,
              ),
          );
          await new Promise((done) => setTimeout(done, 0.2));
        }
        await Promise.all(opened);
        await hub.close();
      }
      expect([...new Set(await Promise.all(opened))]).toEqual(["open"]);
    } finally {
      await container.stop();
    }
  }, 60000);
});
