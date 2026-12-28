import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";
import {
  CoreProblemError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  type OnboardingApplication,
  onboardingCreateRekycSchema,
  onboardingCreateSchema,
} from "../../core/contract/onboarding.js";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import { createOtpStore, type SmsSender } from "../auth/otp.js";
import { createSmsDeliveryStore, SmsDeliveryError } from "../notifications/sms-delivery.js";
import { sha256 } from "./core.js";
import { correctionsFromReview, stepUnavailable } from "./flow.js";
import type { OnboardingRepository } from "./repository.js";
import { SEED_ONBOARDING_CONFIG_VERSION } from "./default-config.js";
import { entryIdentitySchema, rekycSchema, resumeSchema, startSchema } from "./schemas.js";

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
  resumeSchema.extend({ kind: z.literal("resume") }),
]);
export type ChallengeInput = z.infer<typeof challengeInput>;
const resumeChallengeMessage = "If an application exists, we sent a code to the linked mobile";
const challengeRecord = z.object({ challengeId: z.uuid(), input: challengeInput });
const sessionSchema = z.object({
  mobileKey: z.string(),
  expiresAt: z.number(),
});
const applicationSession = sessionSchema.extend({ applicationId: z.uuid() });
const entrySession = sessionSchema.extend({ entryEnc: z.string() });
const applicantSession = z.union([applicationSession, entrySession]);
export type Applicant = z.infer<typeof applicationSession>;
type EntryIdentity = z.infer<typeof entryIdentitySchema>;
type AgentType = z.infer<typeof onboardingCreateSchema>["agentType"];
type VerifiedEntry =
  | { state: "new"; identity: EntryIdentity }
  | { state: "draft" | "rejected"; application: OnboardingApplication }
  | {
      state: "submitted";
      application?: OnboardingApplication;
      reference: string;
      submittedAt?: string;
    }
  | { state: "registered" };

export interface EmailOtpSender {
  available(): boolean;
  send(email: string, code: string, challengeId: string, mobile: string): Promise<void>;
}

const applicantRequired = (reason: string) =>
  new ApplicationError(401, "APPLICANT_REQUIRED", "An applicant bearer token is required", {
    reason,
  });
export function fakeEmailSender(config: Config, log: () => void): EmailOtpSender {
  const available = () => config.TEST_AUTH_ENABLED || config.NODE_ENV !== "production";
  return {
    available,
    async send() {
      if (!available())
        throw new ApplicationError(503, "NOT_READY", "OTP delivery unavailable", {
          reason: "ONBOARDING_TEST_EMAIL_SENDER_DISABLED",
        });
      log();
    },
  };
}
const forbidden = (reason: string) =>
  new ApplicationError(403, "ONBOARDING_NOT_ELIGIBLE", "This onboarding session is unavailable", {
    reason,
  });
const panInUse = (reason: string) =>
  new ApplicationError(
    403,
    "ONBOARDING_PAN_IN_USE",
    "Onboarding entry details could not be verified.",
    { reason },
  );
const expired = (reason: string) =>
  new ApplicationError(422, "OTP_EXPIRED", "Invalid or expired OTP", { reason });
const noDelivery = () =>
  new ApplicationError(503, "NOT_READY", "OTP delivery unavailable", {
    reason: "ONBOARDING_OTP_DELIVERY_UNAVAILABLE",
  });

function parseResumeIdentifier(value: string): { kind: "mobile" | "pan"; value: string } {
  const normalized = value.trim().toUpperCase();
  if (/^[6-9][0-9]{9}$/.test(normalized)) return { kind: "mobile", value: normalized };
  if (/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalized)) return { kind: "pan", value: normalized };
  throw new ApplicationError(422, "VALIDATION_ERROR", "Enter a 10-digit mobile number or a PAN", {
    reason: "ONBOARDING_ENTRY_IDENTIFIER_INVALID",
  });
}

export function createOnboardingAuth(
  config: Config,
  redis: Redis,
  repository: OnboardingRepository,
  core: CoreClient,
  sms: SmsSender,
  emailSender: EmailOtpSender,
  findAgent: (mobile: string) => Promise<{ id: string } | null>,
  now = Date.now,
  getPublishedConfigVersion?: () => Promise<number>,
) {
  const resolveConfigVersion = async () =>
    getPublishedConfigVersion ? getPublishedConfigVersion() : SEED_ONBOARDING_CONFIG_VERSION;
  const keyring = createKeyring(config);
  const otp = createOtpStore(redis, config);
  const smsDelivery = createSmsDeliveryStore(redis, config.OTP_TTL_SECONDS);
  const identityPepper = (version: Config["IDENTITY_PEPPER_CURRENT_VERSION"]) =>
    config[`IDENTITY_PEPPER_V${version}`];
  const currentPepper = () => identityPepper(config.IDENTITY_PEPPER_CURRENT_VERSION);
  const mobileKey = (mobile: string) =>
    createHmac("sha256", currentPepper()).update(`onboarding-mobile:${mobile}`).digest("hex");
  const panHmac = (pan: string, pepper: string) =>
    createHmac("sha256", pepper).update(`onboarding-pan:${pan.trim().toUpperCase()}`).digest("hex");
  const panHash = (pan: string) => panHmac(pan, currentPepper());
  const panHashes = (pan: string) =>
    (["1", "2"] as const)
      .map((version) => identityPepper(version))
      .filter(Boolean)
      .map((pepper) => panHmac(pan, pepper));
  const resumeIdentifierKey = (kind: "mobile" | "pan", value: string) =>
    createHmac("sha256", currentPepper())
      .update(`onboarding-resume:${kind}:${value}`)
      .digest("hex");
  const challengeKey = (id: string) => `onboarding:challenge:${id}`;
  const tokenKey = (token: string) => `onboarding:token:${sha256(token)}`;
  const binding = (mobile: string) => `onboarding:mobile:${mobileKey(mobile)}`;
  const resumeBinding = (idKey: string) => `onboarding:resume:${idKey}`;
  const emailBinding = (applicationId: string) => `onboarding:email:${applicationId}`;

  async function quota(key: string, max: number, window: number) {
    const count = Number(await redis.eval(quotaScript, 1, `rl:onboarding:${key}`, window));
    if (count > max)
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "ONBOARDING_ENTRY_QUOTA_EXCEEDED",
      });
  }
  async function mobileQuota(key: string) {
    await quota(`mobile:${key}`, config.AUTH_MOBILE_LIMIT, config.AUTH_WINDOW_SECONDS);
  }
  async function findResumeBinding(kind: "mobile" | "pan", value: string) {
    return kind === "mobile"
      ? repository.get(`mobile:${value}`)
      : repository.findByPanHashes(panHashes(value));
  }
  async function lookupAgentByPan(pan: string, context: CoreCallContext) {
    try {
      return await core.lookupAgent({ pan }, context);
    } catch (error) {
      if (error instanceof CoreProblemError && error.status === 404) return null;
      throw error;
    }
  }
  async function openRekycApplication(
    mobile: string,
    registered: { id: string },
    sourceReviewId: string,
    context: CoreCallContext,
    pan?: string,
    lang: "en" | "hi" = "en",
  ) {
    const scope = `review:${sourceReviewId}`;
    let record = await repository.get(scope);
    if (!record) {
      const review = await core.getKycReview(sourceReviewId, context);
      if (
        review.agentId !== registered.id ||
        review.agentMobile !== mobile ||
        review.status === "pending"
      )
        throw forbidden("ONBOARDING_REKYC_ENTRY_STATE_INELIGIBLE");
      const pending = {
        sourceReviewId,
        corrections: correctionsFromReview(review, lang),
      };
      record = await repository.reserve(scope, seal(keyring, JSON.stringify(pending)));
      if (!record) throw forbidden("ONBOARDING_REKYC_ENTRY_RESERVATION_FAILED");
    }
    let app;
    if (record.applicationId) {
      app = await core.getOnboardingApplication(record.applicationId, context);
    } else {
      const data = {
        ...JSON.parse(unseal(keyring, record.pendingEnc!)),
        clientRef: record.clientRef,
      };
      // Recheck ownership before replaying an interrupted create.
      const review = await core.getKycReview(sourceReviewId, context);
      if (
        review.agentId !== registered.id ||
        review.agentMobile !== mobile ||
        review.status === "pending"
      )
        throw forbidden("ONBOARDING_REKYC_REVIEW_STATE_INELIGIBLE");
      app = await core.createRekycApplication(onboardingCreateRekycSchema.parse(data), context);
    }
    if (pan && app.panMasked && app.panMasked !== `XXXXXX${pan.slice(6)}`)
      throw forbidden("ONBOARDING_REKYC_APPLICATION_PAN_MISMATCH");
    if (
      app.mobile !== mobile ||
      app.sourceReviewId !== sourceReviewId ||
      app.agentId !== registered.id
    )
      throw forbidden("ONBOARDING_REKYC_APPLICATION_OWNER_MISMATCH");
    if (!record.applicationId) {
      await repository.attach(scope, app.applicationId, await resolveConfigVersion());
    }
    return app;
  }
  async function issue(input: ChallengeInput, id: string, ip: string, context: CoreCallContext) {
    await quota(`otp-ip:${sha256(ip)}`, config.AUTH_IP_LIMIT, config.AUTH_WINDOW_SECONDS);
    if (input.kind === "resume") {
      const parsed = parseResumeIdentifier(input.identifier);
      const idKey = resumeIdentifierKey(parsed.kind, parsed.value);
      await quota(`resume-id:${idKey}`, config.AUTH_MOBILE_LIMIT, config.AUTH_WINDOW_SECONDS);
      if (!sms.available())
        throw new SmsDeliveryError("PROVIDER_UNAVAILABLE", "ONBOARDING_RESUME_SMS_UNAVAILABLE");
      const record = await findResumeBinding(parsed.kind, parsed.value);
      let targetMobile = record?.scope.startsWith("mobile:")
        ? record.scope.slice("mobile:".length)
        : undefined;
      if (!targetMobile && parsed.kind === "pan") {
        const agent = await lookupAgentByPan(parsed.value, context);
        if (agent) {
          const registered = await findAgent(agent.mobile);
          if (registered && registered.id === agent.agentId) targetMobile = agent.mobile;
        }
      }
      const { id: challengeId, code, ...limits } = await otp.issue(resumeBinding(idKey), id);
      await redis.set(
        challengeKey(id),
        seal(keyring, JSON.stringify({ challengeId, input })),
        "EX",
        config.OTP_FLOW_TTL_SECONDS,
      );
      if (targetMobile) {
        try {
          await sms.send(targetMobile, code, challengeId);
        } catch (error) {
          // A delivery error here would confirm that the resume identifier matched.
          if (!(error instanceof SmsDeliveryError)) throw error;
        }
      }
      return { sessionId: id, challengeId, ...limits, message: resumeChallengeMessage };
    }
    await mobileQuota(mobileKey(input.mobile));
    if (!sms.available())
      throw new SmsDeliveryError("PROVIDER_UNAVAILABLE", "ONBOARDING_ENTRY_SMS_UNAVAILABLE");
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
    if (!envelope) throw expired("ONBOARDING_OTP_CHALLENGE_MISSING");
    return challengeRecord.parse(JSON.parse(unseal(keyring, envelope)));
  }
  async function entryBinding(identity: EntryIdentity, context: CoreCallContext) {
    const scope = `mobile:${identity.mobile}`;
    const [record, byPan, agent] = await Promise.all([
      repository.get(scope),
      repository.findByPanHashes(panHashes(identity.pan)),
      lookupAgentByPan(identity.pan, context),
    ]);
    if ((byPan && byPan.scope !== scope) || (agent && agent.mobile !== identity.mobile)) {
      throw panInUse("ONBOARDING_ENTRY_PAN_OWNERSHIP_CONFLICT");
    }
    if (record?.panHash && !panHashes(identity.pan).includes(record.panHash))
      throw forbidden("ONBOARDING_ENTRY_RESERVED_PAN_MISMATCH");
    return { scope, record, agent };
  }

  async function openApplication(
    record: NonNullable<Awaited<ReturnType<OnboardingRepository["get"]>>>,
    identity: EntryIdentity,
    context: CoreCallContext,
  ) {
    if (record.panHash && !panHashes(identity.pan).includes(record.panHash))
      throw forbidden("ONBOARDING_OPEN_APPLICATION_PAN_MISMATCH");
    let app: OnboardingApplication;
    if (record.applicationId) {
      app = await core.getOnboardingApplication(record.applicationId, context);
    } else {
      const data = onboardingCreateSchema.parse({
        ...JSON.parse(unseal(keyring, record.pendingEnc!)),
        clientRef: record.clientRef,
      });
      if (data.mobile !== identity.mobile || data.pan !== identity.pan)
        throw forbidden("ONBOARDING_OPEN_APPLICATION_ENTRY_MISMATCH");
      app = await core.createOnboardingApplication(data, context);
    }
    if (
      app.mobile !== identity.mobile ||
      app.sourceReviewId ||
      (app.panMasked && app.panMasked !== `XXXXXX${identity.pan.slice(6)}`)
    )
      throw forbidden("ONBOARDING_OPEN_APPLICATION_CORE_IDENTITY_MISMATCH");
    if (!record.applicationId) {
      await repository.attach(record.scope, app.applicationId, await resolveConfigVersion());
    }
    return app;
  }

  async function resolveEntry(
    identity: EntryIdentity,
    context: CoreCallContext,
    lang: "en" | "hi" = identity.locale,
  ): Promise<VerifiedEntry> {
    const { record, agent } = await entryBinding(identity, context);
    const registered = await findAgent(identity.mobile);
    if (registered && agent && registered.id !== agent.agentId)
      throw forbidden("ONBOARDING_RESUME_ENTRY_AGENT_MISMATCH");
    if (!record && !agent && !registered) return { state: "new", identity };
    const application = record && (await openApplication(record, identity, context));
    const owner = registered?.id ?? agent?.agentId ?? application?.agentId;
    if (!owner || (application && application.agentId !== owner))
      throw forbidden("ONBOARDING_RESUME_ENTRY_OWNER_UNUSABLE");
    if (application?.status === "draft") return { state: "draft", application };
    const {
      items: [latest],
    } = await core.listKycReviews({ agentMobile: identity.mobile, limit: 1 }, context);
    if (latest) {
      if (
        latest.agentId !== owner ||
        latest.agentMobile !== identity.mobile ||
        (!record && !agent && !!latest.agentPanMasked) ||
        (latest.agentPanMasked && latest.agentPanMasked !== `XXXXXX${identity.pan.slice(6)}`)
      )
        throw forbidden("ONBOARDING_RESUME_ENTRY_REVIEW_IDENTITY_MISMATCH");
      if (latest.status === "rejected") {
        return {
          state: "rejected",
          application: await openRekycApplication(
            identity.mobile,
            { id: owner },
            latest.reviewId,
            context,
            identity.pan,
            lang,
          ),
        };
      }
      if (latest.status === "pending") {
        const submitted = application?.reviewId === latest.reviewId ? application : undefined;
        return {
          state: "submitted",
          application: submitted,
          reference: submitted?.applicationId ?? latest.reviewId,
          submittedAt: latest.submittedAt,
        };
      }
    }
    if (registered || agent?.status === "active" || application?.reviewStatus === "approved") {
      return { state: "registered" };
    }
    if (application?.status === "submitted") {
      return {
        state: "submitted",
        application,
        reference: application.applicationId,
      };
    }
    throw stepUnavailable("ONBOARDING_RESUME_ENTRY_STATE_UNAVAILABLE");
  }

  async function createApplication(
    entryEnc: string,
    agentType: AgentType,
    context: CoreCallContext,
  ) {
    const identity = entryIdentitySchema.parse(JSON.parse(unseal(keyring, entryEnc)));
    const { scope, record, agent } = await entryBinding(identity, context);
    if (!record && (agent || (await findAgent(identity.mobile))))
      throw stepUnavailable("ONBOARDING_START_ENTRY_ALREADY_REGISTERED");
    const reservation =
      record ??
      (await repository.reserve(
        scope,
        seal(keyring, JSON.stringify({ ...identity, agentType })),
        panHash(identity.pan),
      ));
    if (!reservation) throw panInUse("ONBOARDING_ENTRY_PAN_RESERVATION_FAILED");
    const app = await openApplication(reservation, identity, context);
    if (app.status !== "draft") throw stepUnavailable("ONBOARDING_START_APPLICATION_NOT_DRAFT");
    return app;
  }

  const legacyResult = (application: OnboardingApplication): VerifiedEntry => ({
    state: application.sourceReviewId ? "rejected" : "draft",
    application,
  });

  async function verify(
    id: string,
    code: string,
    ip: string,
    context: CoreCallContext,
    lang: "en" | "hi" = "en",
  ): Promise<VerifiedEntry> {
    await quota(`verify-ip:${sha256(ip)}`, config.AUTH_IP_LIMIT, config.AUTH_WINDOW_SECONDS);
    const { input, challengeId } = await challenge(id);
    if (input.kind === "resume") {
      const parsed = parseResumeIdentifier(input.identifier);
      const idKey = resumeIdentifierKey(parsed.kind, parsed.value);
      await quota(
        `verify-resume:${idKey}`,
        config.OTP_FLOW_MAX_WRONG + config.OTP_FLOW_MAX_SENDS,
        config.OTP_FLOW_TTL_SECONDS,
      );
      if ((await otp.consume(challengeId, code, resumeBinding(idKey))) !== id)
        throw expired("ONBOARDING_RESUME_OTP_PAYLOAD_MISMATCH");
      await redis.del(challengeKey(id));

      const record = await findResumeBinding(parsed.kind, parsed.value);
      if (record) {
        if (!record.scope.startsWith("mobile:"))
          throw forbidden("ONBOARDING_RESUME_BINDING_SCOPE_INVALID");
        const mobile = record.scope.slice("mobile:".length);
        const registered = await findAgent(mobile);
        if (registered && parsed.kind === "pan") {
          const page = await core.listKycReviews({ agentPan: parsed.value, limit: 1 }, context);
          const latest = page.items[0];
          if (latest?.status === "rejected") {
            if (
              latest.agentId !== registered.id ||
              latest.agentMobile !== mobile ||
              (latest.agentPanMasked && latest.agentPanMasked !== `XXXXXX${parsed.value.slice(6)}`)
            )
              throw forbidden("ONBOARDING_RESUME_BOUND_REVIEW_IDENTITY_MISMATCH");
            return legacyResult(
              await openRekycApplication(
                mobile,
                registered,
                latest.reviewId,
                context,
                parsed.value,
                lang,
              ),
            );
          }
        }
        let app;
        if (record.applicationId) {
          app = await core.getOnboardingApplication(record.applicationId, context);
        } else {
          const data = {
            ...JSON.parse(unseal(keyring, record.pendingEnc!)),
            clientRef: record.clientRef,
          };
          app = await core.createOnboardingApplication(onboardingCreateSchema.parse(data), context);
        }
        if (
          parsed.kind === "pan" &&
          app.panMasked &&
          app.panMasked !== `XXXXXX${parsed.value.slice(6)}`
        )
          throw forbidden("ONBOARDING_RESUME_APPLICATION_PAN_MISMATCH");
        if (
          app.mobile !== mobile ||
          !!app.sourceReviewId ||
          (!!registered && registered.id !== app.agentId)
        )
          throw forbidden("ONBOARDING_RESUME_APPLICATION_OWNER_MISMATCH");
        if (!record.applicationId) {
          await repository.attach(record.scope, app.applicationId, await resolveConfigVersion());
        }
        return legacyResult(app);
      }

      if (parsed.kind !== "pan") throw forbidden("ONBOARDING_RESUME_UNBOUND_NON_PAN");
      const agent = await lookupAgentByPan(parsed.value, context);
      if (!agent) throw forbidden("ONBOARDING_RESUME_PAN_AGENT_MISSING");
      if (agent.panMasked && agent.panMasked !== `XXXXXX${parsed.value.slice(6)}`)
        throw forbidden("ONBOARDING_RESUME_PAN_AGENT_MISMATCH");
      const registered = await findAgent(agent.mobile);
      if (!registered || registered.id !== agent.agentId)
        throw forbidden("ONBOARDING_RESUME_PAN_AGENT_REGISTRATION_MISMATCH");
      const page = await core.listKycReviews({ agentPan: parsed.value, limit: 1 }, context);
      const latest = page.items[0];
      if (!latest) throw stepUnavailable("ONBOARDING_RESUME_PAN_REVIEW_MISSING");
      if (
        latest.agentId !== registered.id ||
        latest.agentMobile !== agent.mobile ||
        (latest.agentPanMasked && latest.agentPanMasked !== `XXXXXX${parsed.value.slice(6)}`)
      )
        throw forbidden("ONBOARDING_RESUME_PAN_REVIEW_IDENTITY_MISMATCH");
      if (latest.status !== "rejected")
        throw stepUnavailable("ONBOARDING_RESUME_PAN_REVIEW_NOT_REJECTED");
      return legacyResult(
        await openRekycApplication(
          agent.mobile,
          registered,
          latest.reviewId,
          context,
          parsed.value,
          lang,
        ),
      );
    }

    await quota(
      `verify-mobile:${mobileKey(input.mobile)}`,
      config.OTP_FLOW_MAX_WRONG + config.OTP_FLOW_MAX_SENDS,
      config.OTP_FLOW_TTL_SECONDS,
    );
    if ((await otp.consume(challengeId, code, binding(input.mobile))) !== id)
      throw expired("ONBOARDING_ENTRY_OTP_PAYLOAD_MISMATCH");
    await redis.del(challengeKey(id));

    if (input.kind === "rekyc") {
      const registered = await findAgent(input.mobile);
      if (!registered) throw forbidden("ONBOARDING_VERIFY_REKYC_REGISTRATION_MISSING");
      let sourceReviewId = input.sourceReviewId;
      if (!sourceReviewId) {
        const page = await core.listKycReviews({ agentMobile: input.mobile, limit: 1 }, context);
        const latest = page.items[0];
        if (!latest) throw stepUnavailable("ONBOARDING_VERIFY_REKYC_MOBILE_REVIEW_MISSING");
        if (latest.agentId !== registered.id || latest.agentMobile !== input.mobile)
          throw forbidden("ONBOARDING_VERIFY_REKYC_REVIEW_IDENTITY_MISMATCH");
        if (latest.status !== "rejected")
          throw stepUnavailable("ONBOARDING_VERIFY_REKYC_MOBILE_REVIEW_NOT_REJECTED");
        sourceReviewId = latest.reviewId;
      }
      return legacyResult(
        await openRekycApplication(
          input.mobile,
          registered,
          sourceReviewId,
          context,
          undefined,
          lang,
        ),
      );
    }

    const { mobile, pan, locale } = input;
    return resolveEntry({ mobile, pan, locale }, context, lang);
  }

  async function issueToken(
    mobile: string,
    scope: { applicationId: string } | { entryEnc: string },
  ) {
    const accessToken = `oa_${randomBytes(32).toString("base64url")}`;
    const expiresAt = Math.floor(now() / 1000) + absoluteSeconds;
    await redis.set(
      tokenKey(accessToken),
      JSON.stringify({ ...scope, mobileKey: mobileKey(mobile), expiresAt }),
      "EX",
      idleSeconds,
    );
    return { accessToken, tokenType: "Bearer" as const, expiresIn: idleSeconds };
  }

  return {
    start: (input: ChallengeInput, ip: string, context: CoreCallContext) =>
      issue(input, randomUUID(), ip, context),
    async resend(id: string, ip: string, context: CoreCallContext) {
      const { input } = await challenge(id);
      return issue(input, id, ip, context);
    },
    async delivery(id: string, ip: string) {
      await quota(`delivery-ip:${sha256(ip)}`, config.AUTH_IP_LIMIT, 60);
      const { challengeId, input } = await challenge(id);
      await quota(`delivery-session:${id}`, 30, 60);
      // Resume accepts an unverified mobile or PAN and must not reveal a match.
      if (input.kind === "resume") return { status: "queued" as const };
      const status = await smsDelivery.get(challengeId);
      if (status) return status;
      if (!(await redis.exists(`otp:${challengeId}`)))
        throw expired("ONBOARDING_OTP_DELIVERY_STATUS_EXPIRED");
      return { status: "queued" as const };
    },
    verify,
    createApplication,
    createToken: (applicationId: string, mobile: string) => issueToken(mobile, { applicationId }),
    createEntryToken: (identity: EntryIdentity) =>
      issueToken(identity.mobile, { entryEnc: seal(keyring, JSON.stringify(identity)) }),
    async authorize(authorization?: string) {
      const token = authorization?.match(tokenPattern)?.[1];
      if (!token) throw applicantRequired("ONBOARDING_APPLICANT_HEADER_INVALID");
      const raw = await redis.eval(
        touchScript,
        1,
        tokenKey(token),
        Math.floor(now() / 1000),
        idleSeconds,
      );
      if (typeof raw !== "string") throw applicantRequired("ONBOARDING_APPLICANT_SESSION_MISSING");
      const applicant = applicantSession.parse(JSON.parse(raw));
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
