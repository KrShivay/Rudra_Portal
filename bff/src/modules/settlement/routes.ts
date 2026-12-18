import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import type { SettlementLimits } from "../../config.js";
import type { CoreClient } from "../../core/contract/client.js";
import { coreOperations } from "../../core/contract/paths.js";
import {
  settlementCheckAccountSchema,
  settlementManualAccountSchema,
} from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import {
  auditLog,
  entitlements,
  settlementAccounts,
  settlementSlips,
} from "../../platform/db-schema.js";
import { selectMessageLanguage, userMessage } from "../../platform/messages/index.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import {
  createIdempotencyStore,
  normalizeIdempotencyKey,
  requestHash,
} from "../../platform/idempotency.js";
import { seal, unseal } from "../../platform/sealed.js";
import type { Session } from "../../platform/session.js";
import { createOtpStore, type SmsSender } from "../auth/otp.js";
import { registerSlipUpload, sealedSlip } from "../credit/slip-upload.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import {
  dailySettlementUsage,
  readySettlementAccount,
  settlementAccountNotReadyProblem,
  settlementAccountView,
  settlementCoreCall,
  storedSettlementAccounts,
} from "./accounts.js";
import { checkSettlementAmount, settlementQuoteBody, type SettlementQuotes } from "./quotes.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: settlementAccountNotReadyProblem,
  413: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

export async function registerSettlementRoutes(
  app: FastifyInstance,
  deps: {
    core: CoreClient;
    quotes: SettlementQuotes;
    database: Database;
    redis: Redis;
    config: Config;
    limits: SettlementLimits;
    smsSender: SmsSender;
    keyring: Parameters<typeof seal>[0] & Parameters<typeof unseal>[0];
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
  },
) {
  const { core, database, redis, keyring, limits } = deps;
  const idem = createIdempotencyStore(database, redis, deps.config.IDEMPOTENCY_LOCK_MS, app.log);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  const sessions = new WeakMap<FastifyRequest, Session>();
  const mobiles = new WeakMap<FastifyRequest, string>();
  const otp = createOtpStore(redis, deps.config);
  api.addHook("preValidation", async (request, reply) => {
    const { session, identity } = await currentFor(request, true);
    const [row] = await database.db
      .select({ enabled: entitlements.enabled })
      .from(entitlements)
      .where(
        and(eq(entitlements.agentId, session.agentId), eq(entitlements.serviceCode, "settlement")),
      )
      .limit(1);
    if (!row?.enabled)
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", {
        reason: "SETTLEMENT_SERVICE_DISABLED",
      });
    sessions.set(request, session);
    if (identity?.mobile) mobiles.set(request, identity.mobile);
    const { bucket, max } = (
      request.routeOptions.config as { limit?: { bucket: string; max: number } }
    ).limit ?? {
      bucket: "general",
      max: 120,
    };
    const key = `rl:settlement:${bucket}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        60,
      ),
    );
    if (count > max) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "SETTLEMENT_ROUTE_QUOTA_EXCEEDED",
      });
    }
  });

  api.get(
    "/accounts",
    {
      schema: {
        operationId: "listSettlementAccounts",
        response: {
          200: z.object({
            items: z.array(settlementAccountView),
            limits: z.object({
              minPaise: z.number().int().positive(),
              impsMaxPaise: z.number().int().positive(),
              neftMaxPaise: z.number().int().positive(),
              dailyMaxPaise: z.number().int().positive(),
              dailyUsedPaise: z.number().int().nonnegative(),
              maxAccounts: z.literal(3),
              payoutWaitHours: z.number().int().nonnegative(),
            }),
          }),
          ...errors,
        },
      },
    },
    async (r) => {
      const { agentId } = sessions.get(r)!;
      const [{ items }, dailyUsedPaise] = await Promise.all([
        settlementCoreCall(() => core.listSettlementAccounts(agentId, context(r))),
        dailySettlementUsage(database.db, agentId),
      ]);
      const stored = items.length
        ? await storedSettlementAccounts(
            database.db,
            agentId,
            items.map(({ id }) => id),
          )
        : [];
      const numbers = new Map(
        stored.map(({ accountId, accountNumberEnc }) => [
          accountId,
          unseal(keyring, accountNumberEnc),
        ]),
      );
      return {
        items: items.map((item) => ({
          ...item,
          accountNumber: numbers.get(item.id) ?? item.accountMasked,
        })),
        limits: { ...limits, dailyUsedPaise, maxAccounts: 3 as const },
      };
    },
  );

  async function saveAccountNumber(
    agentId: string,
    accountId: string,
    accountNumber: string,
    slipId?: string,
  ) {
    await database.db
      .insert(settlementAccounts)
      .values({ accountId, agentId, accountNumberEnc: seal(keyring, accountNumber), slipId })
      .onConflictDoNothing();
  }

  const otpPrompt = {
    otpFlag: z.literal(1),
    mobileMasked: z.string(),
    message: z.string(),
  };
  api.post(
    "/accounts",
    {
      config: { limit: { bucket: "add", max: 10 } },
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "addSettlementAccount",
        body: settlementCheckAccountSchema.omit({ agentId: true }).extend({
          sendOtp: z.boolean().optional(),
          otp: z
            .strictObject({
              challengeId: z.uuid({ error: "FIELD_OTP_CHALLENGE" }),
              code: z
                .string({ error: "FIELD_SMS_OTP" })
                .regex(/^\d{6}$/, { error: "FIELD_SMS_OTP" }),
            })
            .optional(),
        }),
        response: {
          201: settlementAccountView.extend({
            otpFlag: coreOperations.checkSettlementAccount.responses[200].shape.otpFlag,
          }),
          202: z.discriminatedUnion("otpSent", [
            z.object({ ...otpPrompt, otpSent: z.literal(false) }),
            z.object({
              ...otpPrompt,
              otpSent: z.literal(true),
              challengeId: z.uuid(),
              expiresIn: z.number().int().positive(),
              resendIn: z.number().int().positive().nullable(),
              sendsLeft: z.number().int().nonnegative(),
            }),
          ]),
          ...errors,
        },
      },
    },
    async (r, reply) => {
      const { agentId, generation } = sessions.get(r)!;
      const { otp: answer, sendOtp, ...details } = r.body;
      const body = { ...details, agentId };
      const check = await settlementCoreCall(() => core.checkSettlementAccount(body, context(r)));
      if (check.otpFlag === 1) {
        const mobile = mobiles.get(r);
        if (!mobile)
          throw new ApplicationError(503, "NOT_READY", "Registered mobile unavailable", {
            reason: "SETTLEMENT_REGISTERED_MOBILE_MISSING",
          });
        const binding = `settlement:add:${agentId}:${generation}`;
        const payload = requestHash(body);
        const grant = `settlement:otp-verified:${binding}:${payload}`;
        if (!(await redis.get(grant))) {
          if (!answer) {
            const mobileMasked = `******${mobile.slice(-4)}`;
            const language = selectMessageLanguage(r.headers["accept-language"]);
            if (!sendOtp)
              return reply.code(202).send({
                otpFlag: 1,
                otpSent: false,
                mobileMasked,
                message: userMessage("SETTLEMENT_NAME_MISMATCH", language),
              });
            if (!deps.smsSender.available())
              throw new ApplicationError(503, "NOT_READY", "SMS sender unavailable", {
                reason: "SETTLEMENT_SMS_SENDER_UNAVAILABLE",
              });
            const { id, code, ...timing } = await otp.issue(binding, payload);
            await deps.smsSender.send(mobile, code, id);
            return reply.code(202).send({
              ...timing,
              otpFlag: 1,
              otpSent: true,
              challengeId: id,
              mobileMasked,
              message: userMessage("SETTLEMENT_NAME_OTP", language),
            });
          }
          try {
            if ((await otp.consume(answer.challengeId, answer.code, binding)) !== payload)
              throw new ApplicationError(422, "OTP_INVALID", "Invalid OTP", {
                reason: "SETTLEMENT_OTP_PAYLOAD_MISMATCH",
              });
          } catch (error) {
            if (error instanceof ApplicationError && error.code === "OTP_INVALID")
              throw new ApplicationError(error.status, error.code, error.message, {
                ...error.extras,
                fieldErrors: { "otp.code": "FIELD_SMS_OTP" },
                reason: "SETTLEMENT_OTP_FIELD_REJECTED",
              });
            throw error;
          }
          // Keep the proof across a retry if Core or the local account write times out.
          await redis.set(grant, "1", "EX", deps.config.OTP_TTL_SECONDS);
        }
      }
      const account = await settlementCoreCall(() =>
        core.addSettlementAccount({ ...body, otpVerified: check.otpFlag === 1 }, context(r)),
      );
      await saveAccountNumber(agentId, account.id, details.accountNumber);
      return reply
        .code(201)
        .send({ ...account, accountNumber: details.accountNumber, otpFlag: check.otpFlag });
    },
  );

  await registerSlipUpload(api, {
    operationId: "uploadSettlementSlip",
    errors,
    async save(r, type, data) {
      const { agentId } = sessions.get(r)!;
      const [row] = await database.db
        .insert(settlementSlips)
        .values({ agentId, ...sealedSlip(keyring, type, data) })
        .returning({ id: settlementSlips.id });
      return { slipId: row!.id };
    },
  });

  api.post(
    "/accounts/manual",
    {
      config: { limit: { bucket: "add", max: 10 } },
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "addManualSettlementAccount",
        body: settlementManualAccountSchema.omit({ agentId: true }).extend({
          tpin: z
            .string({ error: "FIELD_ENTER_TPIN" })
            .regex(/^\d{6}$/, { error: "FIELD_ENTER_TPIN" }),
        }),
        response: { 201: settlementAccountView, ...errors },
      },
    },
    async (r, reply) => {
      const session = sessions.get(r)!;
      const { tpin, ...body } = r.body;
      await deps.factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, body.slipId);
      const [slip] = await database.db
        .select({ id: settlementSlips.id })
        .from(settlementSlips)
        .where(
          and(eq(settlementSlips.agentId, session.agentId), eq(settlementSlips.id, body.slipId)),
        );
      if (!slip)
        throw new ApplicationError(422, "INVALID_SLIP", "Slip cannot be attached", {
          reason: "SETTLEMENT_SLIP_MISSING",
          fieldErrors: { slipId: "FIELD_SLIP_REQUIRED" },
        });

      const account = await settlementCoreCall(() =>
        core.addManualSettlementAccount({ ...body, agentId: session.agentId }, context(r)),
      );
      await saveAccountNumber(session.agentId, account.id, body.accountNumber, body.slipId);
      return reply.code(201).send({ ...account, accountNumber: body.accountNumber });
    },
  );

  const directory = coreOperations;
  api.get(
    "/banks",
    {
      schema: {
        operationId: "listSettlementBanks",
        response: { 200: directory.listSettlementBanks.responses[200], ...errors },
      },
    },
    (r) => settlementCoreCall(() => core.listSettlementBanks(context(r))),
  );
  api.get(
    "/banks/:bankId/states",
    {
      schema: {
        operationId: "listSettlementBankStates",
        params: directory.listSettlementBankStates.params,
        response: { 200: directory.listSettlementBankStates.responses[200], ...errors },
      },
    },
    (r) => settlementCoreCall(() => core.listSettlementBankStates(r.params.bankId, context(r))),
  );
  api.get(
    "/banks/:bankId/states/:stateId/districts",
    {
      schema: {
        operationId: "listSettlementBankDistricts",
        params: directory.listSettlementBankDistricts.params,
        response: { 200: directory.listSettlementBankDistricts.responses[200], ...errors },
      },
    },
    (r) =>
      settlementCoreCall(() =>
        core.listSettlementBankDistricts(r.params.bankId, r.params.stateId, context(r)),
      ),
  );
  api.get(
    "/banks/:bankId/states/:stateId/districts/:districtId/branches",
    {
      schema: {
        operationId: "listSettlementBankBranches",
        params: directory.listSettlementBankBranches.params,
        response: { 200: directory.listSettlementBankBranches.responses[200], ...errors },
      },
    },
    (r) =>
      settlementCoreCall(() =>
        core.listSettlementBankBranches(
          r.params.bankId,
          r.params.stateId,
          r.params.districtId,
          context(r),
        ),
      ),
  );

  api.delete(
    "/accounts/:id",
    {
      config: { limit: { bucket: "delete", max: 10 } },
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "deleteSettlementAccount",
        params: coreOperations.deleteSettlementAccount.params,
        headers: z.object({ "idempotency-key": z.uuid() }).passthrough(),
        body: z.strictObject({
          tpin: z
            .string()
            .regex(/^\d{6}$/)
            .optional(),
        }),
        response: { 204: z.null(), ...errors },
      },
    },
    async (r, reply) => {
      const session = sessions.get(r)!;
      const { agentId } = session;
      const key = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      const { id } = r.params;
      const operation = "settlement.account.deleted";
      await deps.factors.verifyTpin(session, r.body.tpin, { requestId: r.id, ip: r.ip }, key);
      const hash = requestHash({ id });
      const token = await idem.acquire(agentId, key);
      if (!token) {
        reply.header("Retry-After", "1");
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress", {
          reason: "SETTLEMENT_REQUEST_IDEMPOTENCY_LOCK_HELD",
        });
      }
      try {
        const existing = await idem.find(agentId, key);
        if (existing) {
          if (existing.operation !== operation || existing.requestHash !== hash)
            throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict", {
              reason: "SETTLEMENT_REQUEST_REPLAY_MISMATCH",
            });
        } else {
          await settlementCoreCall(() => core.deleteSettlementAccount(id, agentId, context(r)));
          await database.db.transaction(async (tx) => {
            await idem.insert(tx, {
              agentId,
              key,
              operation,
              requestHash: hash,
              resourceId: id,
              responseStatus: 204,
              expiresAt: new Date(Date.now() + deps.config.IDEMPOTENCY_TTL_SECONDS * 1000),
            });
            await tx.insert(auditLog).values({
              actorId: agentId,
              action: operation,
              requestId: r.id,
              ip: r.ip,
              target: id,
            });
          });
        }
      } finally {
        await idem.release(agentId, key, token);
      }
      return reply.code(204).send(null);
    },
  );

  api.post(
    "/quote",
    {
      config: { limit: { bucket: "quote", max: 30 } },
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "quoteSettlement",
        body: settlementQuoteBody,
        response: { 200: coreOperations.quoteSettlement.responses[200], ...errors },
      },
    },
    async (r) => {
      const { agentId } = sessions.get(r)!;
      if (r.body.kind === "payout") {
        checkSettlementAmount(limits, r.body.amount, r.body.mode);
        await readySettlementAccount(core, agentId, r.body.accountId, context(r));
      }
      const quote = await settlementCoreCall(() =>
        core.quoteSettlement({ ...r.body, agentId }, context(r)),
      );
      await deps.quotes.remember(agentId, r.body, quote);
      return quote;
    },
  );

  const ifsc = coreOperations.lookupDmtIfsc;
  api.get(
    "/ifsc/:ifsc",
    {
      schema: {
        operationId: "lookupSettlementIfsc",
        params: ifsc.params,
        response: { 200: ifsc.responses[200], ...errors },
      },
    },
    (r) => settlementCoreCall(() => core.lookupDmtIfsc(r.params.ifsc, context(r))),
  );
}
