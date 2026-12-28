import { afterEach, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { createFactorService } from "../src/modules/auth/factors.js";
import * as otpModule from "../src/modules/auth/otp.js";
import { createSessionStore } from "../src/platform/session.js";
import { memoryRedis } from "./auth-fixture.js";
import { fakeSmsSender } from "../src/modules/auth/otp.js";
import { fakePushSender, sendPushJob, pushJobSchema } from "../src/modules/notifications/push.js";
import { createSecurityAlerts } from "../src/modules/notifications/alerts.js";
import { SmsDeliveryError } from "../src/modules/notifications/sms-delivery.js";
import { testConfig } from "./helpers.js";

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  vi.restoreAllMocks();
});
async function serviceFixture(
  state: "active" | "pending_2fa" = "pending_2fa",
  alerts?: ReturnType<typeof createSecurityAlerts>,
) {
  const config = testConfig(),
    { redis, rows } = memoryRedis(config),
    id = randomUUID();
  cleanup.push(() => redis.disconnect());
  const sessions = createSessionStore(redis, config),
    session = await sessions.create(id, state);
  const repository = {
    identity: vi
      .fn()
      .mockResolvedValue({ mobile: "9000000001", generation: 0, hasPin: true, pinLocked: false }),
    findMobile: vi.fn().mockResolvedValue({ id, generation: 0, hasPin: true }),
    verifyFactor: vi.fn().mockResolvedValue({ status: "ok" }),
    recordLoginDevice: vi.fn().mockResolvedValue(false),
    pinMatchesTpin: vi.fn().mockResolvedValue(false),
    changePassword: vi.fn(),
    changeFactor: vi.fn(),
    checkFactor: vi.fn().mockResolvedValue({ valid: true, wrong: false }),
    setFactor: vi.fn().mockResolvedValue({ status: "ok", generation: 1 }),
    reset: vi.fn().mockResolvedValue({ status: "ok", destinations: [] }),
    hasTermsOrExistingIdempotency: vi.fn().mockResolvedValue(true),
  };
  const auth = {
    completeLogin: vi.fn().mockResolvedValue(true),
    authenticate: vi.fn().mockResolvedValue({ agentId: id, generation: 0 }),
    profile: vi.fn().mockResolvedValue({
      id,
      agentCode: "10000001",
      mobile: "9000000001",
      name: "Fictional",
      role: "agent",
      entitlements: [],
      required: [],
      moneyBlockedUntil: null,
      generation: 0,
    }),
  };
  const sms = { available: () => true, send: vi.fn().mockResolvedValue(undefined) },
    audit = vi.fn().mockResolvedValue(undefined);
  const service = createFactorService(
    config,
    redis,
    repository,
    auth,
    { issue: vi.fn(), consume: vi.fn().mockResolvedValue(true) },
    sessions,
    sms,
    audit,
    Date.now,
    { checkProof: vi.fn().mockResolvedValue(true) },
    alerts,
  );
  return { service, repository, auth, sms, audit, sessions, session, id, rows, config };
}
const context = { requestId: "fictional-request", ip: "127.0.0.1" };

it("PIN service activates only after verification and rotates", async () => {
  const f = await serviceFixture();
  const result = await f.service.verify(f.session.id, "pin", "246810", undefined, context);
  expect(f.repository.verifyFactor).toHaveBeenCalledWith("pin", f.id, "246810", 0);
  expect(result.id).not.toBe(f.session.id);
  expect(result.session.mfaAt).toBeTypeOf("number");
  expect(await f.sessions.read(f.session.id)).toBeNull();
  expect(f.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "auth.factor.accepted" }));
});
it.each([
  [{ status: "invalid", attemptsLeft: 2 }, 422, "PIN_INVALID", 2],
  [{ status: "locked" }, 403, "PIN_LOCKED", undefined],
] as const)("PIN service maps %j", async (result, status, code, attemptsLeft) => {
  const f = await serviceFixture();
  f.repository.verifyFactor.mockResolvedValueOnce(result);
  const error = await f.service
    .verify(f.session.id, "pin", "246810", undefined, context)
    .catch((e: unknown) => e);
  expect(error).toMatchObject({ status, code });
  expect((error as { extras: { attemptsLeft?: number } }).extras.attemptsLeft).toBe(attemptsLeft);
  expect(await f.sessions.read(f.session.id)).not.toBeNull();
});
it("factor service fails closed on generation changes and unavailable profiles", async () => {
  const f = await serviceFixture("active");
  f.auth.profile.mockResolvedValueOnce(null);
  await expect(f.service.current(f.session.id, true)).rejects.toMatchObject({
    code: "SESSION_EXPIRED",
  });
  f.repository.identity.mockResolvedValueOnce({
    mobile: "9000000001",
    generation: 1,
    hasPin: true,
    pinLocked: false,
  });
  await expect(f.service.current(f.session.id)).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
  expect(await f.sessions.read(f.session.id)).toBeNull();
});
it("the active guard demands setup unless the caller opts in", async () => {
  const f = await serviceFixture("active");
  f.auth.profile.mockResolvedValue({
    ...(await f.auth.profile()),
    required: ["pin_setup", "tpin_setup"],
  });
  await expect(f.service.current(f.session.id, true)).rejects.toMatchObject({
    status: 403,
    code: "SETUP_REQUIRED",
    extras: { required: ["pin_setup", "tpin_setup"] },
  });
  await expect(f.service.current(f.session.id, true, true)).resolves.toMatchObject({
    profile: { required: ["pin_setup", "tpin_setup"] },
  });
  expect(f.auth.profile).toHaveBeenCalledTimes(3);
});
it("pending sessions fail the active guard before setup is considered", async () => {
  const f = await serviceFixture();
  await expect(f.service.current(f.session.id, true, true)).rejects.toMatchObject({
    code: "TWO_FACTOR_REQUIRED",
  });
});
it.each(["pin", "tpin"] as const)(
  "%s setup rejects weak values before touching storage",
  async (kind) => {
    const f = await serviceFixture("active");
    for (const weak of ["111111", "123456", "654321", "012345", "987654"])
      await expect(f.service.setup(kind, f.session.id, weak, context)).rejects.toMatchObject({
        status: 422,
        code: "PIN_TOO_WEAK",
      });
    expect(f.repository.setFactor).not.toHaveBeenCalled();
  },
);
it("setup bumps the generation on the rotated session and audits without the value", async () => {
  const f = await serviceFixture("active");
  const result = await f.service.setup("tpin", f.session.id, "135790", context);
  expect(f.repository.setFactor).toHaveBeenCalledWith("tpin", f.id, "135790", 0);
  expect(result.session.generation).toBe(1);
  expect(await f.sessions.read(f.session.id)).toBeNull();
  expect(JSON.stringify(f.audit.mock.calls)).not.toContain("135790");
  expect(f.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "auth.tpin.setup" }));
});
it.each([
  [{ status: "already_set" }, 409, "ALREADY_SET"],
  [{ status: "same_as_other" }, 422, "TPIN_SAME_AS_PIN"],
  [{ status: "stale" }, 401, "SESSION_EXPIRED"],
] as const)("setup maps repository outcome %j", async (outcome, status, code) => {
  const f = await serviceFixture("active");
  f.repository.setFactor.mockResolvedValueOnce(outcome);
  await expect(f.service.setup("tpin", f.session.id, "135790", context)).rejects.toMatchObject({
    status,
    code,
  });
  expect(await f.sessions.read(f.session.id)).not.toBeNull();
});
it("charges both recovery and shared factor quotas for rejected TPINs", async () => {
  const wrong = vi.fn().mockResolvedValue(5);
  vi.spyOn(otpModule, "createOtpStore").mockReturnValue({
    issue: vi.fn(),
    consume: vi.fn(),
    storeReset: vi.fn(),
    recordWrong: wrong,
    claimReset: vi.fn(),
  });
  const f = await serviceFixture();
  f.config.FACTOR_AGENT_LIMIT = 1;
  f.repository.verifyFactor.mockResolvedValueOnce({ status: "invalid", attemptsLeft: 2 });
  const token = randomUUID();
  const binding = "recovery:password:fixture";
  f.rows.set(`reset:${createHash("sha256").update(token).digest("hex")}`, {
    value: JSON.stringify({ kind: "password", agentId: f.id, generation: 0, binding }),
    expires: Date.now() + 60_000,
  });
  const reset = (ctx: typeof context) =>
    f.service.resetPassword(
      token,
      { type: "tpin", value: "999999" },
      { type: "dob", value: "1990-01-01" },
      "fixture-replacement",
      ctx,
    );
  await expect(reset(context)).rejects.toMatchObject({
    code: "PROOF_INVALID",
    extras: { attemptsLeft: 5 },
  });
  await expect(reset({ ...context, ip: "127.0.0.2" })).rejects.toMatchObject({
    code: "RATE_LIMITED",
  });
  expect(wrong).toHaveBeenCalledExactlyOnceWith(binding, expect.any(String));
  expect(f.repository.verifyFactor).toHaveBeenCalledOnce();
});

it("shares the factor failure budget between PIN change and PIN reset matches", async () => {
  vi.spyOn(otpModule, "createOtpStore").mockReturnValue({
    issue: vi.fn(),
    consume: vi.fn(),
    storeReset: vi.fn(),
    recordWrong: vi.fn().mockResolvedValue(5),
    claimReset: vi.fn(),
  });
  const alerts = { send: vi.fn().mockResolvedValue(undefined) };
  const f = await serviceFixture("pending_2fa", alerts);
  const active = await f.sessions.create(f.id, "active");
  const token = randomUUID();
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const sessionHash = hash(f.session.id);
  f.rows.set(`reset:${hash(token)}`, {
    value: JSON.stringify({
      kind: "pin",
      agentId: f.id,
      generation: 0,
      binding: `recovery:pin:${sessionHash}`,
      sessionHash,
    }),
    expires: Date.now() + 60_000,
  });

  const matchingPin = "135790";
  const reset = (proofValue: string, ctx = context) =>
    f.service.resetPin(f.session.id, token, { type: "tpin", value: proofValue }, matchingPin, ctx);
  const change = (ctx = context) => f.service.changePin(active.id, "246810", matchingPin, ctx);
  f.repository.pinMatchesTpin.mockResolvedValue(true);
  f.repository.changeFactor.mockResolvedValue({ status: "same_as_other" });
  f.repository.checkFactor.mockResolvedValueOnce({ valid: false, wrong: true });
  await expect(reset("000000")).rejects.toMatchObject({ status: 422, code: "PROOF_INVALID" });
  expect(f.repository.pinMatchesTpin).not.toHaveBeenCalled();
  expect(alerts.send).toHaveBeenCalledExactlyOnceWith(f.id, "wrong_tpin");
  alerts.send.mockClear();

  const sameAsTpin = { status: 422, code: "TPIN_SAME_AS_PIN" };
  await expect(reset(matchingPin)).rejects.toMatchObject(sameAsTpin);
  for (let i = 1; i < f.config.FACTOR_AGENT_LIMIT; i++)
    await expect(change()).rejects.toMatchObject(sameAsTpin);
  const otherIp = { ...context, ip: "127.0.0.2" };
  const rateLimited = { status: 429, code: "RATE_LIMITED" };
  await expect(change(otherIp)).rejects.toMatchObject(rateLimited);
  await expect(reset(matchingPin, otherIp)).rejects.toMatchObject(rateLimited);
  expect(f.repository.changeFactor).toHaveBeenCalledTimes(f.config.FACTOR_AGENT_LIMIT - 1);
  expect(f.repository.checkFactor).toHaveBeenCalledTimes(2);
  expect(f.repository.pinMatchesTpin).toHaveBeenCalledTimes(1);
  expect(f.repository.reset).not.toHaveBeenCalled();
  expect(alerts.send).not.toHaveBeenCalled();
});
it("TPIN verification maps outcomes and audits only the idempotency key", async () => {
  const f = await serviceFixture("active");
  const session = f.session.session,
    key = randomUUID();
  await expect(f.service.verifyTpin(session, undefined, context, key)).rejects.toMatchObject({
    status: 422,
    code: "TPIN_REQUIRED",
  });
  await expect(f.service.verifyTpin(session, "135790", context, key)).resolves.toBeUndefined();
  f.repository.verifyFactor.mockResolvedValueOnce({ status: "invalid", attemptsLeft: 1 });
  await expect(f.service.verifyTpin(session, "000001", context, key)).rejects.toMatchObject({
    status: 422,
    code: "TPIN_INVALID",
    extras: { attemptsLeft: 1 },
  });
  f.repository.verifyFactor.mockResolvedValueOnce({ status: "locked" });
  await expect(f.service.verifyTpin(session, "000001", context, key)).rejects.toMatchObject({
    status: 403,
    code: "TPIN_LOCKED",
  });
  f.repository.verifyFactor.mockResolvedValueOnce({ status: "unset" });
  await expect(f.service.verifyTpin(session, "000001", context, key)).rejects.toMatchObject({
    status: 403,
    code: "TPIN_SETUP_REQUIRED",
  });
  const actions = f.audit.mock.calls.map(([event]) => [event.action, event.meta]);
  expect(actions).toEqual([
    ["transaction.tpin.accepted", { idempotencyKey: key }],
    ["transaction.tpin.rejected", { idempotencyKey: key, reason: "invalid" }],
    ["transaction.tpin.rejected", { idempotencyKey: key, reason: "locked" }],
  ]);
  expect(JSON.stringify(f.audit.mock.calls)).not.toMatch(/135790|000001/);
});
it("OTP service keeps the code inside the sender interface and out of responses/audit", async () => {
  const issued = { id: randomUUID(), code: "123456", expiresIn: 300, resendIn: 30, sendsLeft: 2 };
  vi.spyOn(otpModule, "createOtpStore").mockReturnValue({
    issue: vi.fn().mockResolvedValue(issued),
    consume: vi.fn().mockResolvedValue("payload"),
    storeReset: vi.fn(),
    recordWrong: vi.fn(),
    claimReset: vi.fn(),
  });
  const f = await serviceFixture();
  expect(await f.service.issueOtp(f.session.id, context)).toEqual({
    id: issued.id,
    expiresIn: 300,
    resendIn: 30,
    sendsLeft: 2,
  });
  expect(f.sms.send).toHaveBeenCalledWith("9000000001", issued.code, issued.id);
  expect(JSON.stringify(f.audit.mock.calls)).not.toContain(issued.code);
});
it("unavailable SMS fails identically before looking up either recovery account", async () => {
  const f = await serviceFixture();
  vi.spyOn(f.sms, "available").mockReturnValue(false);
  for (const mobile of ["9000000001", "9999999999"])
    await expect(
      f.service.recoverPassword(mobile, { id: randomUUID(), answer: "1" }, context),
    ).rejects.toMatchObject({ status: 503, code: "NOT_READY" });
  expect(f.repository.findMobile).not.toHaveBeenCalled();
});
it.each([false, true])("password recovery stays neutral when delivery fails=%s", async (fails) => {
  const issued = { id: randomUUID(), code: "123456", expiresIn: 300, resendIn: 30, sendsLeft: 2 };
  vi.spyOn(otpModule, "createOtpStore").mockReturnValue({
    issue: vi.fn().mockResolvedValue(issued),
    consume: vi.fn(),
    storeReset: vi.fn(),
    recordWrong: vi.fn(),
    claimReset: vi.fn(),
  });
  const f = await serviceFixture();
  if (fails)
    f.sms.send.mockRejectedValueOnce(new SmsDeliveryError("DELIVERY_FAILED", "TEST_ERROR"));
  const captcha = { id: randomUUID(), answer: "1" };
  const known = await f.service.recoverPassword("9000000001", captcha, context);
  f.repository.findMobile.mockResolvedValueOnce(null);
  expect(await f.service.recoverPassword("9999999999", captcha, context)).toEqual(known);
  expect(f.sms.send).toHaveBeenCalledTimes(1);
});

it("fake senders mask mobiles, omit OTP/tokens and refuse production delivery", async () => {
  const log = vi.fn(),
    config = testConfig();
  await fakeSmsSender(config, log).send("9000000001", "123456", "fictional-challenge");
  expect(log).toHaveBeenCalledExactlyOnceWith("******0001");
  const prod = { ...config, NODE_ENV: "production" as const };
  expect(fakeSmsSender(prod, log).available()).toBe(false);
  await expect(
    fakeSmsSender(prod, log).send("9000000001", "123456", "fictional-challenge"),
  ).rejects.toThrow();
  await expect(fakePushSender(prod, log).send("fictional-token", "wrong_pin")).rejects.toThrow();
});
it("push jobs validate data and resolve current tokens at delivery time", async () => {
  const agentId = randomUUID(),
    sender = { send: vi.fn().mockResolvedValue(undefined) };
  const repository = { tokens: vi.fn().mockResolvedValue([{ token: "fictional-token" }]) };
  await sendPushJob({ agentId, event: "wrong_pin" }, repository, sender);
  expect(repository.tokens).toHaveBeenCalledWith(agentId);
  expect(sender.send).toHaveBeenCalledWith("fictional-token", "wrong_pin");
  expect(
    pushJobSchema.safeParse({ agentId, event: "wrong_pin", token: "not-allowed" }).success,
  ).toBe(false);
});

it("coalesces wrong attempts independently and sends immediate events every time", async () => {
  const id = randomUUID();
  const seen = new Set<string>();
  const redis = {
    set: vi.fn(async (key: string): Promise<"OK" | null> => {
      if (seen.has(key)) return null;
      seen.add(key);
      return "OK";
    }),
  };
  const channel = { send: vi.fn().mockResolvedValue(undefined) };
  const alerts = createSecurityAlerts(channel, redis as never, testConfig());
  await Promise.all([
    alerts.send(id, "wrong_pin"),
    alerts.send(id, "wrong_pin"),
    alerts.send(id, "wrong_tpin"),
    alerts.send(id, "factor_locked"),
    alerts.send(id, "factor_locked"),
  ]);
  expect(redis.set).toHaveBeenCalledWith(`alert:${id}:wrong_pin`, "1", "EX", 900, "NX");
  expect(channel.send.mock.calls.map(([, event]) => event).sort()).toEqual([
    "factor_locked",
    "factor_locked",
    "wrong_pin",
    "wrong_tpin",
  ]);
});
it("alert delivery failures log safely and preserve the factor error", async () => {
  const redis = { set: vi.fn().mockResolvedValue("OK") };
  const channel = { send: vi.fn().mockRejectedValue(new Error("internal failure")) };
  const log = vi.fn();
  const f = await serviceFixture(
    "pending_2fa",
    createSecurityAlerts(channel, redis, testConfig(), log),
  );
  f.repository.verifyFactor.mockResolvedValueOnce({ status: "invalid", attemptsLeft: 2 });
  await expect(
    f.service.verify(f.session.id, "pin", "000000", undefined, context),
  ).rejects.toMatchObject({ code: "PIN_INVALID", extras: { attemptsLeft: 2 } });
  expect(log).toHaveBeenCalledExactlyOnceWith();
});
