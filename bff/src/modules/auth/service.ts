import { createHash } from "node:crypto";
import type { Redis } from "ioredis";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { setRequestActor } from "../../platform/logger.js";
import type { createSessionStore } from "../../platform/session.js";
import type { AuthRepository } from "./repository.js";
import { createFailureLimiter } from "./limits.js";
import type { CaptchaProvider } from "./captcha.js";
import { readSession, requireActiveProfile } from "./factors.js";
import { unknownDevice } from "./login-activity.js";

import { silentAlerts, type SecurityAlertChannel } from "../notifications/alerts.js";

export interface AuthContext {
  requestId: string;
  ip: string;
}
interface AuthAudit extends AuthContext {
  action: string;
  actorId?: string;
  meta?: Record<string, unknown>;
}
export type AuditWriter = (event: AuthAudit) => Promise<void>;
const countScript = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;

export function createAuthService(
  config: Config,
  redis: Redis,
  repository: AuthRepository,
  captcha: CaptchaProvider,
  sessions: ReturnType<typeof createSessionStore>,
  audit: AuditWriter,
  removePushToken: (agentId: string, deviceId: string) => Promise<void> = async () => {},
  alerts: SecurityAlertChannel = silentAlerts,
) {
  const failures = createFailureLimiter(redis, config.AUTH_WINDOW_SECONDS);
  async function limit(scope: string, value: string, max: number) {
    const key = createHash("sha256").update(value).digest("hex");
    const count = Number(
      await redis.eval(countScript, 1, `rl:auth:${scope}:${key}`, config.AUTH_WINDOW_SECONDS),
    );
    if (count > max)
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "AUTH_SIGN_IN_QUOTA_EXCEEDED",
      });
  }
  return {
    async issue(context: AuthContext) {
      await limit("captcha-ip", context.ip, config.AUTH_IP_LIMIT);
      const challenge = await captcha.issue();
      await audit({ ...context, action: "auth.captcha.issued" });
      return challenge;
    },
    async login(
      input: {
        mobile: string;
        password: string;
        captcha: { id: string; answer: string };
        deviceId?: string | undefined;
      },
      context: AuthContext,
      previousId?: string,
      device?: string,
    ) {
      const ipScope = { name: "login-ip", value: context.ip, max: config.AUTH_IP_LIMIT };
      const mobileScope = {
        name: "login-mobile",
        value: input.mobile,
        max: config.AUTH_MOBILE_LIMIT,
      };
      await failures.check([ipScope]);
      if (!(await captcha.consume(input.captcha.id, input.captcha.answer)))
        throw new ApplicationError(422, "CAPTCHA_INVALID", "Invalid or expired captcha", {
          reason: "WEB_LOGIN_CAPTCHA_FAILED",
        });
      await failures.check([mobileScope]);
      const result = await repository.authenticate(input.mobile, input.password);
      if ("reason" in result) {
        if (result.wrongPasswordFor) {
          await alerts.send(result.wrongPasswordFor, "wrong_password");
          if (result.justLocked) await alerts.send(result.wrongPasswordFor, "factor_locked");
        }
        await failures.record([ipScope, mobileScope]);
        await audit({
          ...context,
          action: "auth.login.denied",
          ...(result.deniedAgentId && { actorId: result.deniedAgentId }),
          meta: {
            reason: result.reason,
            ...(result.justLocked && { justLocked: true }),
            mobile: `******${input.mobile.slice(-4)}`,
            ...(device && device !== unknownDevice && { device }),
          },
        });
        if (result.reason === "temporary_expired")
          throw new ApplicationError(
            401,
            "TEMPORARY_PASSWORD_EXPIRED",
            "Temporary password expired. Ask support to reissue it.",
            { reason: "WEB_TEMPORARY_CREDENTIAL_EXPIRED" },
          );
        if (result.reason === "ACCOUNT_LOCKED")
          throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", {
            reason: "WEB_LOGIN_CREDENTIAL_LOCKED",
          });
        if (result.reason === "ACCOUNT_DISABLED")
          throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", {
            reason: "WEB_LOGIN_AGENT_DISABLED",
          });
        throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", {
          reason: "WEB_CREDENTIAL_VERIFICATION_FAILED",
        });
      }
      await sessions.revoke(previousId);
      await audit({
        ...context,
        action: "auth.login.accepted",
        actorId: result.agentId,
        meta: { state: "pending_2fa" },
      });
      return sessions.create(result.agentId, "pending_2fa", undefined, {
        generation: result.generation ?? 0,
        deviceId: input.deviceId?.toLowerCase(),
      });
    },
    async me(id: string | undefined, context: AuthContext) {
      const session = await readSession(sessions, id);
      const profile = await requireActiveProfile(sessions, id, session, repository);
      await audit({ ...context, actorId: session.agentId, action: "auth.session.accepted" });
      return {
        id: profile.id,
        agentCode: profile.agentCode,
        mobile: profile.mobile,
        name: profile.name,
        role: profile.role,
        entitlements: profile.entitlements,
        required: profile.required,
        moneyBlockedUntil:
          profile.moneyBlockedUntil && profile.moneyBlockedUntil.getTime() > Date.now()
            ? profile.moneyBlockedUntil.toISOString()
            : null,
        termsAccepted: Boolean(profile.termsAccepted),
      };
    },
    async logout(id: string | undefined, context: AuthContext, deviceId?: string, device?: string) {
      const session = await sessions.peek(id);
      if (session) setRequestActor("agent", session.agentId);
      await sessions.revoke(id);
      if (session && deviceId) await removePushToken(session.agentId, deviceId);
      await audit({
        ...context,
        action: "auth.logout",
        ...(session && { actorId: session.agentId }),
        ...(device && { meta: { device } }),
      });
      return { status: "ok" as const };
    },
  };
}
