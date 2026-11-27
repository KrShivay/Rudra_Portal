import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { CoreCallContext, CoreClient } from "../../core/contract/client.js";
import {
  onboardingCreateRekycSchema,
  onboardingCreateSchema,
} from "../../core/contract/onboarding.js";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import { createOtpStore, type SmsSender } from "../auth/otp.js";
import { sha256 } from "./core.js";
import { correctionsFromReview } from "./flow.js";
import type { OnboardingRepository } from "./repository.js";
import { rekycSchema, startSchema } from "./schemas.js";

export const onboardingPrefix = "/v1/onboarding";
export const applicantAuthorization = /^Bearer oa_/i;
const tokenPattern = /^Bearer (oa_[a-zA-Z0-9_-]{43})$/i;
const idleSeconds = 15 * 60;
const absoluteSeconds = 2 * 60 * 60;
const quotaScript =
  "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n";
const touchScript = `-- onboarding-token-touch
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local session = cjson.decode(raw)
local ttl = math.min(tonumber(ARGV[2]), session.expiresAt - tonumber(ARGV[1]))
if ttl <= 0 then redis.call('DEL', KEYS[1]); return nil end
redis.call('EXPIRE', KEYS[1], ttl)
return raw`;

const challengeInput = z.discriminatedUnion("kind", [
  startSchema.extend({ kind: z.literal("new") }),
  rekycSchema.extend({ kind: z.literal("rekyc") }),
]);
export type ChallengeInput = z.infer<typeof challengeInput>;
const challengeRecord = z.object({ challengeId: z.uuid(), input: challengeInput });
const sessionSchema = z.object({
  applicationId: z.uuid(),
  mobileKey: z.string(),
  expiresAt: z.number(),
});
export type Applicant = z.infer<typeof sessionSchema>;

export interface EmailOtpSender {
  available(): boolean;
  send(email: string, code: string, challengeId: string, mobile: string): Promise<void>;
}

export const applicantRequired = () =>
  new ApplicationError(401, "APPLICANT_REQUIRED", "An applicant bearer token is required");
export function fakeEmailSender(config: Config, log: () => void): EmailOtpSender {
  const available = () => config.TEST_AUTH_ENABLED || config.NODE_ENV !== "production";
  return {
    available,
    async send() {
      if (!available()) throw new ApplicationError(503, "NOT_READY", "OTP delivery unavailable");
      log();
    },
  };
}
const forbidden = () =>
  new ApplicationError(403, "ONBOARDING_NOT_ELIGIBLE", "This onboarding session is unavailable");
const expired = () => new ApplicationError(422, "OTP_EXPIRED", "Invalid or expired OTP");
const noDelivery = () => new ApplicationError(503, "NOT_READY", "OTP delivery unavailable");

export function createOnboardingAuth(
  config: Config,
  redis: Redis,
  repository: OnboardingRepository,
  core: CoreClient,
  sms: SmsSender,
  emailSender: EmailOtpSender,
  findAgent: (mobile: string) => Promise<{ id: string } | null>,
  now = Date.now,
) {
  const keyring = createKeyring(config);
  const otp = createOtpStore(redis, config);
  const mobileKey = (mobile: string) =>
    createHmac("sha256", config[`IDENTITY_PEPPER_V${config.IDENTITY_PEPPER_CURRENT_VERSION}`])
      .update(`onboarding-mobile:${mobile}`)
      .digest("hex");
  const challengeKey = (id: string) => `onboarding:challenge:${id}`;
  const tokenKey = (token: string) => `onboarding:token:${sha256(token)}`;
  const binding = (mobile: string) => `onboarding:mobile:${mobileKey(mobile)}`;
  const emailBinding = (applicationId: string) => `onboarding:email:${applicationId}`;

  async function quota(key: string, max: number, window: number) {
    const count = Number(await redis.eval(quotaScript, 1, `rl:onboarding:${key}`, window));
    if (count > max) throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
  }
  async function mobileQuota(key: string) {
    await quota(`mobile:${key}`, config.AUTH_MOBILE_LIMIT, config.AUTH_WINDOW_SECONDS);
  }
  async function issue(input: ChallengeInput, id: string, ip: string) {
    await quota(`otp-ip:${sha256(ip)}`, config.AUTH_IP_LIMIT, config.AUTH_WINDOW_SECONDS);
    await mobileQuota(mobileKey(input.mobile));
    if (!sms.available()) throw noDelivery();
    const { id: challengeId, code, ...limits } = await otp.issue(binding(input.mobile), id);
    await redis.set(
      challengeKey(id),
      seal(keyring, JSON.stringify({ challengeId, input })),
      "EX",
      config.OTP_FLOW_TTL_SECONDS,
    );
    await sms.send(input.mobile, code, challengeId);
    return { sessionId: id, challengeId, ...limits };
  }
  async function challenge(id: string) {
    const envelope = await redis.get(challengeKey(id));
    if (!envelope) throw expired();
    return challengeRecord.parse(JSON.parse(unseal(keyring, envelope)));
  }
  async function verify(id: string, code: string, ip: string, context: CoreCallContext) {
    await quota(`verify-ip:${sha256(ip)}`, config.AUTH_IP_LIMIT, config.AUTH_WINDOW_SECONDS);
    const { input, challengeId } = await challenge(id);
    await quota(
      `verify-mobile:${mobileKey(input.mobile)}`,
      config.OTP_FLOW_MAX_WRONG + config.OTP_FLOW_MAX_SENDS,
      config.OTP_FLOW_TTL_SECONDS,
    );
    if ((await otp.consume(challengeId, code, binding(input.mobile))) !== id) throw expired();
    await redis.del(challengeKey(id));

    const registered = await findAgent(input.mobile);
    const scope =
      input.kind === "new" ? `mobile:${input.mobile}` : `review:${input.sourceReviewId}`;
    let record = await repository.get(scope);
    if (input.kind === "rekyc" && !registered) throw forbidden();
    if (input.kind === "new" && registered && !record) throw forbidden();

    if (!record) {
      let pending: object;
      if (input.kind === "new") {
        pending = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "kind"));
      } else {
        const review = await core.getKycReview(input.sourceReviewId, context);
        if (
          review.agentId !== registered?.id ||
          review.agentMobile !== input.mobile ||
          review.status === "pending"
        )
          throw forbidden();
        pending = {
          sourceReviewId: input.sourceReviewId,
          corrections: correctionsFromReview(review),
        };
      }
      record = await repository.reserve(scope, seal(keyring, JSON.stringify(pending)));
    }
    let app;
    if (record.applicationId) {
      app = await core.getOnboardingApplication(record.applicationId, context);
    } else {
      const data = {
        ...JSON.parse(unseal(keyring, record.pendingEnc!)),
        clientRef: record.clientRef,
      };
      if (input.kind === "rekyc") {
        // Recheck ownership before replaying an interrupted create.
        const review = await core.getKycReview(input.sourceReviewId, context);
        if (
          review.agentId !== registered?.id ||
          review.agentMobile !== input.mobile ||
          review.status === "pending"
        )
          throw forbidden();
        app = await core.createRekycApplication(onboardingCreateRekycSchema.parse(data), context);
      } else {
        app = await core.createOnboardingApplication(onboardingCreateSchema.parse(data), context);
      }
    }
    if (input.kind === "new" && app.panMasked && app.panMasked !== `XXXXXX${input.pan.slice(6)}`)
      throw forbidden();
    if (
      app.mobile !== input.mobile ||
      (input.kind === "rekyc"
        ? app.sourceReviewId !== input.sourceReviewId || app.agentId !== registered?.id
        : !!app.sourceReviewId || (!!registered && registered.id !== app.agentId))
    )
      throw forbidden();
    if (!record.applicationId) await repository.attach(scope, app.applicationId);
    return app;
  }

  return {
    start: (input: ChallengeInput, ip: string) => issue(input, randomUUID(), ip),
    async resend(id: string, ip: string) {
      const { input } = await challenge(id);
      return issue(input, id, ip);
    },
    verify,
    async createToken(applicationId: string, mobile: string) {
      const accessToken = `oa_${randomBytes(32).toString("base64url")}`;
      const expiresAt = Math.floor(now() / 1000) + absoluteSeconds;
      await redis.set(
        tokenKey(accessToken),
        JSON.stringify({ applicationId, mobileKey: mobileKey(mobile), expiresAt }),
        "EX",
        idleSeconds,
      );
      return { accessToken, tokenType: "Bearer" as const, expiresIn: idleSeconds };
    },
    async authorize(authorization?: string) {
      const token = authorization?.match(tokenPattern)?.[1];
      if (!token) throw applicantRequired();
      const raw = await redis.eval(
        touchScript,
        1,
        tokenKey(token),
        Math.floor(now() / 1000),
        idleSeconds,
      );
      if (typeof raw !== "string") throw applicantRequired();
      const applicant = sessionSchema.parse(JSON.parse(raw));
      return { ...applicant, token };
    },
    async revoke(token: string) {
      await redis.del(tokenKey(token));
    },
    mobileKey,
    quota,
    requestQuota: (key: string) => quota(`request-mobile:${key}`, 120, 60),
    async verifiedEmail(applicationId: string) {
      const value = await repository.email(applicationId);
      if (!value) return null;
      const email = unseal(keyring, value);
      // Re-encryption is left to the next verified change so parallel reads stay read-only.
      return email;
    },
    async sendEmail(applicationId: string, mobile: string, email: string) {
      if (!emailSender.available()) throw noDelivery();
      await mobileQuota(mobileKey(mobile));
      const aad = emailBinding(applicationId);
      const {
        code,
        id: challengeId,
        ...limits
      } = await otp.issue(aad, seal(keyring, email.toLowerCase()));
      await emailSender.send(email, code, challengeId, mobile);
      return { challengeId, ...limits };
    },
    async verifyEmail(applicationId: string, challengeId: string, code: string) {
      const value = await otp.consume(challengeId, code, emailBinding(applicationId));
      await repository.setEmail(applicationId, value);
    },
  };
}

export type OnboardingAuth = ReturnType<typeof createOnboardingAuth>;
