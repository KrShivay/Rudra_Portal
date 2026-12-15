import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { Redis } from "ioredis";
import { createSmsQueue, createSmsWorker } from "../src/modules/notifications/sms.js";
import { createSmsDeliveryStore } from "../src/modules/notifications/sms-delivery.js";
import { createKeyring } from "../src/platform/keyring.js";
import { testConfig } from "./helpers.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP SMS integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("SMS Redis integration", () => {
  let container: StartedTestContainer | undefined;
  let connection: Redis;
  beforeAll(async () => {
    container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    connection = new Redis(`redis://${container.getHost()}:${container.getMappedPort(6379)}`, {
      maxRetriesPerRequest: null,
    });
  });
  afterAll(async () => {
    connection?.disconnect();
    await container?.stop();
  });
  it("delivers encrypted jobs on the deployment environment queue", async () => {
    const config = {
      ...testConfig(),
      NODE_ENV: "production" as const,
      DEPLOY_ENV: "test" as const,
      TEST_AUTH_ENABLED: true,
    };
    const keyring = createKeyring(config);
    let delivered!: (value: string[]) => void;
    const received = new Promise<string[]>((resolve) => {
      delivered = resolve;
    });
    const delivery = createSmsDeliveryStore(connection, config.OTP_TTL_SECONDS);
    const queue = createSmsQueue(connection, config, keyring, delivery);
    const worker = createSmsWorker(
      connection,
      config,
      keyring,
      {
        available: () => true,
        async send(...args) {
          delivered(args);
        },
      },
      delivery,
    );
    try {
      await worker.waitUntilReady();
      await queue.send("9999000002", "123456", "fictional-challenge");
      expect(
        await Promise.race([
          received,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("SMS delivery timed out")), 10_000),
          ),
        ]),
      ).toEqual(["9999000002", "123456", "fictional-challenge"]);
      await expect.poll(() => delivery.get("fictional-challenge")).toEqual({ status: "sent" });
      expect(await connection.exists("bff:test:queue:sms:meta")).toBe(1);
      expect(await connection.exists("bff:production:queue:sms:meta")).toBe(0);
    } finally {
      await worker.close();
      await queue.close();
    }
  }, 20_000);
});
