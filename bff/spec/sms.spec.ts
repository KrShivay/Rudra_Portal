import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Redis } from "ioredis";
import { createKeyring } from "../src/platform/keyring.js";
import { fakeSmsSender } from "../src/modules/auth/otp.js";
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
import { createSmsQueue, createSmsWorker } from "../src/modules/notifications/sms.js";

describe("SMS jobs", () => {
  const config = { ...testConfig(), NODE_ENV: "test" as const, DEPLOY_ENV: "test" as const };
  const keyring = createKeyring(config);
  const connection = {} as Redis;
  const mobile = "9999000002",
    code = "123456",
    challengeId = "fictional-challenge";
  beforeEach(() => vi.clearAllMocks());

  it("encrypts the job and decrypts it in the worker", async () => {
    const queue = createSmsQueue(connection, config, keyring);
    await queue.send(mobile, code, challengeId);
    const payload = mocks.add.mock.calls[0]![1] as unknown;
    expect(JSON.stringify(payload)).not.toContain(mobile);
    expect(JSON.stringify(payload)).not.toContain(code);
    expect(JSON.stringify(payload)).not.toContain(challengeId);
    expect(mocks.queueOptions).toHaveBeenCalledWith(
      "sms",
      expect.objectContaining({
        prefix: "bff:test:queue",
        defaultJobOptions: expect.objectContaining({
          attempts: 3,
          removeOnComplete: true,
          removeOnFail: 50,
        }),
      }),
    );
    const sender = { available: () => true, send: vi.fn().mockResolvedValue(undefined) };
    createSmsWorker(connection, config, keyring, sender);
    const processor = mocks.processor.mock.calls[0]![0] as (job: unknown) => Promise<void>;
    await processor({ data: payload, timestamp: Date.now() });
    expect(sender.send).toHaveBeenCalledWith(mobile, code, challengeId);
    await processor({ data: payload, timestamp: Date.now() - config.OTP_TTL_SECONDS * 1000 });
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(mocks.workerOptions).toHaveBeenCalledWith(
      "sms",
      expect.objectContaining({ concurrency: 5, prefix: "bff:test:queue" }),
    );
    await queue.close();
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("matches the configured fake and test inbox sender availability", () => {
    for (const NODE_ENV of ["test", "development", "production"] as const) {
      for (const TEST_AUTH_ENABLED of [false, true]) {
        const current = { ...config, NODE_ENV, TEST_AUTH_ENABLED };
        const expected = TEST_AUTH_ENABLED || fakeSmsSender(current, () => {}).available();
        expect(createSmsQueue(connection, current, keyring).available()).toBe(expected);
      }
    }
  });
});
