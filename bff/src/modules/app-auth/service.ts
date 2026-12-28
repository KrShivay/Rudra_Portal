import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { setRequestActor } from "../../platform/logger.js";
import type { CaptchaProvider } from "../auth/captcha.js";
import { createFailureLimiter } from "../auth/limits.js";
import { createOtpStore, type SmsSender } from "../auth/otp.js";
import { isWeakPin } from "../auth/pin-policy.js";
import type { AuthRepository } from "../auth/repository.js";
import type { AuditWriter, AuthContext } from "../auth/service.js";
import type { SecurityAlertChannel } from "../notifications/alerts.js";
import { createSmsDeliveryStore, SmsDeliveryError } from "../notifications/sms-delivery.js";
import type { SecuritySettingsStore } from "../../platform/integrity/settings.js";
import { defaultSecuritySettings, type SingleSessionMode } from "../../platform/integrity/types.js";
import { appAccessTrackingKey, sessionOwnerKey } from "../../platform/session.js";
import { accessKey } from "./auth.js";
import { createChallenges, simCode, simKey, type Challenge } from "./challenges.js";
import {
  hash,
  opaque,
  proofInvalid,
  requirePublicKey,
  sessionExpired,
  verifyDevice,
} from "./crypto.js";
import type { AppAccess, AppRepository, AppSession } from "./repository.js";

const accessSeconds = 600;
const nonceSeconds = 60;
const simSeconds = 60;
const mask = (mobile: string) => `******${mobile.slice(-4)}`;
const lastTen = (phone: string) => phone.replace(/\D/g, "").slice(-10);
const badChallenge = (reason: string) =>
  new ApplicationError(422, "APP_CHALLENGE_INVALID", "APP_CHALLENGE_INVALID", { reason });

export type DevicePurpose = "unlock" | "refresh" | "biometric";
type Signed = { nonceId: string; signature: string };
type Device = NonNullable<Awaited<ReturnType<AppRepository["device"]>>>;
type Issued = { app: AppAccess; agentCode: string; biometricOffer: boolean };
type Deps = {
  config: Config;
  redis: Redis;
  repository?: AppRepository;
  auth: AuthRepository;
  captcha: CaptchaProvider;
  sms: SmsSender;
  alerts: SecurityAlertChannel;
  audit: AuditWriter;
  securitySettings?: Pick<SecuritySettingsStore, "get">;
};

export function createAppAuthService({
  config,
  redis,
  repository,
  auth,
  captcha,
  sms,
  alerts,
  audit,
  securitySettings = { get: async () => defaultSecuritySettings },
}: Deps) {
  const challenges = createChallenges(redis);
  const otp = createOtpStore(redis, config);
  const delivery = createSmsDeliveryStore(redis, config.OTP_TTL_SECONDS);
  const failures = createFailureLimiter(redis, config.AUTH_WINDOW_SECONDS);
  const appRepo = () => {
    if (!repository)
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "SERVICE_UNAVAILABLE", {
        reason: "APP_AUTH_REPOSITORY_UNAVAILABLE",
      });
    return repository;
  };

  async function event(
    context: AuthContext,
    action: string,
    actorId?: string,
    meta?: Record<string, unknown>,
  ) {
    if (actorId) setRequestActor("agent", actorId);
    await audit({
      ...context,
      action: `app.auth.${action}`,
      ...(actorId && { actorId }),
      ...(meta && { meta }),
    });
  }
  async function limit(scope: string, ip: string, identity?: string) {
    const countKey = (axis: string, value: string) =>
      `rl:${scope === "captcha" ? "auth" : "app-auth"}:${scope}-${axis}:${hash(value)}`;
    const keys = [[countKey("ip", ip), config.AUTH_IP_LIMIT]] as [string, number][];
    if (identity) keys.push([countKey("identity", identity), config.AUTH_MOBILE_LIMIT]);
    for (const [key, max] of keys) {
      const count = await redis.eval(
        `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`,
        1,
        key,
        config.AUTH_WINDOW_SECONDS,
      );
      if (Number(count) > max)
        throw new ApplicationError(429, "RATE_LIMITED", "RATE_LIMITED", {
          reason: "APP_AUTH_REQUEST_QUOTA_EXCEEDED",
        });
    }
  }

  async function issueOtpForChallenge(
    id: string,
    record: { raw: string; challenge: Challenge },
    context: AuthContext,
    options?: { ttl?: number; fallback?: boolean },
  ) {
    const { challenge } = record;
    await limit("otp-send-agent", context.ip, challenge.agentId);
    if (!sms.available())
      throw new SmsDeliveryError("PROVIDER_UNAVAILABLE", "APP_AUTH_OTP_SMS_UNAVAILABLE");
    const issued = await otp.issue(`app:login:${id}`, id);
    const next: Challenge = {
      agentId: challenge.agentId,
      generation: challenge.generation,
      installId: challenge.installId,
      mobile: challenge.mobile,
      method: "sms_otp",
      status: "pending",
      otpId: issued.id,
    };
    if (!(await challenges.replace(id, record.raw, next, options?.ttl)))
      throw badChallenge("APP_AUTH_OTP_ISSUE_CHALLENGE_CHANGED");
    await sms.send(challenge.mobile, issued.code, issued.id);
    await event(
      context,
      "otp.sent",
      challenge.agentId,
      options?.fallback ? { fallback: true } : undefined,
    );
    const { expiresIn, resendIn, sendsLeft } = issued;
    return { expiresIn, resendIn, sendsLeft };
  }

  async function sendOtp(id: string, context: AuthContext) {
    const record = await challenges.read(id);
    const challenge = record?.challenge;
    if (!challenge || challenge.method !== "sms_otp" || challenge.status !== "pending")
      throw badChallenge("APP_AUTH_OTP_ISSUE_CHALLENGE_INVALID");
    return issueOtpForChallenge(id, record, context);
  }

  async function getDevice(deviceId: string) {
    const device = await appRepo().device(deviceId);
    if (!device) throw sessionExpired("APP_DEVICE_RECORD_MISSING", { deviceId });
    if (device.status !== "active") {
      const details = { agentId: device.agentId, deviceId, revokedReason: device.revokedReason };
      if (device.revokedReason === "single_session")
        throw new ApplicationError(
          401,
          "SESSION_REPLACED",
          "You were signed out because your account signed in on another device.",
          { reason: "APP_DEVICE_LOOKUP_SINGLE_SESSION_REPLACED", session: details },
        );
      if (device.revokedReason === "replaced")
        throw sessionExpired("APP_DEVICE_LOOKUP_REPLACED", details);
      throw sessionExpired("APP_DEVICE_LOOKUP_REVOKED", details);
    }
    return device;
  }

  async function proof(
    device: Device,
    purpose: DevicePurpose,
    input: Signed,
    key: string | null = device.publicKey,
  ) {
    const nonce = await redis.getdel(`app:nonce:${input.nonceId}`);
    const ids = { agentId: device.agentId, deviceId: device.id };
    if (!key) throw proofInvalid("BIOMETRIC_KEY_INVALID", ids);
    if (!nonce) throw proofInvalid("APP_DEVICE_NONCE_MISSING", ids);
    const stored = JSON.parse(nonce) as { deviceId: string; purpose: DevicePurpose; value: string };
    if (
      stored.deviceId !== device.id ||
      stored.purpose !== purpose ||
      !verifyDevice(key, `${stored.value}.${device.id}.${purpose}`, input.signature)
    )
      throw proofInvalid("APP_DEVICE_SIGNATURE_OR_BINDING_INVALID", ids);
  }

  const newRefresh = () => `apr_${opaque()}`;
  async function tokens(
    result: Issued,
    refreshToken: string,
    singleSession?: { mode: SingleSessionMode; markReplaced: boolean; revokeWeb: boolean },
  ) {
    const accessToken = `app_${opaque()}`;
    const key = accessKey(accessToken);
    let revokedWeb = 0;
    let revokedApp = 0;
    if (!singleSession || singleSession.mode === "off") {
      await redis.set(key, JSON.stringify(result.app), "EX", accessSeconds);
    } else {
      const [webCount, appCount] = (await redis.eval(
        `-- app-session-record-exclusive
local oldAppKey = redis.call('GET', KEYS[2])
local revokedApp = 0
if oldAppKey and oldAppKey ~= KEYS[1] then
  local oldAppRaw = redis.call('GET', oldAppKey)
  if oldAppRaw then
    if ARGV[8] == '1' then
      revokedApp = 1
      redis.call('SET', oldAppKey .. ':single_session_replaced', oldAppRaw, 'PX', tonumber(ARGV[2]))
    end
    redis.call('DEL', oldAppKey)
  end
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', tonumber(ARGV[2]))
redis.call('SET', KEYS[2], KEYS[1], 'PX', tonumber(ARGV[2]))
local revokedWeb = 0
if ARGV[7] == '1' then
  local now = tonumber(ARGV[3])
  local idle = tonumber(ARGV[4])
  redis.call('ZREMRANGEBYSCORE', KEYS[3], '-inf', now)
  local members = redis.call('ZRANGE', KEYS[3], 0, -1)
  for _, wkey in ipairs(members) do
    local raw = redis.call('GET', wkey)
    if not raw then
      redis.call('ZREM', KEYS[3], wkey)
    else
      local s = cjson.decode(raw)
      if s.state == 'active' then
        local rem = math.min(idle, s.expiresAt - now)
        if rem > 0 then
          revokedWeb = revokedWeb + 1
          redis.call('SET', wkey .. ':single_session_replaced',
            cjson.encode({agentId=s.agentId, deviceId=s.deviceId}), 'PX', rem)
        end
        redis.call('DEL', wkey)
        redis.call('ZREM', KEYS[3], wkey)
      end
    end
  end
  redis.call('SET', KEYS[4], ARGV[5] .. string.char(10), 'PX', tonumber(ARGV[6]))
  redis.call('SET', KEYS[5], ARGV[9], 'PX', tonumber(ARGV[6]))
end
return { revokedWeb, revokedApp }`,
        5,
        key,
        appAccessTrackingKey(result.app.agentId),
        `agent:${result.app.agentId}:sessions`,
        `agent:${result.app.agentId}:session-revocation`,
        sessionOwnerKey(result.app.agentId),
        JSON.stringify(result.app),
        accessSeconds * 1000,
        Date.now(),
        config.SESSION_IDLE_SECONDS * 1000,
        randomUUID(),
        config.SESSION_ABSOLUTE_SECONDS * 1000,
        singleSession.mode === "one_total" && singleSession.revokeWeb ? "1" : "0",
        singleSession.markReplaced ? "1" : "0",
        `app:${result.app.familyId}`,
      )) as [number, number];
      revokedWeb = Number(webCount);
      revokedApp = Number(appCount);
    }
    return {
      accessToken,
      refreshToken,
      expiresIn: accessSeconds,
      agentCode: result.agentCode,
      biometricOffer: result.biometricOffer,
      revokedWeb,
      revokedApp,
    };
  }

  function tokenResponse(issued: Awaited<ReturnType<typeof tokens>>) {
    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      expiresIn: issued.expiresIn,
      agentCode: issued.agentCode,
      biometricOffer: issued.biometricOffer,
    };
  }

  async function recordAppSessionReplacement(
    context: AuthContext,
    agentId: string,
    revokedFamilies: number,
    issued: { revokedWeb: number; revokedApp: number },
  ) {
    const count = Math.max(revokedFamilies, issued.revokedApp) + issued.revokedWeb;
    if (count <= 0) return;
    await audit({
      ...context,
      actorId: agentId,
      action: "SESSION_REPLACED",
      meta: { channel: "app", count },
    });
    await alerts.send(agentId, "session_replaced");
  }

  async function unlock(input: Signed & { deviceId: string; pin?: string }, context: AuthContext) {
    await limit("unlock", context.ip, input.deviceId);
    const device = await getDevice(input.deviceId);
    const biometric = input.pin === undefined;
    const key = biometric ? device.biometricPublicKey : device.publicKey;
    await proof(device, "unlock", input, key);
    const settings = await securitySettings.get();
    const refreshToken = newRefresh();
    const result = await appRepo().unlock(
      device,
      biometric ? { biometricKey: key! } : { pin: input.pin! },
      hash(refreshToken),
      { revokeOtherTokens: settings.singleSession !== "off" },
    );
    if (result.status === "invalid" || result.status === "locked") {
      if (result.status === "invalid" || result.justLocked)
        await alerts.send(device.agentId, "wrong_pin");
      if (result.status === "locked" && result.justLocked)
        await alerts.send(device.agentId, "factor_locked");
      await event(context, "unlock.denied", device.agentId, { status: result.status });
      if (result.status === "locked")
        throw new ApplicationError(423, "APP_PIN_LOCKED", "APP_PIN_LOCKED", {
          reason: "APP_AUTH_UNLOCK_PIN_LOCKED",
        });
      throw new ApplicationError(422, "APP_PIN_INVALID", "APP_PIN_INVALID", {
        reason: "APP_AUTH_UNLOCK_PIN_MISMATCH",
        attemptsLeft: result.attemptsLeft,
      });
    }
    const ids = { agentId: device.agentId, deviceId: device.id };
    if (result.status === "biometric_stale") throw sessionExpired("APP_BIOMETRIC_KEY_CHANGED", ids);
    if (result.status !== "ok") throw sessionExpired("APP_UNLOCK_STATE_CHANGED", ids);
    await event(context, biometric ? "unlock.biometric" : "unlock.pin", device.agentId);
    const issued = await tokens(result, refreshToken, {
      mode: settings.singleSession,
      markReplaced: true,
      revokeWeb: true,
    });
    if (settings.singleSession !== "off") {
      await recordAppSessionReplacement(context, device.agentId, result.revokedFamilies, issued);
    }
    return tokenResponse(issued);
  }

  async function receiveSim(id: string, from: string, context: AuthContext) {
    const record = await challenges.read(id);
    if (record?.challenge.method !== "sim_binding" || record.challenge.status !== "pending") return;
    const { challenge, raw } = record;
    const status = lastTen(from) === challenge.mobile ? "verified" : "mismatch";
    if (await challenges.replace(id, raw, { ...challenge, status }))
      await event(context, `sim.${status}`, challenge.agentId);
  }

  return {
    async auditRejected(context: AuthContext, action: string, code: string) {
      // Bound unauthenticated denial writes across IPs and instances.
      const count = await redis
        .eval(
          `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end; return n`,
          1,
          "app:audit:denied",
        )
        .catch(() => 0);
      if (Number(count) > 0 && Number(count) <= config.AUDIT_DENIED_MAX)
        await event(context, "request.denied", undefined, { operation: action, code });
    },
    async captcha(context: AuthContext) {
      await limit("captcha", context.ip);
      const challenge = await captcha.issue();
      await event(context, "captcha.issued");
      return challenge;
    },
    async login(
      input: {
        mobile: string;
        password: string;
        captcha: { id: string; answer: string };
        installId: string;
      },
      context: AuthContext,
    ) {
      const ip = { name: "login-ip", value: context.ip, max: config.AUTH_IP_LIMIT };
      const mobile = { name: "login-mobile", value: input.mobile, max: config.AUTH_MOBILE_LIMIT };
      await failures.check([ip]);
      if (!(await captcha.consume(input.captcha.id, input.captcha.answer)))
        throw new ApplicationError(422, "CAPTCHA_INVALID", "CAPTCHA_INVALID", {
          reason: "APP_LOGIN_CAPTCHA_FAILED",
        });
      await failures.check([mobile]);
      const identity = await auth.authenticate(input.mobile, input.password);
      if ("reason" in identity) {
        if (identity.wrongPasswordFor) {
          await alerts.send(identity.wrongPasswordFor, "wrong_password");
          if (identity.justLocked) await alerts.send(identity.wrongPasswordFor, "factor_locked");
        }
        await failures.record([ip, mobile]);
        await event(context, "login.denied", identity.deniedAgentId, { reason: identity.reason });
        if (identity.reason === "temporary_expired")
          throw new ApplicationError(
            401,
            "TEMPORARY_PASSWORD_EXPIRED",
            "TEMPORARY_PASSWORD_EXPIRED",
            { reason: "APP_TEMPORARY_CREDENTIAL_EXPIRED" },
          );
        if (identity.reason === "ACCOUNT_LOCKED")
          throw new ApplicationError(401, "INVALID_CREDENTIALS", "INVALID_CREDENTIALS", {
            reason: "APP_LOGIN_CREDENTIAL_LOCKED",
          });
        if (identity.reason === "ACCOUNT_DISABLED")
          throw new ApplicationError(401, "INVALID_CREDENTIALS", "INVALID_CREDENTIALS", {
            reason: "APP_LOGIN_AGENT_DISABLED",
          });
        throw new ApplicationError(401, "INVALID_CREDENTIALS", "INVALID_CREDENTIALS", {
          reason: "APP_CREDENTIAL_VERIFICATION_FAILED",
        });
      }
      const challengeId = randomUUID();
      const challenge = {
        agentId: identity.agentId,
        generation: identity.generation ?? 0,
        installId: input.installId,
        mobile: input.mobile,
        status: "pending" as const,
      };
      const maskedMobile = mask(input.mobile);
      await event(context, "login.accepted", identity.agentId);
      if ((await appRepo().simBinding()) === "required") {
        const destination = config.APP_SIM_BINDING_NUMBER;
        const simulationAvailable =
          config.NODE_ENV !== "production" && config.DEPLOY_ENV !== "production";
        if (!destination || (!simulationAvailable && !config.APP_SMS_INBOUND_SECRET))
          throw new ApplicationError(
            503,
            "APP_SIM_BINDING_UNAVAILABLE",
            "APP_SIM_BINDING_UNAVAILABLE",
            { reason: "APP_AUTH_SIM_BINDING_CONFIG_UNAVAILABLE" },
          );
        await limit("sim-issue", context.ip, identity.agentId);
        const code = simCode();
        const method = "sim_binding" as const;
        await challenges.create(challengeId, { ...challenge, method }, simSeconds);
        if (!(await redis.set(simKey(code), challengeId, "EX", simSeconds, "NX")))
          throw new ApplicationError(
            503,
            "APP_SIM_BINDING_UNAVAILABLE",
            "APP_SIM_BINDING_UNAVAILABLE",
            { reason: "APP_AUTH_SIM_BINDING_CODE_RESERVATION_FAILED" },
          );
        await event(context, "sim.issued", identity.agentId);
        return {
          challengeId,
          method,
          expiresIn: simSeconds,
          maskedMobile,
          simBinding: { destination, payload: `RDA ${code}` },
        };
      }
      const method = "sms_otp" as const;
      await challenges.create(challengeId, { ...challenge, method }, config.OTP_FLOW_TTL_SECONDS);
      const { expiresIn } = await sendOtp(challengeId, context);
      return { challengeId, method, expiresIn, maskedMobile };
    },
    async resend(id: string, context: AuthContext) {
      await limit("otp-send", context.ip);
      return sendOtp(id, context);
    },
    async fallbackToOtp(id: string, context: AuthContext) {
      await limit("otp-send", context.ip);
      const record = await challenges.read(id);
      const challenge = record?.challenge;
      if (!challenge || challenge.method !== "sim_binding" || challenge.status !== "pending")
        throw badChallenge("APP_AUTH_OTP_FALLBACK_CHALLENGE_INVALID");
      return issueOtpForChallenge(id, record, context, {
        ttl: config.OTP_FLOW_TTL_SECONDS,
        fallback: true,
      });
    },
    async verifyOtp(id: string, code: string, context: AuthContext) {
      await limit("otp-verify", context.ip);
      const record = await challenges.read(id);
      const challenge = record?.challenge;
      if (
        !challenge ||
        challenge.method !== "sms_otp" ||
        challenge.status !== "pending" ||
        !challenge.otpId
      )
        throw badChallenge("APP_AUTH_OTP_VERIFY_CHALLENGE_INVALID");
      await limit("otp-verify-agent", context.ip, challenge.agentId);
      const smsStatus = await delivery.get(challenge.otpId);
      switch (smsStatus?.reason) {
        case "DELIVERY_FAILED":
          throw new SmsDeliveryError("DELIVERY_FAILED", "APP_AUTH_OTP_DELIVERY_FAILED");
        case "PROVIDER_UNAVAILABLE":
          throw new SmsDeliveryError(
            "PROVIDER_UNAVAILABLE",
            "APP_AUTH_OTP_DELIVERY_PROVIDER_UNAVAILABLE",
          );
        case "TEST_MODE_NUMBER":
          throw new SmsDeliveryError("TEST_MODE_NUMBER", "APP_AUTH_OTP_DELIVERY_FIXTURE_REJECTED");
      }
      try {
        await otp.consume(challenge.otpId, code, `app:login:${id}`);
      } catch (error) {
        if (
          error instanceof ApplicationError &&
          ["OTP_INVALID", "OTP_LIMIT_REACHED"].includes(error.code)
        )
          await alerts.send(challenge.agentId, "wrong_otp");
        throw error;
      }
      if (!(await challenges.replace(id, record.raw, { ...challenge, status: "verified" })))
        throw badChallenge("APP_AUTH_OTP_VERIFY_CHALLENGE_CHANGED");
      await event(context, "otp.verified", challenge.agentId);
      return { status: "verified" as const };
    },
    async challenge(id: string, context: AuthContext) {
      await limit("challenge", context.ip);
      const record = await challenges.read(id);
      const status = record?.challenge.status;
      await event(context, "challenge.polled", record?.challenge.agentId);
      return { status: status && status !== "bound" ? status : ("expired" as const) };
    },
    async inbound(input: { from: string; to: string; text: string }, context: AuthContext) {
      const code = /^RDA ([A-Z0-9]{10})$/.exec(input.text.trim())?.[1];
      if (
        code &&
        config.APP_SIM_BINDING_NUMBER &&
        input.to.replace(/\D/g, "") === config.APP_SIM_BINDING_NUMBER.replace(/\D/g, "")
      ) {
        const id = await redis.getdel(simKey(code));
        if (id) await receiveSim(id, input.from, context);
      }
      await event(context, "sms.inbound");
    },
    async simulate(id: string, from: string, context: AuthContext) {
      await limit("sim-inbound", context.ip);
      await receiveSim(id, from, context);
      await event(context, "sms.simulated");
    },
    async bind(
      input: {
        challengeId: string;
        installId: string;
        publicKey: string;
        model: string;
        appVersion: string;
      },
      context: AuthContext,
    ) {
      await limit("device", context.ip);
      const { challengeId, ...device } = input;
      const key = requirePublicKey(device.publicKey);
      const record = await challenges.read(challengeId);
      const challenge = record?.challenge;
      if (!challenge || challenge.status !== "verified" || challenge.installId !== input.installId)
        throw badChallenge("APP_AUTH_BIND_CHALLENGE_INVALID");
      if (!(await challenges.replace(challengeId, record.raw)))
        throw badChallenge("APP_AUTH_BIND_CHALLENGE_CLAIM_FAILED");
      const { agentId, generation } = challenge;
      const result = await appRepo().bind({ ...device, publicKey: key, agentId, generation });
      if (!result) throw badChallenge("APP_AUTH_BIND_IDENTITY_CHANGED");
      if (result.pin === "setup")
        await challenges.create(
          challengeId,
          {
            ...challenge,
            method: "pin_setup",
            status: "bound",
            deviceId: result.deviceId,
          },
          config.OTP_TTL_SECONDS,
        );
      await alerts.send(agentId, "new_device_login");
      await event(context, "device.bound", agentId);
      return result;
    },
    async setupPin(
      input: { challengeId: string; deviceId: string; pin: string },
      context: AuthContext,
    ) {
      await limit("pin-setup", context.ip, input.deviceId);
      const challenge = (await challenges.read(input.challengeId))?.challenge;
      if (challenge?.method !== "pin_setup" || challenge.deviceId !== input.deviceId)
        throw badChallenge("APP_AUTH_PIN_SETUP_CHALLENGE_INVALID");
      if (isWeakPin(input.pin))
        throw new ApplicationError(422, "PIN_TOO_WEAK", "PIN_TOO_WEAK", {
          reason: "APP_AUTH_SETUP_PIN_TOO_WEAK",
        });
      const settings = await securitySettings.get();
      const refreshToken = newRefresh();
      const result = await appRepo().setupPin(challenge, input.pin, hash(refreshToken), {
        revokeOtherTokens: settings.singleSession !== "off",
      });
      if (result.status === "same")
        throw new ApplicationError(422, "APP_PIN_SAME_AS_TPIN", "APP_PIN_SAME_AS_TPIN", {
          reason: "APP_AUTH_SETUP_PIN_MATCHES_TPIN",
        });
      if (result.status !== "ok") throw badChallenge("APP_AUTH_PIN_SETUP_STATE_CHANGED");
      await redis.del(`app:challenge:${input.challengeId}`);
      await event(context, "pin.setup", challenge.agentId);
      const issued = await tokens({ ...result, biometricOffer: true }, refreshToken, {
        mode: settings.singleSession,
        markReplaced: true,
        revokeWeb: true,
      });
      if (settings.singleSession !== "off") {
        await recordAppSessionReplacement(
          context,
          challenge.agentId,
          result.revokedFamilies,
          issued,
        );
      }
      return tokenResponse(issued);
    },
    async nonce(deviceId: string, purpose: DevicePurpose, context: AuthContext) {
      await limit("nonce", context.ip, deviceId);
      const device = await getDevice(deviceId);
      const nonceId = randomUUID(),
        nonce = opaque();
      await redis.set(
        `app:nonce:${nonceId}`,
        JSON.stringify({ deviceId, purpose, value: nonce }),
        "EX",
        nonceSeconds,
      );
      await event(context, "nonce.issued", device.agentId, { purpose });
      return { nonceId, nonce, expiresIn: nonceSeconds };
    },
    unlock,
    async refresh(input: Signed & { refreshToken: string }, context: AuthContext) {
      await limit("refresh", context.ip);
      const prior = await appRepo().findRefresh(hash(input.refreshToken));
      if (!prior) throw sessionExpired("APP_REFRESH_TOKEN_MISSING");
      const ids = { agentId: prior.agentId, deviceId: prior.deviceId };
      if (prior.status === "revoked") {
        const details = { ...ids, revokedReason: prior.revokedReason };
        if (prior.revokedReason === "reuse")
          throw sessionExpired("APP_REFRESH_ALREADY_REUSED", details);
        if (prior.revokedReason === "single_session")
          throw new ApplicationError(
            401,
            "SESSION_REPLACED",
            "You were signed out because your account signed in on another device.",
            { reason: "APP_REFRESH_SINGLE_SESSION_REPLACED", session: details },
          );
        if (prior.revokedReason === "replaced")
          throw sessionExpired("APP_REFRESH_SESSION_REPLACED", details);
        if (prior.revokedReason === "admin" || prior.revokedReason === "user")
          throw sessionExpired("APP_REFRESH_DEVICE_REVOKED", details);
        throw sessionExpired("APP_REFRESH_TOKEN_REVOKED", details);
      }
      await limit("refresh-device", context.ip, prior.deviceId);
      // Reuse includes a retransmission with the original, already consumed nonce.
      // Only a current token with a fresh device proof can receive a replacement.
      const refreshToken = newRefresh();
      let replacementHash: string | undefined;
      if (prior.status === "active") {
        await proof(await getDevice(prior.deviceId), "refresh", input);
        replacementHash = hash(refreshToken);
      }
      const result = await appRepo().rotate(prior, replacementHash);
      if (result.status === "reuse") {
        await alerts.send(prior.agentId, "factor_locked");
        await event(context, "refresh.reuse", prior.agentId);
        throw sessionExpired("APP_REFRESH_REUSE_DETECTED", { ...ids, revokedReason: "reuse" });
      }
      if (result.status === "credentials_changed")
        throw sessionExpired("APP_REFRESH_CREDENTIAL_CHANGED", ids);
      if (result.status === "expired") throw sessionExpired("APP_REFRESH_TOKEN_EXPIRED", ids);
      if (result.status !== "ok") throw sessionExpired("APP_REFRESH_STATE_CHANGED", ids);
      await event(context, "refresh.rotated", prior.agentId);
      const settings = await securitySettings.get();
      const issued = await tokens(result, refreshToken, {
        mode: settings.singleSession,
        markReplaced: false,
        revokeWeb: false,
      });
      return tokenResponse(issued);
    },
    async biometric(
      app: AppSession,
      input: (Signed & { publicKey: string }) | null,
      context: AuthContext,
    ) {
      let key: string | null = null;
      if (input) {
        const device = await getDevice(app.deviceId);
        key = requirePublicKey(input.publicKey);
        if (key === device.publicKey)
          throw new ApplicationError(422, "APP_KEY_INVALID", "APP_KEY_INVALID", {
            reason: "APP_BIOMETRIC_KEY_MATCHES_DEVICE_KEY",
            session: { agentId: app.agentId, deviceId: app.deviceId },
          });
        await proof(device, "biometric", input);
      }
      if (!(await appRepo().biometric(app, key)))
        throw sessionExpired("APP_BIOMETRIC_SESSION_CHANGED", {
          agentId: app.agentId,
          deviceId: app.deviceId,
        });
      await event(context, key ? "biometric.enabled" : "biometric.disabled", app.agentId);
      return { status: "ok" as const };
    },
    async logout(app: AppSession, context: AuthContext) {
      await appRepo().revokeFamily(app);
      await event(context, "logout", app.agentId);
      return { status: "ok" as const };
    },
    async rotateSession(app: AppSession, newGeneration: number) {
      const refreshToken = newRefresh();
      const result = await appRepo().rotateSession(app, newGeneration, hash(refreshToken));
      if (result.status !== "ok")
        throw sessionExpired("APP_ROTATE_SESSION_STATE_CHANGED", {
          agentId: app.agentId,
          deviceId: app.deviceId,
        });
      const settings = await securitySettings.get();
      const issued = await tokens(result, refreshToken, {
        mode: settings.singleSession,
        markReplaced: false,
        revokeWeb: false,
      });
      return tokenResponse(issued);
    },
    async session(app: AppSession, context: AuthContext) {
      const live = await appRepo().liveSession(app);
      if ("error" in live) throw live.error;
      const { identity } = live;
      const profile = await auth.profile(app.agentId);
      const ids = { agentId: app.agentId, deviceId: app.deviceId };
      if (!profile) throw sessionExpired("APP_SESSION_PROFILE_MISSING", ids);
      if ((profile.generation ?? 0) !== app.generation)
        throw sessionExpired("APP_SESSION_PROFILE_GENERATION_CHANGED", ids);
      await event(context, "session.accepted", app.agentId);
      return {
        agentCode: identity.agentCode,
        name: identity.name,
        maskedMobile: mask(identity.mobile),
        deviceId: app.deviceId,
        required: identity.tpinSetupRequired ? ["tpin_setup" as const] : [],
        biometricEnabled: identity.biometricEnabled,
        entitlements: profile.entitlements,
        moneyBlockedUntil:
          profile.moneyBlockedUntil && profile.moneyBlockedUntil.getTime() > Date.now()
            ? profile.moneyBlockedUntil.toISOString()
            : null,
        termsAccepted: Boolean(profile.termsAccepted),
      };
    },
  };
}
