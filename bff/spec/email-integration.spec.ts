import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { Redis } from "ioredis";
import nodemailer from "nodemailer";
import { createEmailQueue, createEmailWorker } from "../src/modules/notifications/email.js";
import { smtpEmailSender } from "../src/modules/notifications/smtp-email.js";
import { createTestInbox, testEmailSender } from "../src/modules/test-auth/test-auth.js";
import { createKeyring } from "../src/platform/keyring.js";
import { testConfig } from "./helpers.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP email integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("Email Redis integration", () => {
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

  it("delivers queued fixture OTPs to the inbox and other OTPs through the email transport", async () => {
    const config = {
      ...testConfig(),
      NODE_ENV: "production" as const,
      DEPLOY_ENV: "test" as const,
      TEST_AUTH_ENABLED: true,
    };
    const keyring = createKeyring(config);
    const inbox = createTestInbox(connection, config.OTP_TTL_SECONDS);
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const sendMail = vi.spyOn(transport, "sendMail");
    const queue = createEmailQueue(connection, config, keyring);
    const worker = createEmailWorker(
      connection,
      config,
      keyring,
      testEmailSender(config, inbox, smtpEmailSender(config, transport)),
    );
    try {
      await worker.waitUntilReady();
      const fixtureId = randomUUID();
      const otherId = randomUUID();
      await queue.send("A@Example.test", "123456", fixtureId, "9999100001");
      await queue.send("a@example.com", "348192", otherId, "9999100001");
      await vi.waitFor(async () => expect(await inbox.take(fixtureId)).toBe("123456"), {
        timeout: 10_000,
      });
      await vi.waitFor(() => expect(sendMail).toHaveBeenCalledOnce(), { timeout: 10_000 });
      await sendMail.mock.results[0]!.value;
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ to: "a@example.com", text: expect.stringContaining("348192") }),
      );
      expect(await inbox.take(otherId)).toBeNull();
      expect(await connection.exists("bff:test:queue:email:meta")).toBe(1);
      expect(await connection.exists("bff:production:queue:email:meta")).toBe(0);
    } finally {
      await worker.close();
      await queue.close();
    }
  });
});
