import { expect, it, vi } from "vitest";
import type { Redis } from "ioredis";
import { createOtpStore } from "../src/modules/auth/otp.js";
import { testConfig } from "./helpers.js";

it("maps Redis send counts to the sends-left response", async () => {
  const redis = { eval: vi.fn().mockResolvedValue(["ok", 3, 300]) } as unknown as Redis;
  const result = await createOtpStore(redis, testConfig()).issue("fictional-binding", "payload");
  expect(result).toMatchObject({ expiresIn: 300, resendIn: null, sendsLeft: 0 });
});
it("maps cooldown refusal to its retry time", async () => {
  const redis = { eval: vi.fn().mockResolvedValue(["cooldown", 12]) } as unknown as Redis;
  await expect(
    createOtpStore(redis, testConfig()).issue("fictional-binding", "payload"),
  ).rejects.toMatchObject({ status: 429, code: "OTP_RESEND_COOLDOWN", retryAfter: 12 });
});
it("maps an exhausted flow to OTP_LIMIT_REACHED", async () => {
  const redis = { eval: vi.fn().mockResolvedValue(["exhausted", 0]) } as unknown as Redis;
  await expect(
    createOtpStore(redis, testConfig()).issue("fictional-binding", "payload"),
  ).rejects.toMatchObject({ status: 429, code: "OTP_LIMIT_REACHED" });
});
it.each([
  [["OTP_INVALID", 2], 422, "OTP_INVALID", 2],
  [["OTP_EXPIRED"], 422, "OTP_EXPIRED", undefined],
  [["OTP_LIMIT_REACHED"], 429, "OTP_LIMIT_REACHED", undefined],
])("maps consume result %j", async (reply, status, code, attemptsLeft) => {
  const redis = { eval: vi.fn().mockResolvedValue(reply) } as unknown as Redis;
  const error = await createOtpStore(redis, testConfig())
    .consume("id", "123456", "binding")
    .catch((e: unknown) => e);
  expect(error).toMatchObject({ status, code });
  expect((error as { extras: { attemptsLeft?: number } }).extras.attemptsLeft).toBe(attemptsLeft);
});
