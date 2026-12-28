import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { setRequestActor } from "../../platform/logger.js";
import type { CaptchaProvider } from "../auth/captcha.js";
import { createOtpStore, type SmsSender } from "../auth/otp.js";
import type { AuditWriter, AuthContext } from "../auth/service.js";
import { SmsDeliveryError } from "../notifications/sms-delivery.js";
import {
  hash,
  opaque,
  proofInvalid,
  requirePublicKey,
  sessionExpired,
  verifyDevice,
} from "../app-auth/crypto.js";
import { createSalesSessionManager, FIELD_ACCESS_TTL_SECONDS } from "./auth.js";
import type { SalesRepository, SalesSurface } from "./repository.js";

const mask = (mobile: string) => `******${mobile.slice(-4)}`;
const challengeKey = (id: string) => `sales:challenge:${id}`;
const nonceKey = (id: string) => `field:nonce:${id}`;
const otpBinding = (mobileHash: string) => `sales:login:${mobileHash}`;

type StoredChallenge =
  | {
      kind: "real";
      surface: SalesSurface;
      employeeId: string;
      generation: number;
      mobile: string;
      mobileHash: string;
      status: "pending" | "verified";
      otpId: string;
    }
  | {
      kind: "decoy";
      surface: SalesSurface;
      mobileHash: string;
      status: "pending";
      otpId: string;
    };

type Deps = {
  config: Config;
  redis: Redis;
  repository?: SalesRepository;
  captcha: CaptchaProvider;
  sms: SmsSender;
  audit: AuditWriter;
  clock?: () => number;
};

export function createSalesAuthService({
  config,
  redis,
  repository,
  captcha,
  sms,
  audit,
  clock = Date.now,
}: Deps) {
  const otp = createOtpStore(redis, config);
  const sessions = createSalesSessionManager(redis, config, clock);

  const repo = () => {
    if (!repository) {
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "SERVICE_UNAVAILABLE", {
        reason: "SALES_SERVICE_REPOSITORY_UNAVAILABLE",
      });
    }
    return repository;
  };

  async function event(
    context: AuthContext,
    action: string,
    actorId?: string,
    meta?: Record<string, unknown>,
  ) {
    if (actorId) setRequestActor("sales", actorId);
    await audit({
      ...context,
      action: `sales.auth.${action}`,
      ...(actorId && { actorId }),
      ...(meta && { meta }),
    });
  }

  async function limit(scope: string, ip: string, identity?: string) {
    const countKey = (axis: string, value: string) =>
      `rl:sales-auth:${scope}-${axis}:${hash(value)}`;
    const keys = [[countKey("ip", ip), config.AUTH_IP_LIMIT]] as [string, number][];
    if (identity) keys.push([countKey("identity", identity), config.AUTH_MOBILE_LIMIT]);
    for (const [key, max] of keys) {
      const count = await redis.eval(
        `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`,
        1,
        key,
        config.AUTH_WINDOW_SECONDS,
      );
      if (Number(count) > max) {
        throw new ApplicationError(429, "RATE_LIMITED", "RATE_LIMITED", {
          reason: "SALES_AUTH_REQUEST_QUOTA_EXCEEDED",
        });
      }
    }
  }

  function assertSalesOriginConfigured(surface: SalesSurface) {
    if (surface === "sales" && config.DEPLOY_ENV === "production" && !config.SALES_ORIGIN) {
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "SERVICE_UNAVAILABLE", {
        reason: "SALES_ORIGIN_NOT_CONFIGURED",
      });
    }
  }

  function sendOtpInBackground(
    mobile: string,
    code: string,
    otpId: string,
    employeeId: string,
    surface: SalesSurface,
    context: AuthContext,
  ) {
    void sms.send(mobile, code, otpId).catch((err: unknown) => {
      void event(context, "otp.send_failed", employeeId, {
        surface,
        errorName: err instanceof Error ? err.name : "Error",
      }).catch(() => undefined);
    });
  }

  return {
    async issueCaptcha(context: AuthContext) {
      await limit("captcha", context.ip);
      const issued = await captcha.issue();
      await event(context, "captcha.issued");
      return issued;
    },

    async login(
      input: { mobile: string; captcha: { id: string; answer: string } },
      context: AuthContext,
      surface: SalesSurface,
    ) {
      assertSalesOriginConfigured(surface);
      await limit("login", context.ip, input.mobile);
      if (!(await captcha.consume(input.captcha.id, input.captcha.answer))) {
        await event(context, "login.rejected", undefined, { reason: "CAPTCHA_INVALID", surface });
        throw new ApplicationError(422, "CAPTCHA_INVALID", "CAPTCHA_INVALID", {
          reason: "SALES_CAPTCHA_INVALID",
        });
      }

      const employee = await repo().findEmployeeByMobile(input.mobile);
      if (!sms.available()) {
        throw new SmsDeliveryError("PROVIDER_UNAVAILABLE", "SALES_LOGIN_SMS_UNAVAILABLE");
      }

      const challengeId = randomUUID();
      const mobileHash = hash(input.mobile);
      const issued = await otp.issue(otpBinding(mobileHash), challengeId);

      if (employee && employee.status === "active") {
        const challenge: StoredChallenge = {
          kind: "real",
          surface,
          employeeId: employee.id,
          generation: employee.generation,
          mobile: employee.mobile,
          mobileHash,
          status: "pending",
          otpId: issued.id,
        };
        await redis.set(
          challengeKey(challengeId),
          JSON.stringify(challenge),
          "EX",
          config.OTP_FLOW_TTL_SECONDS,
        );
        sendOtpInBackground(employee.mobile, issued.code, issued.id, employee.id, surface, context);
        await event(context, "otp.sent", employee.id, { surface });
      } else {
        const challenge: StoredChallenge = {
          kind: "decoy",
          surface,
          mobileHash,
          status: "pending",
          otpId: issued.id,
        };
        await redis.set(
          challengeKey(challengeId),
          JSON.stringify(challenge),
          "EX",
          config.OTP_FLOW_TTL_SECONDS,
        );
        await event(context, "login.rejected", employee?.id, {
          reason: employee ? "EMPLOYEE_INACTIVE" : "EMPLOYEE_NOT_FOUND",
          surface,
        });
      }

      return {
        challengeId,
        expiresIn: issued.expiresIn,
        resendIn: issued.resendIn,
        sendsLeft: issued.sendsLeft,
        maskedMobile: mask(input.mobile),
      };
    },

    async resend(challengeId: string, context: AuthContext, surface: SalesSurface) {
      assertSalesOriginConfigured(surface);
      await limit("otp-resend", context.ip);
      const raw = await redis.get(challengeKey(challengeId));
      if (!raw) {
        throw new ApplicationError(422, "SALES_CHALLENGE_INVALID", "SALES_CHALLENGE_INVALID", {
          reason: "SALES_RESEND_CHALLENGE_MISSING",
        });
      }
      const challenge = JSON.parse(raw) as StoredChallenge;
      if (challenge.surface !== surface || challenge.status !== "pending") {
        throw new ApplicationError(422, "SALES_CHALLENGE_INVALID", "SALES_CHALLENGE_INVALID", {
          reason: "SALES_RESEND_CHALLENGE_NOT_PENDING",
        });
      }
      if (!sms.available()) {
        throw new SmsDeliveryError("PROVIDER_UNAVAILABLE", "SALES_RESEND_SMS_UNAVAILABLE");
      }

      const issued = await otp.issue(otpBinding(challenge.mobileHash), challengeId);
      const updated: StoredChallenge = { ...challenge, otpId: issued.id };
      await redis.set(
        challengeKey(challengeId),
        JSON.stringify(updated),
        "EX",
        config.OTP_FLOW_TTL_SECONDS,
      );

      if (challenge.kind === "real") {
        sendOtpInBackground(
          challenge.mobile,
          issued.code,
          issued.id,
          challenge.employeeId,
          surface,
          context,
        );
        await event(context, "otp.resent", challenge.employeeId, { surface });
      } else {
        await event(context, "otp.resent", undefined, { surface, decoy: true });
      }

      return {
        expiresIn: issued.expiresIn,
        resendIn: issued.resendIn,
        sendsLeft: issued.sendsLeft,
      };
    },

    async verifyOtp(
      challengeId: string,
      code: string,
      context: AuthContext,
      surface: SalesSurface,
    ) {
      assertSalesOriginConfigured(surface);
      await limit("otp-verify", context.ip);
      const raw = await redis.get(challengeKey(challengeId));
      if (!raw) {
        throw new ApplicationError(422, "SALES_CHALLENGE_INVALID", "SALES_CHALLENGE_INVALID", {
          reason: "SALES_VERIFY_CHALLENGE_MISSING",
        });
      }
      const challenge = JSON.parse(raw) as StoredChallenge;
      if (challenge.surface !== surface || challenge.status !== "pending") {
        throw new ApplicationError(422, "SALES_CHALLENGE_INVALID", "SALES_CHALLENGE_INVALID", {
          reason: "SALES_VERIFY_CHALLENGE_NOT_PENDING",
        });
      }

      await otp.consume(challenge.otpId, code, otpBinding(challenge.mobileHash));

      if (challenge.kind === "decoy") {
        throw new ApplicationError(422, "OTP_INVALID", "OTP_INVALID", {
          reason: "SALES_OTP_DECOY_REJECTED",
        });
      }

      if (surface === "sales") {
        await redis.del(challengeKey(challengeId));
        const expiresAt = new Date(clock() + config.SESSION_ABSOLUTE_SECONDS * 1000);
        const created = await repo().createWebSession({
          employeeId: challenge.employeeId,
          generation: challenge.generation,
          expiresAt,
        });
        if (!created) {
          throw sessionExpired("SALES_VERIFY_EMPLOYEE_CHANGED");
        }
        const { cookieValue } = await sessions.issueWebSession({
          sessionId: created.sessionId,
          employeeId: challenge.employeeId,
          generation: challenge.generation,
        });
        await event(context, "login.succeeded", challenge.employeeId, { surface: "sales" });
        return { status: "ok" as const, cookieValue };
      }

      const verified: StoredChallenge = { ...challenge, status: "verified" };
      await redis.set(challengeKey(challengeId), JSON.stringify(verified), "EX", 300);
      await event(context, "otp.verified", challenge.employeeId, { surface: "field" });
      return { status: "verified" as const };
    },

    async bindDevice(
      input: {
        challengeId: string;
        installId: string;
        publicKey: string;
        model: string;
        appVersion: string;
      },
      context: AuthContext,
    ) {
      requirePublicKey(input.publicKey);
      const raw = await redis.getdel(challengeKey(input.challengeId));
      if (!raw) {
        throw new ApplicationError(422, "SALES_CHALLENGE_INVALID", "SALES_CHALLENGE_INVALID", {
          reason: "SALES_DEVICE_CHALLENGE_MISSING",
        });
      }
      const challenge = JSON.parse(raw) as StoredChallenge;
      if (
        challenge.kind !== "real" ||
        challenge.surface !== "field" ||
        challenge.status !== "verified"
      ) {
        throw new ApplicationError(422, "SALES_CHALLENGE_INVALID", "SALES_CHALLENGE_INVALID", {
          reason: "SALES_DEVICE_CHALLENGE_INVALID",
        });
      }
      await limit("device-bind", context.ip, challenge.employeeId);

      const refreshToken = `slfr_${opaque()}`;
      const bound = await repo().bindFieldDeviceAndCreateSession({
        employeeId: challenge.employeeId,
        generation: challenge.generation,
        installId: input.installId,
        model: input.model,
        appVersion: input.appVersion,
        publicKey: input.publicKey,
        tokenHash: hash(refreshToken),
      });
      if (!bound) {
        throw sessionExpired("SALES_DEVICE_EMPLOYEE_CHANGED");
      }

      const accessToken = await sessions.issueFieldAccess({
        sessionId: bound.sessionId,
        employeeId: challenge.employeeId,
        deviceId: bound.deviceId,
        familyId: bound.familyId,
        generation: bound.generation,
      });
      await event(context, "device.bound", challenge.employeeId, { deviceId: bound.deviceId });

      return {
        deviceId: bound.deviceId,
        accessToken,
        refreshToken,
        expiresIn: FIELD_ACCESS_TTL_SECONDS,
        employeeCode: bound.employeeCode,
      };
    },

    async nonce(deviceId: string, purpose: "refresh", context: AuthContext) {
      await limit("nonce", context.ip, deviceId);
      const device = await repo().device(deviceId);
      if (!device) {
        throw sessionExpired("SALES_NONCE_DEVICE_MISSING");
      }
      if (device.status !== "active") {
        if (device.revokedReason === "single_session" || device.revokedReason === "replaced") {
          throw new ApplicationError(
            401,
            "SESSION_REPLACED",
            "You were signed out because your account signed in on another device.",
            { reason: "SALES_NONCE_SESSION_REPLACED" },
          );
        }
        throw sessionExpired("SALES_NONCE_DEVICE_INACTIVE");
      }
      const nonceId = randomUUID();
      const value = opaque();
      await redis.set(nonceKey(nonceId), JSON.stringify({ deviceId, purpose, value }), "EX", 60);
      return { nonceId, nonce: value, expiresIn: 60 };
    },

    async refresh(
      input: { nonceId: string; signature: string; refreshToken: string },
      context: AuthContext,
    ) {
      await limit("refresh", context.ip);
      const prior = await repo().findRefresh(hash(input.refreshToken));
      if (!prior) {
        throw sessionExpired("SALES_REFRESH_MISSING");
      }
      await limit("refresh-device", context.ip, prior.deviceId);
      if (
        prior.status === "revoked" &&
        (prior.revokedReason === "single_session" || prior.revokedReason === "replaced")
      ) {
        throw new ApplicationError(
          401,
          "SESSION_REPLACED",
          "You were signed out because your account signed in on another device.",
          { reason: "SALES_REFRESH_TOKEN_REPLACED" },
        );
      }
      const device = await repo().device(prior.deviceId);
      if (!device || device.status !== "active") {
        if (device?.revokedReason === "single_session" || device?.revokedReason === "replaced") {
          throw new ApplicationError(
            401,
            "SESSION_REPLACED",
            "You were signed out because your account signed in on another device.",
            { reason: "SALES_REFRESH_DEVICE_REPLACED" },
          );
        }
        throw sessionExpired("SALES_REFRESH_DEVICE_INACTIVE");
      }

      const rawNonce = await redis.getdel(nonceKey(input.nonceId));
      if (!rawNonce) {
        throw proofInvalid("SALES_DEVICE_NONCE_MISSING", { deviceId: device.id });
      }
      const stored = JSON.parse(rawNonce) as {
        deviceId: string;
        purpose: "refresh";
        value: string;
      };
      if (
        stored.deviceId !== device.id ||
        stored.purpose !== "refresh" ||
        !verifyDevice(device.publicKey, `${stored.value}.${device.id}.refresh`, input.signature)
      ) {
        throw proofInvalid("SALES_DEVICE_SIGNATURE_INVALID", { deviceId: device.id });
      }

      const nextRefreshToken = `slfr_${opaque()}`;
      const rotated = await repo().rotateRefresh(hash(input.refreshToken), hash(nextRefreshToken));
      if (rotated.status === "replaced") {
        throw new ApplicationError(
          401,
          "SESSION_REPLACED",
          "You were signed out because your account signed in on another device.",
          { reason: "SALES_REFRESH_SESSION_REPLACED" },
        );
      }
      if (rotated.status === "reuse") {
        await sessions.revokeFieldAccessForEmployee(rotated.employeeId);
        await event(context, "refresh.reuse", rotated.employeeId, {
          deviceId: rotated.deviceId,
          familyId: rotated.familyId,
        });
        throw sessionExpired("SALES_REFRESH_TOKEN_REUSE");
      }
      if (rotated.status === "stale") {
        throw sessionExpired("SALES_REFRESH_STALE");
      }

      const accessToken = await sessions.issueFieldAccess({
        sessionId: rotated.sessionId,
        employeeId: rotated.employeeId,
        deviceId: rotated.deviceId,
        familyId: rotated.familyId,
        generation: rotated.generation,
      });
      await event(context, "refresh.succeeded", rotated.employeeId, {
        deviceId: rotated.deviceId,
      });

      return {
        accessToken,
        refreshToken: nextRefreshToken,
        expiresIn: FIELD_ACCESS_TTL_SECONDS,
        employeeCode: rotated.employeeCode,
      };
    },

    async logout(
      actor: { sessionId: string; employeeId: string; surface: SalesSurface; familyId?: string },
      credential: string | undefined,
      context: AuthContext,
    ) {
      await repo().endSession(actor.sessionId, actor.employeeId, "logout", actor.familyId);
      if (actor.surface === "sales" && credential) {
        await sessions.clearWebSession(credential);
      } else if (actor.surface === "field" && credential) {
        await sessions.clearFieldAccess(credential);
      }
      await event(context, "logout", actor.employeeId, { surface: actor.surface });
      return { status: "ok" as const };
    },

    async auditRejected(context: AuthContext, operationId: string, code: string) {
      await event(context, "rejected", undefined, { operationId, code });
    },
  };
}
