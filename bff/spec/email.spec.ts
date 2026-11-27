import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Redis } from "ioredis";
import nodemailer from "nodemailer";
import { createEmailQueue, createEmailWorker } from "../src/modules/notifications/email.js";
import { smtpEmailSender } from "../src/modules/notifications/smtp-email.js";
import { fakeEmailSender } from "../src/modules/onboarding/auth.js";
import { testEmailSender } from "../src/modules/test-auth/test-auth.js";
import { createKeyring } from "../src/platform/keyring.js";
import { testConfig } from "./helpers.js";

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  close: vi.fn(),
  processor: vi.fn(),
  queueOptions: vi.fn(),
  workerOptions: vi.fn(),
}));
vi.mock("bullmq", () => ({
  Queue: class {
    constructor(name: string, options: unknown) {
      mocks.queueOptions(name, options);
    }
    add = mocks.add;
    close = mocks.close;
  },
  Worker: class {
    constructor(name: string, processor: unknown, options: unknown) {
      mocks.processor(processor);
      mocks.workerOptions(name, options);
    }
  },
}));

const email = "A@Example.test";
const code = "123456";
const challengeId = "fictional-challenge";
const mobile = "9999100001";

describe("email jobs", () => {
  const config = { ...testConfig(), DEPLOY_ENV: "test" as const };
  const keyring = createKeyring(config);
  const connection = {} as Redis;
  beforeEach(() => vi.clearAllMocks());

  it("seals the payload and delivers only fresh jobs", async () => {
    const queue = createEmailQueue(connection, config, keyring);
    await queue.send(email, code, challengeId, mobile);
    const payload = mocks.add.mock.calls[0]![1] as unknown;
    expect(payload).toEqual({
      purpose: "otp",
      envelope: { version: "1", value: expect.any(String) },
    });
    for (const value of [email, code, challengeId, mobile]) {
      expect(JSON.stringify(payload)).not.toContain(value);
    }
    expect(mocks.queueOptions).toHaveBeenCalledWith("email", {
      connection,
      prefix: "bff:test:queue",
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: true,
        removeOnFail: 50,
      },
    });
    const sender = { available: () => true, send: vi.fn().mockResolvedValue(undefined) };
    createEmailWorker(connection, config, keyring, sender);
    const processor = mocks.processor.mock.calls[0]![0] as (job: unknown) => Promise<void>;
    await processor({ data: payload, timestamp: Date.now() - config.OTP_TTL_SECONDS * 1000 });
    expect(sender.send).not.toHaveBeenCalled();
    await processor({ data: payload, timestamp: Date.now() });
    expect(sender.send).toHaveBeenCalledExactlyOnceWith(email, code, challengeId, mobile);
    expect(mocks.workerOptions).toHaveBeenCalledWith("email", {
      connection,
      concurrency: 5,
      prefix: "bff:test:queue",
    });
    await queue.close();
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("reports a generic error for delivery and invalid jobs", async () => {
    const queue = createEmailQueue(connection, config, keyring);
    await queue.send(email, code, challengeId, mobile);
    const sender = {
      available: () => true,
      send: vi.fn().mockRejectedValue(new Error(`Failed to send ${code} to ${email}`)),
    };
    createEmailWorker(connection, config, keyring, sender);
    const processor = mocks.processor.mock.calls[0]![0] as (job: unknown) => Promise<void>;
    for (const data of [mocks.add.mock.calls[0]![1], { email, code }]) {
      const delivery = processor({ data, timestamp: Date.now() });
      await expect(delivery).rejects.toThrow(/^Email delivery failed$/);
      await expect(delivery).rejects.not.toHaveProperty("cause");
    }
    expect(sender.send).toHaveBeenCalledOnce();
  });

  it("uses the test inbox for fixtures and the supplied sender for other addresses", async () => {
    const config = {
      ...testConfig(),
      NODE_ENV: "production" as const,
      DEPLOY_ENV: "test" as const,
      TEST_AUTH_ENABLED: true,
    };
    const inbox = { deliver: vi.fn(), take: vi.fn(), clear: vi.fn() };
    const fallback = { available: () => true, send: vi.fn() };
    const sender = testEmailSender(config, inbox, fallback);
    await sender.send(email, code, challengeId, mobile);
    expect(inbox.deliver).toHaveBeenCalledExactlyOnceWith(
      "email:a@example.test",
      challengeId,
      code,
    );
    expect(fallback.send).not.toHaveBeenCalled();
    const other = "applicant@example.com";
    await sender.send(other, code, challengeId, mobile);
    expect(fallback.send).toHaveBeenCalledExactlyOnceWith(other, code, challengeId, mobile);
    expect(inbox.deliver).toHaveBeenCalledOnce();

    const log = vi.fn();
    const fake = fakeEmailSender({ ...config, EMAIL_TRANSPORT: "fake" }, log);
    await testEmailSender(config, inbox, fake).send(other, code, challengeId, mobile);
    expect(log).toHaveBeenCalledExactlyOnceWith();
  });
});

describe("SMTP email sender", () => {
  const config = { ...testConfig(), EMAIL_FROM: "no-reply@example.test", OTP_TTL_SECONDS: 180 };

  it("sends plain text and HTML without console logging", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const send = vi.spyOn(transport, "sendMail");
    const logs = ["log", "info", "warn", "error", "debug"] as const;
    const spies = logs.map((level) => vi.spyOn(console, level));
    try {
      await smtpEmailSender(config, transport).send(email, code, challengeId, mobile);
      const info: { message: string } = await send.mock.results[0]!.value;
      const text = "Your verification code is 123456. It expires in 3 minutes. Do not share it.";
      expect(JSON.parse(info.message)).toMatchObject({
        from: { address: config.EMAIL_FROM },
        to: [{ address: "A@example.test" }],
        subject: "Your verification code",
        text,
        html: `<p>${text}</p>`,
      });
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  it("omits SMTP response details from delivery errors", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const response = `550 Rejected ${email}: ${code}`;
    vi.spyOn(transport, "sendMail").mockRejectedValue(
      Object.assign(new Error(response), { response }),
    );
    const delivery = smtpEmailSender(config, transport).send(email, code, challengeId, mobile);
    await expect(delivery).rejects.toThrow(/^Email delivery failed$/);
    await expect(delivery).rejects.not.toHaveProperty("cause");
    await expect(delivery).rejects.not.toHaveProperty("response");
  });
});
