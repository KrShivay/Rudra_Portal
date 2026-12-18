import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Redis } from "ioredis";
import { createKeyring } from "../src/platform/keyring.js";
import { fakeSmsSender } from "../src/modules/auth/otp.js";
import {
  createSmsDeliveryStore,
  SmsDeliveryError,
} from "../src/modules/notifications/sms-delivery.js";
import { mapError } from "../src/platform/errors.js";
import { userMessage } from "../src/platform/messages/index.js";
import { testConfig } from "./helpers.js";

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  close: vi.fn(),
  processor: vi.fn(),
  queueOptions: vi.fn(),
  workerOptions: vi.fn(),
}));
vi.mock("bullmq", () => ({
  UnrecoverableError: class UnrecoverableError extends Error {},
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
import {
  createSmsQueue,
  createSmsSender,
  createSmsWorker,
  trackInProcessSms,
} from "../src/modules/notifications/sms.js";
import { createPushSender } from "../src/modules/notifications/push.js";
import { UnrecoverableError } from "bullmq";

describe("SMS jobs", () => {
  const config = { ...testConfig(), NODE_ENV: "test" as const, DEPLOY_ENV: "test" as const };
  const keyring = createKeyring(config);
  const connection = {} as Redis;
  const set = vi.fn().mockResolvedValue("OK");
  const get = vi.fn();
  const delivery = createSmsDeliveryStore(
    { get, set } as Pick<Redis, "get" | "set">,
    config.OTP_TTL_SECONDS,
  );
  const mobile = "9999000002",
    code = "123456",
    challengeId = "fictional-challenge";
  beforeEach(() => vi.clearAllMocks());

  it("records queued before the worker can run, then records sent without extending the TTL", async () => {
    const queue = createSmsQueue(connection, config, keyring, delivery);
    await queue.send(mobile, code, challengeId);
    expect(set).toHaveBeenCalledWith(
      "sms:delivery:fictional-challenge",
      '{"status":"queued"}',
      "EX",
      config.OTP_TTL_SECONDS,
    );
    expect(set.mock.invocationCallOrder[0]).toBeLessThan(mocks.add.mock.invocationCallOrder[0]!);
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
    createSmsWorker(connection, config, keyring, sender, delivery);
    const processor = mocks.processor.mock.calls[0]![0] as (job: unknown) => Promise<void>;
    await processor({ data: payload, timestamp: Date.now() });
    expect(sender.send).toHaveBeenCalledWith(mobile, code, challengeId);
    expect(set).toHaveBeenLastCalledWith(
      "sms:delivery:fictional-challenge",
      '{"status":"sent"}',
      "KEEPTTL",
      "XX",
    );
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
    for (const DEPLOY_ENV of ["local", "test", "production"] as const) {
      for (const SMS_TRANSPORT of ["fake", "gateway"] as const) {
        for (const TEST_AUTH_ENABLED of [false, true]) {
          const current = { ...config, DEPLOY_ENV, SMS_TRANSPORT, TEST_AUTH_ENABLED };
          const expected = TEST_AUTH_ENABLED || fakeSmsSender(current, () => {}).available();
          expect(createSmsQueue(connection, current, keyring, delivery).available()).toBe(expected);
        }
      }
    }
  });

  it("rejects unimplemented production SMS transport and incomplete FCM config with clear startup errors", () => {
    expect(() =>
      createSmsSender({ ...config, SMS_TRANSPORT: "gateway" }, { log: () => {} }),
    ).toThrow(/SMS_TRANSPORT.*not implemented/i);
    expect(() => createPushSender({ ...config, PUSH_TRANSPORT: "fcm" }, () => {})).toThrow(
      /FCM_PROJECT_ID/i,
    );
  });

  it("reads missing status and returns localized catalogue messages only for failed status", async () => {
    get.mockResolvedValueOnce(null);
    await expect(delivery.get(challengeId)).resolves.toBeNull();
    for (const reason of ["TEST_MODE_NUMBER", "PROVIDER_UNAVAILABLE", "DELIVERY_FAILED"] as const) {
      await delivery.failed(challengeId, reason);
      const stored = set.mock.calls.at(-1)![1] as string;
      expect(stored).toBe(JSON.stringify({ status: "failed", reason }));
      get.mockResolvedValueOnce(stored);
      await expect(delivery.get(challengeId)).resolves.toEqual({
        status: "failed",
        reason,
        message: userMessage(reason, "en"),
      });
      get.mockResolvedValueOnce(stored);
      await expect(delivery.get(challengeId, "hi")).resolves.toEqual({
        status: "failed",
        reason,
        message: userMessage(reason, "hi"),
      });
    }
  });

  it("maps SmsDeliveryError to EN and HI catalogue messages", () => {
    for (const reason of ["TEST_MODE_NUMBER", "PROVIDER_UNAVAILABLE", "DELIVERY_FAILED"] as const) {
      const error = new SmsDeliveryError(reason, "TEST_ERROR");
      expect(mapError(error, "req-1", "en")).toMatchObject({
        status: 503,
        code: reason,
        detail: userMessage(reason, "en"),
      });
      expect(mapError(error, "req-1", "hi")).toMatchObject({
        status: 503,
        code: reason,
        detail: userMessage(reason, "hi"),
      });
    }
  });

  it.each(["TEST_MODE_NUMBER", "PROVIDER_UNAVAILABLE"] as const)(
    "marks %s failed on the first worker attempt",
    async (reason) => {
      const error = new SmsDeliveryError(reason, "TEST_ERROR");
      const sender = { available: () => true, send: vi.fn().mockRejectedValue(error) };
      createSmsWorker(
        connection,
        { ...config, TEST_AUTH_ENABLED: true },
        keyring,
        sender,
        delivery,
      );
      const processor = mocks.processor.mock.calls[0]![0] as (job: unknown) => Promise<void>;
      const envelope = keyring.encrypt(JSON.stringify({ mobile, code, challengeId }));
      await expect(
        processor({
          data: { purpose: "otp", envelope },
          timestamp: Date.now(),
          attemptsMade: 0,
          opts: { attempts: 3 },
        }),
      ).rejects.toBeInstanceOf(UnrecoverableError);
      expect(set).toHaveBeenCalledExactlyOnceWith(
        "sms:delivery:fictional-challenge",
        JSON.stringify({ status: "failed", reason }),
        "KEEPTTL",
        "XX",
      );
    },
  );

  it("records a transient failure only once the job is out of retries", async () => {
    const sender = { available: () => true, send: vi.fn().mockRejectedValue(new Error(mobile)) };
    createSmsWorker(connection, config, keyring, sender, delivery);
    const processor = mocks.processor.mock.calls[0]![0] as (job: unknown) => Promise<void>;
    const envelope = keyring.encrypt(JSON.stringify({ mobile, code, challengeId }));
    const run = (attemptsMade: number) =>
      processor({
        data: { purpose: "otp", envelope },
        timestamp: Date.now(),
        attemptsMade,
        opts: { attempts: 3 },
      });
    for (const attempt of [0, 1]) {
      const error: unknown = await run(attempt).catch((cause: unknown) => cause);
      expect(error).toMatchObject({ message: "DELIVERY_FAILED" });
      expect(error).not.toBeInstanceOf(UnrecoverableError);
      expect(set).not.toHaveBeenCalled();
    }
    await expect(run(2)).rejects.toThrow("DELIVERY_FAILED");
    expect(set).toHaveBeenCalledExactlyOnceWith(
      "sms:delivery:fictional-challenge",
      '{"status":"failed","reason":"DELIVERY_FAILED"}',
      "KEEPTTL",
      "XX",
    );
  });

  it("records and exposes the same synchronous failure code for an in-process send", async () => {
    const sender = trackInProcessSms(
      {
        available: () => true,
        send: vi.fn().mockRejectedValue(new SmsDeliveryError("TEST_MODE_NUMBER", "TEST_ERROR")),
      },
      delivery,
      true,
    );
    await expect(sender.send(mobile, code, challengeId)).rejects.toMatchObject({
      status: 503,
      code: "TEST_MODE_NUMBER",
    });
    expect(set).toHaveBeenLastCalledWith(
      "sms:delivery:fictional-challenge",
      '{"status":"failed","reason":"TEST_MODE_NUMBER"}',
      "KEEPTTL",
      "XX",
    );
  });
});
