import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  networkConsentInputSchema,
  networkConsentSchema,
  networkHistoryQuerySchema,
  networkHistorySchema,
  networkIdSchema,
  networkLookupSchema,
  networkMembersQuerySchema,
  networkMembersSchema,
  networkQuoteRequestSchema,
  networkQuoteSchema,
  networkRecipientSchema,
  networkTransferRequestSchema,
  networkTransferSchema,
} from "../../core/contract/network.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog, standaloneTransactions } from "../../platform/db-schema.js";
import {
  ApplicationError,
  logRequestFailure,
  moneyProblemSchema,
  problemSchema,
} from "../../platform/errors.js";
import {
  createIdempotencyStore,
  normalizeIdempotencyKey,
  requestHash,
} from "../../platform/idempotency.js";
import {
  outcomeMessage,
  selectMessageLanguage,
  userMessage,
} from "../../platform/messages/index.js";
import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";
import { assertServiceEnabled, type ServiceCatalogueStore } from "../../platform/service-access.js";
import type { Session } from "../../platform/session.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import { createOtpStore, type SmsSender } from "../auth/otp.js";
import { createSmsDeliveryStore, smsDeliverySchema } from "../notifications/sms-delivery.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  413: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const networkTransferResponseSchema = networkTransferSchema.extend({
  message: z.string().optional(),
});
const coreMessages = new Map([
  ["NETWORK_NOT_DIRECT_MEMBER", "Agent is not a direct member"],
  ["NETWORK_REVERSAL_NOT_CONSENTED", "Member has not accepted reversal consent"],
  ["NETWORK_NOT_SENDER", "This account cannot send network transfers"],
  ["NETWORK_RECIPIENT_NOT_FOUND", "Recipient not found"],
  ["NETWORK_RECIPIENT_INACTIVE", "This agent is inactive"],
  ["NETWORK_NOT_CONSENTED", "This agent has not accepted network credit consent"],
  ["NETWORK_LIMIT_EXCEEDED", "Enter an amount within your transfer limit"],
  ["NETWORK_TRANSFER_NOT_FOUND", "Transfer not found"],
  ["NETWORK_CONSENT_CHANGED", "Review the current network credit consent terms"],
  ["QUOTE_INVALID", "Review a fresh quote before sending"],
  ["IDEMPOTENCY_CONFLICT", "Transfer details changed"],
]);
const tpin = z
  .string()
  .regex(/^\d{6}$/, "FIELD_ENTER_TPIN")
  .optional();
const consentScope = networkConsentInputSchema.omit({ accepted: true });
const consentAnswer = networkConsentInputSchema.extend({
  otp: z
    .strictObject({
      challengeId: z.uuid({ error: "FIELD_OTP_CHALLENGE" }),
      code: z.string().regex(/^\d{6}$/, "FIELD_SMS_OTP"),
    })
    .optional(),
});
const pendingReversal = z.object({
  status: z.literal("pending"),
  message: z.string(),
  requestId: z.string(),
});
const reversalOperation = "network.reversal.requested";
const idempotencyHeaders = z.object({ "idempotency-key": z.uuid() }).passthrough();
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

async function coreNetworkCall<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (message && error.code === "IDEMPOTENCY_CONFLICT")
        throw new ApplicationError(error.status, "IDEMPOTENCY_CONFLICT", message, {
          reason: "CORE_NETWORK_IDEMPOTENCY_CONFLICT",
        });
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "NETWORK_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
        reason: "NETWORK_CORE_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
        reason: "CORE_NETWORK_CALL_UNAVAILABLE",
      });
    throw error;
  }
}

export async function registerNetworkRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "listNetworkMembers"
      | "lookupNetworkRecipient"
      | "quoteNetworkTransfer"
      | "createNetworkTransfer"
      | "createNetworkReversal"
      | "findNetworkTransfer"
      | "listNetworkTransfers"
      | "getNetworkTransfer"
      | "getNetworkConsent"
      | "setNetworkConsent"
      | "setNetworkReversalConsent"
    >;
    database: Database;
    redis: Redis;
    config: Config;
    smsSender: SmsSender;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    events?: { scheduleStandaloneCheck?(id: string, attempt: number): Promise<void> };
    serviceCatalogue?: ServiceCatalogueStore;
  },
) {
  const { core, database, redis, config, factors } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(factors.current, factors.currentFor);
  const sessions = new WeakMap<FastifyRequest, Session>();
  const mobiles = new WeakMap<FastifyRequest, string>();
  const otp = createOtpStore(redis, config);
  const delivery = createSmsDeliveryStore(redis, config.OTP_TTL_SECONDS);
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS, app.log);
  const submitMoney = createMoneySubmitter(database, redis, config, app.log);
  const session = (r: FastifyRequest) => sessions.get(r)!;
  const agentId = (r: FastifyRequest) => session(r).agentId;
  const audit = (r: FastifyRequest, action: string, target?: string) => ({
    actorId: agentId(r),
    action,
    requestId: r.id,
    target,
  });

  const present = (r: FastifyRequest, transfer: z.infer<typeof networkTransferSchema>) => ({
    ...transfer,
    message:
      transfer.reason === "NETWORK_MEMBER_BALANCE_INSUFFICIENT"
        ? userMessage(transfer.reason, selectMessageLanguage(r.headers["accept-language"]))
        : outcomeMessage(
            transfer.kind === "reversal" ? "network_reversal" : "network",
            transfer.status,
            r.headers["accept-language"],
            transfer.reason,
          ),
  });
  const otpBinding = (r: FastifyRequest) =>
    `network:reversal-consent:${agentId(r)}:${session(r).generation}`;
  const otpOwnerKey = (id: string) => `network:consent:otp-owner:${id}`;
  async function consentProof(r: FastifyRequest, scope: z.infer<typeof consentScope>) {
    const current = await coreNetworkCall(() => core.getNetworkConsent(agentId(r), context(r)));
    if (
      current.managerId !== scope.managerId.toLowerCase() ||
      current.reversal.termsVersion !== scope.termsVersion
    )
      throw new ApplicationError(
        409,
        "NETWORK_CONSENT_CHANGED",
        "Review the current reversal consent terms",
        {
          reason: "NETWORK_CONSENT_OTP_SCOPE_CHANGED",
        },
      );
    return requestHash({
      managerId: current.managerId,
      termsVersion: current.reversal.termsVersion,
      updatedAt: current.reversal.updatedAt,
      mobile: mobiles.get(r),
    });
  }

  const historyOperations = new Set([
    "listNetworkTransfers",
    "getNetworkTransfer",
    "getNetworkReversal",
    "findNetworkReversal",
  ]);
  const idempotentOperations = new Set(["createNetworkTransfer", "createNetworkReversal"]);
  api.addHook("preValidation", async (r, reply) => {
    const { session, profile, identity } = await currentFor(r, true);
    if (identity?.mobile) mobiles.set(r, identity.mobile);
    const operation = r.routeOptions.schema?.operationId;
    if (!operation || !historyOperations.has(operation)) {
      const rawKey = r.headers["idempotency-key"];
      await assertServiceEnabled("NETWORK_SERVICE_DISABLED", {
        serviceCode: "network",
        agentId: session.agentId,
        catalogue: deps.serviceCatalogue,
        entitlements: profile.entitlements,
        idempotency:
          operation && idempotentOperations.has(operation) && typeof rawKey === "string"
            ? { idem, key: rawKey }
            : undefined,
      });
    }
    const { networkBucket = "read", networkSender } = r.routeOptions.config as {
      networkBucket?: "lookup" | "quote" | "create" | "consent";
      networkSender?: boolean;
    };
    if (networkSender && profile.role !== "distributor")
      throw new ApplicationError(
        403,
        "NETWORK_NOT_SENDER",
        "This account cannot send network transfers",
        { reason: "NETWORK_SENDER_ROLE_REQUIRED" },
      );
    if ((networkBucket === "create" || networkBucket === "consent") && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        reason: "NETWORK_ACCOUNT_SETUP_INCOMPLETE",
        required: profile.required,
      });
    const limit = {
      read: 120,
      lookup: 15,
      quote: 30,
      create: config.MONEY_AGENT_LIMIT,
      consent: 10,
    }[networkBucket];
    const key = `rl:network:${networkBucket}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        key,
      ),
    );
    if (count > limit) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "NETWORK_ROUTE_QUOTA_EXCEEDED",
      });
    }
    sessions.set(r, session);
  });

  api.post(
    "/members/search",
    {
      bodyLimit: 1024,
      config: { networkSender: true },
      schema: {
        operationId: "listNetworkMembers",
        body: networkMembersQuerySchema,
        response: { 200: networkMembersSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.listNetworkMembers(agentId(r), r.body, context(r))),
  );

  api.post(
    "/lookup",
    {
      bodyLimit: 1024,
      config: { networkBucket: "lookup", networkSender: true },
      schema: {
        operationId: "lookupNetworkRecipient",
        body: networkLookupSchema,
        response: { 200: networkRecipientSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.lookupNetworkRecipient(agentId(r), r.body, context(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 1024,
      config: { networkBucket: "quote", networkSender: true },
      schema: {
        operationId: "quoteNetworkTransfer",
        body: networkQuoteRequestSchema,
        response: { 200: networkQuoteSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.quoteNetworkTransfer(agentId(r), r.body, context(r))),
  );

  api.get(
    "/transfers",
    {
      schema: {
        operationId: "listNetworkTransfers",
        querystring: networkHistoryQuerySchema,
        response: { 200: networkHistorySchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.listNetworkTransfers(agentId(r), r.query, context(r))),
  );

  api.get(
    "/transfers/:id",
    {
      schema: {
        operationId: "getNetworkTransfer",
        params: networkIdSchema,
        response: { 200: networkTransferResponseSchema, ...errors },
      },
    },
    async (r) => {
      const transfer = await coreNetworkCall(() =>
        core.getNetworkTransfer(agentId(r), r.params.id, context(r)),
      );
      return present(r, transfer);
    },
  );

  api.get(
    "/reversals/:id",
    {
      schema: {
        operationId: "getNetworkReversal",
        params: networkIdSchema,
        response: { 200: networkTransferResponseSchema, ...errors },
      },
    },
    async (r) => {
      const transfer = await coreNetworkCall(() =>
        core.getNetworkTransfer(agentId(r), r.params.id, context(r)),
      );
      if (transfer.kind !== "reversal")
        throw new ApplicationError(404, "NETWORK_TRANSFER_NOT_FOUND", "Reversal not found", {
          reason: "NETWORK_REVERSAL_STATUS_KIND_MISMATCH",
        });
      return present(r, transfer);
    },
  );

  api.get(
    "/reversals/by-key/:key",
    {
      config: { networkSender: true },
      schema: {
        operationId: "findNetworkReversal",
        params: z.object({ key: z.uuid() }),
        response: {
          200: z.object({
            transfer: networkTransferResponseSchema.nullable(),
            failed: z.object({ message: z.string(), requestId: z.string() }).optional(),
          }),
          ...errors,
        },
      },
    },
    async (r) => {
      const row = await idem.find(agentId(r), normalizeIdempotencyKey(r.params.key));
      if (row?.operation !== reversalOperation || !row.resourceId) return { transfer: null };
      const clientRef = row.resourceId;
      const transfer = await coreNetworkCall(() =>
        core.findNetworkTransfer(agentId(r), clientRef, context(r)),
      );
      if (transfer?.kind === "reversal") return { transfer: present(r, transfer) };
      const [status] = await database.db
        .select({
          status: standaloneTransactions.status,
          reason: standaloneTransactions.reasonCode,
        })
        .from(standaloneTransactions)
        .where(
          and(
            eq(standaloneTransactions.id, clientRef),
            eq(standaloneTransactions.agentId, agentId(r)),
          ),
        )
        .limit(1);
      if (status?.status !== "failed") return { transfer: null };
      return {
        transfer: null,
        failed: {
          message: outcomeMessage(
            "network_reversal",
            "failed",
            r.headers["accept-language"],
            status.reason,
          )!,
          requestId: r.id,
        },
      };
    },
  );

  api.get(
    "/consent",
    {
      schema: {
        operationId: "getNetworkConsent",
        response: { 200: networkConsentSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.getNetworkConsent(agentId(r), context(r))),
  );

  api.put(
    "/consent",
    {
      bodyLimit: 1024,
      config: { networkBucket: "consent" },
      schema: {
        operationId: "setNetworkConsent",
        body: networkConsentInputSchema,
        response: { 200: networkConsentSchema, ...errors },
      },
    },
    async (r) => {
      await database.db.insert(auditLog).values({
        ...audit(r, "network.consent.requested", r.body.managerId),
        meta: { accepted: r.body.accepted, termsVersion: r.body.termsVersion },
      });
      return coreNetworkCall(() => core.setNetworkConsent(agentId(r), r.body, context(r)));
    },
  );

  api.post(
    "/consent/otp",
    {
      config: { networkBucket: "consent" },
      bodyLimit: 1024,
      schema: {
        operationId: "issueNetworkConsentOtp",
        body: consentScope,
        response: {
          200: z.object({
            challengeId: z.uuid(),
            expiresIn: z.number().int().positive(),
            resendIn: z.number().int().positive().nullable(),
            sendsLeft: z.number().int().nonnegative(),
          }),
          ...errors,
        },
      },
    },
    async (r) => {
      const proof = await consentProof(r, r.body);
      const mobile = mobiles.get(r);
      if (!mobile || !deps.smsSender.available())
        throw new ApplicationError(503, "PROVIDER_UNAVAILABLE", "SMS unavailable", {
          reason: "NETWORK_CONSENT_OTP_SMS_UNAVAILABLE",
        });
      const binding = otpBinding(r);
      const { id, code, ...timing } = await otp.issue(binding, proof);
      await redis.set(otpOwnerKey(id), binding, "EX", timing.expiresIn);
      await deps.smsSender.send(mobile, code, id);
      return { challengeId: id, ...timing };
    },
  );

  api.get(
    "/consent/otp/:id/delivery",
    {
      schema: {
        operationId: "getNetworkConsentOtpDelivery",
        params: networkIdSchema,
        response: { 200: smsDeliverySchema, ...errors },
      },
    },
    async (r) => {
      const id = r.params.id;
      const owned = (await redis.get(otpOwnerKey(id))) === otpBinding(r);
      const status = owned
        ? await delivery.get(id, selectMessageLanguage(r.headers["accept-language"]))
        : null;
      if (!status)
        throw new ApplicationError(404, "OTP_EXPIRED", "This OTP challenge is unavailable", {
          reason: "NETWORK_CONSENT_OTP_DELIVERY_NOT_VISIBLE",
        });
      return status;
    },
  );

  api.post(
    "/consent",
    {
      bodyLimit: 1024,
      config: { networkBucket: "consent" },
      schema: {
        operationId: "setNetworkReversalConsent",
        body: consentAnswer,
        response: { 200: networkConsentSchema, ...errors },
      },
    },
    async (r) => {
      const { otp: answer, ...consent } = r.body;
      if (consent.accepted) {
        if (!answer)
          throw new ApplicationError(422, "NETWORK_REVERSAL_OTP_REQUIRED", "Verify the SMS OTP", {
            reason: "NETWORK_CONSENT_OTP_ANSWER_MISSING",
            fieldErrors: { "otp.code": "FIELD_SMS_OTP" },
          });
        const expected = await consentProof(r, consent);
        let proof;
        try {
          proof = await otp.consume(answer.challengeId, answer.code, otpBinding(r));
        } catch (error) {
          if (error instanceof ApplicationError && error.code === "OTP_INVALID")
            throw new ApplicationError(error.status, error.code, error.message, {
              ...error.extras,
              reason: "NETWORK_CONSENT_OTP_ANSWER_REJECTED",
              fieldErrors: { "otp.code": "FIELD_SMS_OTP" },
            });
          throw error;
        }
        if (proof !== expected)
          throw new ApplicationError(422, "OTP_INVALID", "Invalid OTP", {
            reason: "NETWORK_CONSENT_OTP_SCOPE_MISMATCH",
            attemptsLeft: 0,
            fieldErrors: { "otp.code": "FIELD_SMS_OTP" },
          });
      }
      await database.db.insert(auditLog).values({
        ...audit(r, "network.reversal_consent.requested", consent.managerId),
        meta: { accepted: consent.accepted, termsVersion: consent.termsVersion },
      });
      return coreNetworkCall(() => core.setNetworkReversalConsent(agentId(r), consent, context(r)));
    },
  );

  for (const reversal of [false, true]) {
    api.post(
      reversal ? "/reversals" : "/transfers",
      {
        config: { networkBucket: "create", networkSender: true },
        bodyLimit: 4096,
        schema: {
          operationId: reversal ? "createNetworkReversal" : "createNetworkTransfer",
          headers: idempotencyHeaders,
          body: reversal
            ? networkTransferRequestSchema.extend({
                tpin,
                remarks: z
                  .string()
                  .trim()
                  .regex(/^[A-Za-z0-9 ]{0,30}$/, "FIELD_NETWORK_REVERSAL_REMARKS")
                  .optional(),
              })
            : networkTransferRequestSchema.extend({ tpin }),
          response: {
            200: networkTransferResponseSchema,
            201: networkTransferResponseSchema,
            ...(reversal && { 202: pendingReversal }),
            ...errors,
            500: moneyProblemSchema,
          },
        },
      },
      async (r, reply) => {
        const id = agentId(r);
        const key = normalizeIdempotencyKey(r.headers["idempotency-key"]);
        const { tpin, ...transfer } = r.body;
        await factors.verifyTpin(session(r), tpin, { requestId: r.id, ip: r.ip }, key);
        const operation = reversal ? reversalOperation : "network.transfer.requested";
        try {
          return await submitMoney({
            agentId: id,
            key,
            operation,
            input: transfer,
            audit: (clientRef) => ({
              ...audit(r, operation, clientRef),
              meta: { total: transfer.expectedTotal },
            }),
            reply,
            schema: networkTransferResponseSchema,
            present: (resource) => present(r, resource),
            conflictMessage: "Transfer details changed",
            reconcile: {
              service: "network",
              scheduleCheck: deps.events?.scheduleStandaloneCheck,
            },
            submit: async (clientRef) => {
              const result = await coreNetworkCall(() =>
                callMoneySubmit(() =>
                  reversal
                    ? core.createNetworkReversal(id, { ...transfer, clientRef }, context(r))
                    : core.createNetworkTransfer(id, { ...transfer, clientRef }, context(r)),
                ),
              );
              return { resource: result.transfer, replayed: result.replayed };
            },
          });
        } catch (error) {
          if (reversal && error instanceof ApplicationError && error.code === "OUTCOME_UNKNOWN") {
            logRequestFailure(r, error, error);
            return reply.code(202).send({
              status: "pending",
              message: userMessage(
                "NETWORK_REVERSAL_PENDING",
                selectMessageLanguage(r.headers["accept-language"]),
              ),
              requestId: r.id,
            });
          }
          throw error;
        }
      },
    );
  }
}
