import { createHash, randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { setRequestActor } from "../../platform/logger.js";
import { setRequestAgentId } from "../../platform/integrity/request-checks.js";
import {
  sessionCookie,
  sessionOwnerKey,
  type createSessionStore,
  type Session,
} from "../../platform/session.js";
import { defaultSecuritySettings } from "../../platform/integrity/types.js";
import type { SecuritySettingsStore } from "../../platform/integrity/settings.js";
import type { AuthRepository } from "./repository.js";
import type { FactorRepository } from "./factor-repository.js";
import type { CaptchaProvider } from "./captcha.js";
import type { AuditWriter, AuthContext } from "./service.js";
import { createOtpStore, type SmsSender } from "./otp.js";
import { createFailureLimiter } from "./limits.js";
import { isWeakPin } from "./pin-policy.js";
import { passwordProblem } from "@rd/server-kit/password-policy";
import { signInKey } from "./login-activity.js";
import type { FactorKind, FactorResult } from "./factor-repository.js";

import { absentAgentId, type createProofRepository } from "./proofs.js";
import { silentAlerts, type SecurityAlertChannel } from "../notifications/alerts.js";
import { SmsDeliveryError } from "../notifications/sms-delivery.js";
import { termsVersions } from "../profile/schemas.js";

type RecoverySecret = { type: FactorKind; value: string };
type IdentityProof = { type: "pan" | "dob"; value: string };
type RecoveryProof = IdentityProof | { type: "tpin"; value: string };
type ResetPayload = {
  kind: "password" | "pin";
  agentId: string | null;
  generation: number;
  binding: string;
  sessionHash?: string;
};

type SessionStore = ReturnType<typeof createSessionStore>;
type ActiveProfile = NonNullable<Awaited<ReturnType<AuthRepository["profile"]>>>;

// Keep the cookie-only dependency supported for callers that register portal routes directly.
export function resolveCurrentFor<Args extends unknown[], Result>(
  current: (id: string | undefined, ...args: Args) => Result,
  currentFor?: (request: FastifyRequest, ...args: Args) => Result,
) {
  return (
    currentFor ??
    ((request: FastifyRequest, ...args: Args) => {
      if (request.appSession)
        throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
          reason: "WEB_FACTOR_REQUIRES_COOKIE_SESSION",
        });
      return current(request.cookies[sessionCookie], ...args);
    })
  );
}

export async function readSession(sessions: SessionStore, id: string | undefined) {
  if (!id)
    throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
      reason: "WEB_SESSION_COOKIE_MISSING",
    });
  const { session, expiry } = await sessions.readWithExpiry(id);
  if (expiry?.kind === "idle")
    throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
      reason: "WEB_SESSION_IDLE",
      session: { agentId: expiry.agentId, deviceId: expiry.deviceId },
    });
  if (expiry?.kind === "absolute")
    throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
      reason: "WEB_SESSION_ABSOLUTE_EXPIRY",
      session: { agentId: expiry.agentId, deviceId: expiry.deviceId },
    });
  if (expiry?.kind === "single_session_replaced")
    throw new ApplicationError(
      401,
      "SESSION_REPLACED",
      "You were signed out because your account signed in on another device.",
      {
        reason: "WEB_SESSION_SINGLE_SESSION_REPLACED",
        session: { agentId: expiry.agentId, deviceId: expiry.deviceId },
      },
    );
  if (expiry?.kind === "replaced")
    throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
      reason: "WEB_SESSION_REPLACED",
      session: { agentId: expiry.agentId, deviceId: expiry.deviceId },
    });
  if (!session)
    throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
      reason: "WEB_SESSION_RECORD_MISSING",
    });
  setRequestAgentId(session.agentId);
  return session;
}

export async function requireActiveProfile(
  sessions: SessionStore,
  id: string | undefined,
  session: Session,
  auth: AuthRepository,
) {
  const profile = await auth.profile(session.agentId);
  if (!profile || (profile.generation ?? 0) !== session.generation) {
    await sessions.revoke(id);
    throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
      reason: "WEB_PROFILE_OR_GENERATION_CHANGED",
      session: { agentId: session.agentId, deviceId: session.deviceId },
    });
  }
  setRequestActor("agent", session.agentId);
  if (session.state !== "active")
    throw new ApplicationError(403, "TWO_FACTOR_REQUIRED", "Two factor authentication required", {
      reason: "AUTH_ACTIVE_SESSION_SECOND_FACTOR_PENDING",
    });
  return profile;
}

export function createFactorService(
  config: Config,
  redis: Redis,
  repository: FactorRepository,
  auth: AuthRepository,
  captcha: CaptchaProvider,
  sessions: SessionStore,
  sms: SmsSender,
  audit: AuditWriter,
  now: () => number,
  proofs: Pick<ReturnType<typeof createProofRepository>, "checkProof">,
  alerts: SecurityAlertChannel = silentAlerts,
  logAlertFailure: () => void = () => {},
  sendResetPush?: (destinations: Array<{ token: string; platform: string }>) => Promise<void>,
  securitySettings: Pick<SecuritySettingsStore, "get"> = {
    get: async () => defaultSecuritySettings,
  },
  revokeAppSessions?: (agentId: string) => Promise<number>,
) {
  const otp = createOtpStore(redis, config);
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const sessionBinding = (id: string) => `factor:${hash(id)}`;
  async function limit(
    scope: string,
    value: string,
    max: number,
    seconds = config.AUTH_WINDOW_SECONDS,
  ) {
    const n = Number(
      await redis.eval(
        `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`,
        1,
        `rl:factor:${scope}:${hash(value)}`,
        seconds,
      ),
    );
    if (n > max)
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "AUTH_FACTOR_QUOTA_EXCEEDED",
      });
  }
  type Identity = NonNullable<Awaited<ReturnType<FactorRepository["identity"]>>>;
  function current(
    id: string | undefined,
    active?: false,
  ): Promise<{ session: Session; identity: Identity }>;
  function current(
    id: string | undefined,
    active: true,
    allowSetup?: boolean,
    tpinChange?: boolean,
  ): Promise<{ session: Session; identity: Identity; profile: ActiveProfile }>;
  async function current(
    id: string | undefined,
    active = false,
    allowSetup = false,
    tpinChange = false,
  ) {
    return checkCurrent(await readSession(sessions, id), id, active, allowSetup, tpinChange);
  }
  function currentFor(
    request: FastifyRequest,
    active?: false,
  ): Promise<{ session: Session; identity: Identity }>;
  function currentFor(
    request: FastifyRequest,
    active: true,
    allowSetup?: boolean,
    tpinChange?: boolean,
  ): Promise<{ session: Session; identity: Identity; profile: ActiveProfile }>;
  async function currentFor(
    request: FastifyRequest,
    active = false,
    allowSetup = false,
    tpinChange = false,
  ) {
    const app = request.appSession;
    if (!app) {
      const id = request.cookies[sessionCookie];
      return active ? current(id, true, allowSetup, tpinChange) : current(id);
    }
    // App validity is managed by the guard. The adapted session is request-scoped.
    const time = now();
    return checkCurrent(
      {
        agentId: app.agentId,
        generation: app.generation,
        state: "active",
        createdAt: time,
        lastSeen: time,
        expiresAt: time,
      },
      undefined,
      active,
      allowSetup,
      tpinChange,
      true,
    );
  }
  async function checkCurrent(
    session: Session,
    id: string | undefined,
    active: boolean,
    allowSetup: boolean,
    tpinChange: boolean,
    appSurface = false,
  ) {
    const identity = await repository.identity(session.agentId);
    if (!identity || identity.generation !== session.generation) {
      await sessions.revoke(id);
      throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "WEB_FACTOR_IDENTITY_CHANGED",
        session: { agentId: session.agentId, deviceId: session.deviceId },
      });
    }
    setRequestActor("agent", session.agentId);
    if (!active) return { session, identity };
    const activeProfile = await requireActiveProfile(sessions, id, session, auth);
    const profile = appSurface
      ? {
          ...activeProfile,
          required: activeProfile.required.filter((item) => item !== "pin_setup"),
        }
      : activeProfile;
    if (tpinChange) requireTpin(identity);
    if (!allowSetup && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        reason: "AUTH_FACTOR_PROFILE_SETUP_REQUIRED",
        required: profile.required,
      });
    return { session, identity, profile };
  }
  async function pending(id: string | undefined) {
    const result = await current(id);
    if (result.session.state !== "pending_2fa")
      throw new ApplicationError(403, "TWO_FACTOR_REQUIRED", "Second factor required", {
        reason: "AUTH_PENDING_FACTOR_SESSION_REQUIRED",
      });
    return result;
  }
  // The pending login ends when its OTP flow is exhausted: the agent restarts from the password.
  async function endFlow(id: string | undefined, error: unknown): Promise<never> {
    if (error instanceof ApplicationError && error.code === "OTP_LIMIT_REACHED")
      await sessions.revoke(id);
    throw error;
  }
  function rejectFactor(kind: FactorKind, result: Exclude<FactorResult, { status: "ok" }>): never {
    const name = kind.toUpperCase();
    if (result.status === "locked")
      throw new ApplicationError(403, `${name}_LOCKED`, `${name} locked`, {
        reason: "AUTH_FACTOR_LOCKED",
      });
    if (result.status === "stale")
      throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "WEB_FACTOR_CHECK_STALE",
      });
    if (result.status === "unset")
      throw new ApplicationError(
        kind === "tpin" ? 403 : 422,
        kind === "tpin" ? "TPIN_SETUP_REQUIRED" : "PIN_INVALID",
        kind === "tpin" ? "TPIN setup required" : "Invalid PIN",
        { reason: "AUTH_FACTOR_UNSET" },
      );
    throw new ApplicationError(422, `${name}_INVALID`, `Invalid ${name}`, {
      reason: "AUTH_FACTOR_VALUE_MISMATCH",
      attemptsLeft: result.attemptsLeft,
    });
  }
  async function reportFactor(kind: FactorKind, agentId: string, result: FactorResult) {
    const justLocked = result.status === "locked" && result.justLocked;
    if (result.status === "invalid" || justLocked) await alerts.send(agentId, `wrong_${kind}`);
    if (justLocked) await alerts.send(agentId, "factor_locked");
  }
  async function consumeOtp(
    id: string,
    code: string,
    binding: string,
    agent: () => Promise<string | undefined>,
  ) {
    try {
      return await otp.consume(id, code, binding);
    } catch (error) {
      if (error instanceof ApplicationError && error.code === "OTP_INVALID") {
        const agentId = await agent().catch(() => {
          logAlertFailure();
          return undefined;
        });
        if (agentId) void alerts.send(agentId, "wrong_otp");
      }
      throw error;
    }
  }
  const failures = createFailureLimiter(redis, config.AUTH_WINDOW_SECONDS);
  const factorScopes = (agentId: string, context: AuthContext) => [
    { name: "factor-ip", value: context.ip, max: config.FACTOR_IP_LIMIT },
    { name: "factor-agent", value: agentId, max: config.FACTOR_AGENT_LIMIT },
  ];
  async function factorLimits<T>(
    session: Session,
    context: AuthContext,
    attempt: () => Promise<T>,
  ) {
    const scopes = factorScopes(session.agentId, context);
    await failures.check(scopes);
    try {
      return await attempt();
    } catch (error) {
      if (
        error instanceof ApplicationError &&
        [
          "PIN_INVALID",
          "TPIN_INVALID",
          "OTP_INVALID",
          "OTP_EXPIRED",
          "OTP_LIMIT_REACHED",
          "INVALID_CREDENTIALS",
        ].includes(error.code)
      )
        await failures.record(scopes);
      throw error;
    }
  }
  async function finish(id: string, session: Session, context: AuthContext, device?: string) {
    if (
      session.state === "pending_2fa" &&
      !(await auth.completeLogin(session.agentId, session.generation))
    )
      throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", {
        reason: "AUTH_LOGIN_COMPLETION_STALE",
      });
    const settings = await securitySettings.get();
    const singleSession =
      session.state === "pending_2fa" && settings.singleSession !== "off"
        ? settings.singleSession
        : undefined;
    const rotated = await rotate(
      id,
      session.agentId,
      {
        generation: session.generation,
        mfaAt: now(),
      },
      singleSession,
    );
    let revokedCount =
      "revokedWeb" in rotated && typeof rotated.revokedWeb === "number" ? rotated.revokedWeb : 0;
    const ownerToken =
      "ownerToken" in rotated && typeof rotated.ownerToken === "string"
        ? rotated.ownerToken
        : undefined;
    const revokedApp =
      "revokedApp" in rotated && typeof rotated.revokedApp === "number" ? rotated.revokedApp : 0;
    if (singleSession === "one_total" && revokeAppSessions && ownerToken) {
      const owner = await redis.get(sessionOwnerKey(session.agentId)).catch(() => null);
      if (owner === ownerToken) {
        const revokedAppDb = await revokeAppSessions(session.agentId);
        revokedCount += Math.max(revokedApp, revokedAppDb);
      }
    }
    try {
      await audit({
        ...context,
        actorId: session.agentId,
        action: "auth.factor.accepted",
        meta: { device, signIn: signInKey(rotated.session) },
      });
      if (revokedCount > 0) {
        await audit({
          ...context,
          actorId: session.agentId,
          action: "SESSION_REPLACED",
          meta: { channel: "web", count: revokedCount },
        });
      }
    } catch (error) {
      await sessions.revoke(rotated.id);
      throw error;
    }
    if (revokedCount > 0) {
      try {
        await alerts.send(session.agentId, "session_replaced");
      } catch {
        logAlertFailure();
      }
    }
    try {
      if (await repository.recordLoginDevice(session.agentId, session.deviceId))
        await alerts.send(session.agentId, "new_device_login");
    } catch {
      logAlertFailure();
    }
    return rotated;
  }
  const ensureSms = () => {
    if (!sms.available())
      throw new ApplicationError(503, "NOT_READY", "SMS sender unavailable", {
        reason: "WEB_FACTOR_SMS_UNAVAILABLE",
      });
  };
  const passwordBinding = (mobile: string) => `recovery:password:${hash(mobile)}`;
  const pinBinding = (id: string) => `recovery:pin:${hash(id)}`;
  const tpinBinding = (id: string) => `tpin-change:${hash(id)}`;
  const newPinPolicy = (pin: string) => {
    if (isWeakPin(pin))
      throw new ApplicationError(422, "PIN_TOO_WEAK", "PIN too weak", {
        reason: "AUTH_NEW_PIN_TOO_WEAK",
      });
  };
  const weakPassword = (reason: string) =>
    new ApplicationError(422, "WEAK_PASSWORD", "Choose a less predictable password.", {
      reason,
      fieldErrors: { newPassword: "FIELD_WEAK_PASSWORD" },
    });
  const sameAsOther = (reason: string) =>
    new ApplicationError(422, "TPIN_SAME_AS_PIN", "TPIN must differ from PIN", { reason });
  const expiredReset = (reason: string) =>
    new ApplicationError(422, "OTP_EXPIRED", "Invalid or expired reset", { reason });
  const exhausted = (reason: string) =>
    new ApplicationError(429, "OTP_LIMIT_REACHED", "OTP limit reached", { reason });

  function requireTpin(identity: Identity) {
    if (identity.tpinLocked) rejectFactor("tpin", { status: "locked" });
    if (!identity.hasTpin) rejectFactor("tpin", { status: "unset" });
  }
  async function rotate(
    id: string,
    agentId: string,
    evidence: { generation: number; mfaAt?: number },
    singleSession?: "web_and_app_each" | "one_total",
  ) {
    const before = (await sessions.revocationVersion(agentId, id)).version;
    const rotated = await sessions.rotate(id, "active", evidence, singleSession);
    if (!rotated)
      throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "WEB_SESSION_ROTATION_LOST",
        session: { agentId },
      });
    const after = await sessions.revocationVersion(agentId, singleSession ? rotated.id : id);
    if (after.version && after.version !== before && !after.kept) {
      await sessions.revoke(rotated.id);
      throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "WEB_SESSION_REPLACED_DURING_ROTATION",
        session: { agentId },
      });
    }
    return rotated;
  }
  async function otpIssueLimits(agentId: string, ip: string) {
    await limit("otp-ip", ip, config.AUTH_IP_LIMIT);
    await limit("otp-agent", agentId, config.AUTH_MOBILE_LIMIT);
  }
  async function deliver(
    mobile: string | undefined,
    challenge: Awaited<ReturnType<typeof otp.issue>>,
  ) {
    const { code, ...response } = challenge;
    if (mobile) await sms.send(mobile, code, challenge.id);
    return response;
  }
  async function recoveryIssueLimits(mobile: string) {
    await limit("recovery-mobile", mobile, config.AUTH_MOBILE_LIMIT);
    if (
      Number(await redis.get(`rl:factor:recovery-daily:${hash(mobile)}`)) >=
      config.RECOVERY_SMS_DAILY_LIMIT
    )
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "AUTH_RECOVERY_DAILY_SMS_QUOTA_EXCEEDED",
      });
  }
  async function verifyRecovery(
    binding: string,
    id: string,
    code: string,
    context: AuthContext,
    kind: ResetPayload["kind"],
    who: string,
    agent: () => Promise<string | undefined>,
  ) {
    await limit("recovery-verify-ip", context.ip, config.AUTH_IP_LIMIT);
    await limit(
      kind === "password" ? "recovery-verify-mobile" : "recovery-verify-agent",
      who,
      config.AUTH_MOBILE_LIMIT,
    );
    const payload = await consumeOtp(id, code, binding, agent);
    const token = randomBytes(32).toString("base64url");
    await audit({ ...context, action: "auth.recovery.verified", meta: { kind } });
    const expiresIn = await otp.storeReset(binding, `reset:${hash(token)}`, payload);
    if (expiresIn < 0) throw exhausted("AUTH_RECOVERY_VERIFICATION_ATTEMPTS_EXHAUSTED");
    if (!expiresIn) throw expiredReset("AUTH_RECOVERY_RESET_STORAGE_EXPIRED");
    return { resetToken: token, expiresIn };
  }
  async function loadReset(token: string, kind: ResetPayload["kind"], context: AuthContext) {
    await limit("recovery-reset-ip", context.ip, config.AUTH_IP_LIMIT);
    const key = `reset:${hash(token)}`;
    const raw = await redis.get(key);
    if (!raw) throw expiredReset("AUTH_RECOVERY_RESET_TOKEN_MISSING");
    const payload = JSON.parse(raw) as ResetPayload;
    if (payload.kind !== kind || !payload.binding)
      throw expiredReset("AUTH_RECOVERY_RESET_TOKEN_BINDING_INVALID");
    return { key, payload };
  }
  async function wrongProof(key: string, binding: string): Promise<never> {
    const attemptsLeft = await otp.recordWrong(binding, key);
    if (attemptsLeft < 0) throw expiredReset("AUTH_RECOVERY_PROOF_STATE_EXPIRED");
    if (!attemptsLeft) throw exhausted("AUTH_RECOVERY_PROOF_ATTEMPTS_EXHAUSTED");
    throw new ApplicationError(422, "PROOF_INVALID", "Invalid recovery proof", {
      reason: "AUTH_RECOVERY_PROOF_MISMATCH",
      attemptsLeft,
    });
  }
  async function completeReset(
    key: string,
    payload: ResetPayload,
    secret: string,
    context: AuthContext,
    passwordEvidence?: { mobile: string; factor: FactorKind },
  ) {
    const claim = await otp.claimReset(payload.binding, key);
    if (claim === "OTP_LIMIT_REACHED") throw exhausted("AUTH_RECOVERY_RESET_CLAIM_EXHAUSTED");
    const reset =
      claim === "OK" &&
      payload.agentId &&
      (await repository.reset(
        payload.agentId,
        payload.kind,
        secret,
        payload.generation,
        passwordEvidence?.factor,
      ));
    if (!reset || !payload.agentId)
      throw expiredReset("AUTH_RECOVERY_RESET_CLAIM_OR_UPDATE_FAILED");
    if ("tpinLocked" in reset) rejectFactor("tpin", { status: "locked" });
    await sessions.revokeAll(payload.agentId);
    await audit({
      ...context,
      actorId: payload.agentId,
      action: "auth.recovery.reset",
      meta: { kind: payload.kind },
    });
    if (passwordEvidence) {
      await Promise.all([
        sms.sendPasswordReset?.(passwordEvidence.mobile).catch(logAlertFailure),
        sendResetPush?.(reset.destinations).catch(logAlertFailure),
      ]);
    }
    return { status: "ok" as const };
  }
  const resolveTarget = (
    target: { id?: string; request?: FastifyRequest },
    active: boolean,
    allowSetup = false,
    tpinChange = false,
  ) =>
    target.request
      ? currentFor(target.request, active as true, allowSetup, tpinChange)
      : current(target.id, active as true, allowSetup, tpinChange);
  const tpinBindingFor = (target: { id?: string; request?: FastifyRequest }) =>
    target.request?.appSession
      ? `tpin-change:app:${target.request.appSession.familyId}:${target.request.appSession.deviceId}`
      : tpinBinding((target.id ?? target.request?.cookies[sessionCookie])!);
  async function finishFactorMutation(
    target: { id?: string; request?: FastifyRequest },
    agentId: string,
    generation: number,
  ) {
    if (target.request?.appSession) return { kind: "app" as const, generation };
    const id = target.id ?? target.request?.cookies[sessionCookie];
    return { kind: "web" as const, rotated: await rotate(id!, agentId, { generation }) };
  }
  async function runSetup(
    kind: FactorKind,
    target: { id?: string; request?: FastifyRequest },
    value: string,
    context: AuthContext,
  ) {
    const { session, profile } = await resolveTarget(target, true, true);
    if (profile.required.includes("password_change"))
      throw new ApplicationError(403, "SETUP_REQUIRED", "Change your password first", {
        reason: "AUTH_FACTOR_SETUP_PASSWORD_CHANGE_REQUIRED",
        required: profile.required,
      });
    if (isWeakPin(value))
      throw new ApplicationError(422, "PIN_TOO_WEAK", "PIN too weak", {
        reason: "AUTH_FACTOR_SETUP_PIN_TOO_WEAK",
      });
    const result = await repository.setFactor(kind, session.agentId, value, session.generation);
    if (result.status === "stale")
      throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "WEB_FACTOR_SETUP_STALE",
        session: { agentId: session.agentId, deviceId: session.deviceId },
      });
    if (result.status === "already_set")
      throw new ApplicationError(409, "ALREADY_SET", "Already set", {
        reason: "AUTH_FACTOR_SETUP_ALREADY_COMPLETED",
      });
    if (result.status === "same_as_other")
      throw new ApplicationError(422, "TPIN_SAME_AS_PIN", "TPIN must differ from PIN", {
        reason: "AUTH_FACTOR_SETUP_MATCHES_OTHER_FACTOR",
      });
    await audit({ ...context, actorId: session.agentId, action: `auth.${kind}.setup` });
    if (result.tpinReplaced) await alerts.send(session.agentId, "tpin_changed");
    return finishFactorMutation(target, session.agentId, result.generation);
  }
  async function runChangePassword(
    target: { id?: string; request?: FastifyRequest },
    currentPassword: string,
    newPassword: string,
    context: AuthContext,
  ) {
    const { session, identity } = await resolveTarget(target, true, true);
    const result = await repository.changePassword(
      session.agentId,
      currentPassword,
      newPassword,
      session.generation,
      identity,
    );
    if (result.status === "invalid") {
      if (result.wrong) await alerts.send(session.agentId, "wrong_password");
      if (result.justLocked) await alerts.send(session.agentId, "factor_locked");
      throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", {
        reason: "AUTH_CURRENT_PASSWORD_REJECTED",
      });
    }
    if (result.status === "weak") throw weakPassword("AUTH_PASSWORD_CHANGE_POLICY_REJECTED");
    if (result.status !== "ok")
      throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "WEB_PASSWORD_CHANGE_STALE",
        session: { agentId: session.agentId, deviceId: session.deviceId },
      });
    await audit({ ...context, actorId: session.agentId, action: "auth.password.changed" });
    return finishFactorMutation(target, session.agentId, result.generation);
  }
  async function runIssueTpinChange(
    target: { id?: string; request?: FastifyRequest },
    context: AuthContext,
  ) {
    const { session, identity } = await resolveTarget(target, true);
    ensureSms();
    await otpIssueLimits(session.agentId, context.ip);
    const challenge = await otp.issue(
      tpinBindingFor(target),
      JSON.stringify({ agentId: session.agentId }),
    );
    await audit({ ...context, actorId: session.agentId, action: "auth.otp.issued" });
    return deliver(identity.mobile, challenge);
  }
  async function runChangeTpin(
    target: { id?: string; request?: FastifyRequest },
    challengeId: string,
    code: string,
    newTpin: string,
    context: AuthContext,
  ) {
    const { session } = await resolveTarget(target, true, false, true);
    await consumeOtp(challengeId, code, tpinBindingFor(target), async () => session.agentId);
    newPinPolicy(newTpin);
    const result = await repository.changeFactor(
      "tpin",
      session.agentId,
      newTpin,
      session.generation,
    );
    if (result.status === "same_as_other") throw sameAsOther("AUTH_TPIN_CHANGE_MATCHES_PIN");
    if (result.status !== "ok") return rejectFactor("tpin", result);
    await audit({ ...context, actorId: session.agentId, action: "auth.tpin.changed" });
    await alerts.send(session.agentId, "tpin_changed");
    return finishFactorMutation(target, session.agentId, result.generation);
  }
  return {
    current,
    currentFor,
    setupFor(kind: FactorKind, request: FastifyRequest, value: string, context: AuthContext) {
      return runSetup(kind, { request }, value, context);
    },
    changePasswordFor(
      request: FastifyRequest,
      currentPassword: string,
      newPassword: string,
      context: AuthContext,
    ) {
      return runChangePassword({ request }, currentPassword, newPassword, context);
    },
    issueTpinChangeFor(request: FastifyRequest, context: AuthContext) {
      return runIssueTpinChange({ request }, context);
    },
    changeTpinFor(
      request: FastifyRequest,
      challengeId: string,
      code: string,
      newTpin: string,
      context: AuthContext,
    ) {
      return runChangeTpin({ request }, challengeId, code, newTpin, context);
    },
    async issueOtp(id: string | undefined, context: AuthContext) {
      ensureSms();
      const { session, identity } = await pending(id);
      await otpIssueLimits(session.agentId, context.ip);
      const challenge = await otp
        .issue(sessionBinding(id!), JSON.stringify({ agentId: session.agentId }))
        .catch((error: unknown) => endFlow(id, error));
      await audit({ ...context, actorId: session.agentId, action: "auth.otp.issued" });
      return deliver(identity.mobile, challenge);
    },
    async verify(
      id: string | undefined,
      method: "otp" | "pin",
      code: string,
      challengeId: string | undefined,
      context: AuthContext,
      device?: string,
    ) {
      const { session } = await pending(id);
      return factorLimits(session, context, async () => {
        try {
          if (method === "otp") {
            await consumeOtp(
              challengeId!,
              code,
              sessionBinding(id!),
              async () => session.agentId,
            ).catch((error: unknown) => endFlow(id, error));
          } else {
            const result = await repository.verifyFactor(
              "pin",
              session.agentId,
              code,
              session.generation,
            );
            await reportFactor("pin", session.agentId, result);
            if (result.status !== "ok") rejectFactor("pin", result);
          }
        } catch (error) {
          if (
            error instanceof ApplicationError &&
            [
              "PIN_INVALID",
              "PIN_LOCKED",
              "OTP_INVALID",
              "OTP_EXPIRED",
              "OTP_LIMIT_REACHED",
            ].includes(error.code)
          )
            await audit({
              ...context,
              actorId: session.agentId,
              action: "auth.factor.denied",
              meta: { device, method, reason: error.code },
            });
          throw error;
        }
        return finish(id!, session, context, device);
      });
    },
    async setup(kind: FactorKind, id: string | undefined, value: string, context: AuthContext) {
      return (await runSetup(kind, { id }, value, context)).rotated!;
    },
    async verifySessionRevoke(session: Session, tpin: string, context: AuthContext) {
      await factorLimits(session, context, async () => {
        const result = await repository.verifyFactor(
          "tpin",
          session.agentId,
          tpin,
          session.generation,
        );
        await reportFactor("tpin", session.agentId, result);
        if (result.status !== "ok") rejectFactor("tpin", result);
      });
    },
    // TPIN travels inside each money write; idempotencyKey only labels the audit event.
    async verifyTpin(
      session: Session,
      tpin: string | undefined,
      context: AuthContext,
      idempotencyKey: string,
    ) {
      // A retry of a recorded submission passes, so an unresolved payment can always be settled.
      if (
        config.TERMS_ENFORCED &&
        !(await repository.hasTermsOrExistingIdempotency(
          session.agentId,
          idempotencyKey,
          termsVersions.terms,
        ))
      )
        throw new ApplicationError(
          403,
          "TERMS_NOT_ACCEPTED",
          "Accept the terms of use to continue",
          { reason: "AUTH_TERMS_NOT_ACCEPTED" },
        );
      if (tpin === undefined)
        throw new ApplicationError(422, "TPIN_REQUIRED", "TPIN required", {
          reason: "AUTH_TRANSACTION_TPIN_MISSING",
        });
      const result = await repository.verifyFactor(
        "tpin",
        session.agentId,
        tpin,
        session.generation,
        true,
      );
      if (result.status !== "stale" && result.status !== "unset")
        await audit({
          ...context,
          actorId: session.agentId,
          action:
            result.status === "ok" ? "transaction.tpin.accepted" : "transaction.tpin.rejected",
          meta: {
            idempotencyKey,
            ...(result.status !== "ok" && { reason: result.status }),
          },
        });
      await reportFactor("tpin", session.agentId, result);
      if (result.status !== "ok") rejectFactor("tpin", result);
    },
    async changePassword(
      id: string | undefined,
      currentPassword: string,
      newPassword: string,
      context: AuthContext,
    ) {
      return (await runChangePassword({ id }, currentPassword, newPassword, context)).rotated!;
    },
    async changePin(
      id: string | undefined,
      currentPin: string,
      newPin: string,
      context: AuthContext,
    ) {
      const { session } = await current(id, true);
      newPinPolicy(newPin);
      const scopes = factorScopes(session.agentId, context);
      await failures.check(scopes);
      const result = await repository.changeFactor(
        "pin",
        session.agentId,
        newPin,
        session.generation,
        currentPin,
      );
      if (result.status === "same_as_other") {
        await failures.record(scopes);
        throw sameAsOther("AUTH_PIN_CHANGE_MATCHES_TPIN");
      }
      if (result.status !== "ok") {
        await reportFactor("pin", session.agentId, result);
        return rejectFactor("pin", result);
      }
      await audit({ ...context, actorId: session.agentId, action: "auth.pin.changed" });
      return rotate(id!, session.agentId, { generation: result.generation });
    },
    async issueTpinChange(id: string | undefined, context: AuthContext) {
      return runIssueTpinChange({ id }, context);
    },
    async changeTpin(
      id: string | undefined,
      challengeId: string,
      code: string,
      newTpin: string,
      context: AuthContext,
    ) {
      return (await runChangeTpin({ id }, challengeId, code, newTpin, context)).rotated!;
    },
    async recoverPassword(
      mobile: string,
      challenge: { id: string; answer: string },
      context: AuthContext,
    ) {
      ensureSms();
      await limit("recovery-ip", context.ip, config.AUTH_IP_LIMIT);
      if (!(await captcha.consume(challenge.id, challenge.answer)))
        throw new ApplicationError(422, "CAPTCHA_INVALID", "Invalid or expired captcha", {
          reason: "AUTH_RECOVERY_CAPTCHA_REJECTED",
        });
      await recoveryIssueLimits(mobile);
      const identity = await repository.findMobile(mobile);
      const binding = passwordBinding(mobile);
      const issued = await otp.issue(
        binding,
        JSON.stringify({
          kind: "password",
          agentId: identity?.id ?? null,
          generation: identity?.generation ?? 0,
          binding,
        } satisfies ResetPayload),
      );
      await limit("recovery-daily", mobile, config.RECOVERY_SMS_DAILY_LIMIT, 86400);
      await audit({ ...context, action: "auth.recovery.issued", meta: { kind: "password" } });
      try {
        return await deliver(identity ? mobile : undefined, issued);
      } catch (error) {
        // Reporting a delivery error here would confirm that the mobile is registered.
        if (!(error instanceof SmsDeliveryError)) throw error;
        return deliver(undefined, issued);
      }
    },
    async recoverPin(id: string | undefined, context: AuthContext) {
      const { session, identity } = await pending(id);
      if (identity.pinLocked) rejectFactor("pin", { status: "locked" });
      ensureSms();
      await limit("recovery-ip", context.ip, config.AUTH_IP_LIMIT);
      await recoveryIssueLimits(identity.mobile);
      const binding = pinBinding(id!);
      const issued = await otp.issue(
        binding,
        JSON.stringify({
          kind: "pin",
          agentId: session.agentId,
          generation: session.generation,
          binding,
          sessionHash: hash(id!),
        } satisfies ResetPayload),
      );
      await limit("recovery-daily", identity.mobile, config.RECOVERY_SMS_DAILY_LIMIT, 86400);
      await audit({
        ...context,
        actorId: session.agentId,
        action: "auth.recovery.issued",
        meta: { kind: "pin" },
      });
      return deliver(identity.mobile, issued);
    },
    verifyRecoveryPassword(mobile: string, id: string, code: string, context: AuthContext) {
      return verifyRecovery(
        passwordBinding(mobile),
        id,
        code,
        context,
        "password",
        mobile,
        async () => (await repository.findMobile(mobile))?.id,
      );
    },
    async verifyRecoveryPin(
      sessionId: string | undefined,
      id: string,
      code: string,
      context: AuthContext,
    ) {
      const { session, identity } = await pending(sessionId);
      if (identity.pinLocked) rejectFactor("pin", { status: "locked" });
      return verifyRecovery(
        pinBinding(sessionId!),
        id,
        code,
        context,
        "pin",
        session.agentId,
        async () => session.agentId,
      );
    },
    async resetPassword(
      token: string,
      secret: RecoverySecret,
      proof: IdentityProof,
      newPassword: string,
      context: AuthContext,
    ) {
      const { key, payload } = await loadReset(token, "password", context);
      const scopes = factorScopes(payload.agentId ?? payload.binding, context);
      await failures.check(scopes);
      const [factorValid, proofValid] = await Promise.all([
        secret.type === "tpin"
          ? repository.verifyFactor(
              "tpin",
              payload.agentId ?? absentAgentId,
              secret.value,
              payload.generation,
            )
          : repository.checkFactor("pin", payload.agentId, secret.value, payload.generation),
        proofs.checkProof(payload.agentId, proof.type, proof.value),
      ]);
      if ("status" in factorValid) {
        if (payload.agentId) void reportFactor("tpin", payload.agentId, factorValid);
        if (factorValid.status === "locked") {
          if (factorValid.justLocked) {
            await failures.record(scopes);
            await otp.recordWrong(payload.binding, key);
          }
          rejectFactor("tpin", factorValid);
        }
      } else if (factorValid.wrong && payload.agentId) {
        void alerts.send(payload.agentId, "wrong_pin");
      }
      if (
        !proofValid ||
        !("status" in factorValid ? factorValid.status === "ok" : factorValid.valid)
      ) {
        await failures.record(scopes);
        return wrongProof(key, payload.binding);
      }
      const identity = payload.agentId && (await repository.identity(payload.agentId));
      if (!identity || identity.generation !== payload.generation)
        throw expiredReset("AUTH_PASSWORD_RESET_IDENTITY_CHANGED");
      if (passwordProblem(newPassword, identity))
        throw weakPassword("AUTH_PASSWORD_RESET_POLICY_REJECTED");
      return completeReset(key, payload, newPassword, context, {
        mobile: identity.mobile,
        factor: secret.type,
      });
    },
    async resetPin(
      id: string | undefined,
      token: string,
      proof: RecoveryProof,
      newPin: string,
      context: AuthContext,
    ) {
      const { session, identity } = await pending(id);
      const { key, payload } = await loadReset(token, "pin", context);
      if (
        payload.agentId !== session.agentId ||
        payload.generation !== session.generation ||
        payload.sessionHash !== hash(id!)
      )
        throw expiredReset("AUTH_PIN_RESET_SESSION_MISMATCH");
      if (identity.pinLocked) rejectFactor("pin", { status: "locked" });
      newPinPolicy(newPin);
      const scopes = factorScopes(session.agentId, context);
      await failures.check(scopes);
      if (proof.type === "tpin") {
        const tpin = await repository.checkFactor(
          "tpin",
          session.agentId,
          proof.value,
          session.generation,
        );
        if (tpin.wrong) void alerts.send(session.agentId, "wrong_tpin");
        if (!tpin.valid) return wrongProof(key, payload.binding);
      } else if (!(await proofs.checkProof(session.agentId, proof.type, proof.value))) {
        return wrongProof(key, payload.binding);
      }
      if (await repository.pinMatchesTpin(session.agentId, newPin, session.generation)) {
        await failures.record(scopes);
        throw sameAsOther("AUTH_PIN_RESET_MATCHES_TPIN");
      }
      return completeReset(key, payload, newPin, context);
    },
  };
}
