import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { CoreProblemError } from "../../core/contract/client.js";
import { coreOperations } from "../../core/contract/paths.js";
import { pgSettleSchema } from "../../core/contract/pg.js";
import { configurePgParityRoutes, type PgParityCore } from "./parity-routes.js";
import { registerPgCreditRoutes, type PgCreditService } from "./credit-routes.js";
import { registerPgTransferRoutes } from "./transfer-routes.js";
import type { CoreClient } from "../../core/contract/client.js";
import {
  pgAccountSchema,
  pgAccountsSchema,
  pgAccountStatusSchema,
  pgAddAccountSchema,
  pgBillersSchema,
  pgBillFetchRequestSchema,
  pgBillFetchSchema,
  pgBinRequestSchema,
  pgCardSchema,
  pgConfigSchema,
  pgHistoryQuerySchema,
  pgHistorySchema,
  pgIdSchema,
  pgPaymentRequestSchema,
  pgPaymentSchema,
  pgQuoteRequestSchema,
  pgQuoteSchema,
  pgSessionSchema,
  pgVerifyAccountSchema,
  checkBillFetchPair,
} from "../../core/contract/pg.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, moneyProblemSchema, outcomeUnknown } from "../../platform/errors.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import {
  outcomeMessage,
  userMessage,
  selectMessageLanguage,
  type FieldMessage,
} from "../../platform/messages/index.js";
import {
  createCoreCaller,
  createServiceContext,
  idempotencyHeadersSchema,
  requestContext,
  routeErrors,
  type RouteLimitConfig,
  type ServiceRouteDeps,
} from "../bill-collect/routes.js";

import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";

const pgErrorFields: Record<string, Record<string, FieldMessage>> = {
  PG_BIN_UNSUPPORTED: { bin: "FIELD_PG_BIN" },
  PG_BILLER_NOT_FOUND: { billerId: "FIELD_PG_BILLER" },
  PG_BILL_FETCH_INVALID: { fetchRef: "FIELD_PG_FETCH_REF" },
  PG_BILL_FETCH_EXPIRED: { fetchRef: "FIELD_PG_FETCH_REF" },
  PG_CATEGORY_UNAVAILABLE: { category: "FIELD_PG_CATEGORY" },
  PG_METHOD_UNAVAILABLE: { method: "FIELD_PG_METHOD_UNAVAILABLE" },
  PG_IFSC_NOT_FOUND: { ifsc: "FIELD_PG_BANK_NOT_FOUND" },
  PG_PENNY_DROP_FAILED: { accountNumber: "FIELD_PG_BANK_REJECTED" },
  OTP_INVALID: { otp: "FIELD_PG_OTP_INVALID" },
  AMOUNT_OUT_OF_RANGE: { amount: "FIELD_PG_AMOUNT_RANGE" },
  INSUFFICIENT_BALANCE: { amount: "FIELD_PG_BALANCE" },
  PG_REPORT_SEARCH_INVALID: { searchField: "FIELD_PG_SEARCH_FIELD" },
  PG_REPORT_CURSOR_INVALID: { cursor: "FIELD_PG_CURSOR_INVALID" },
  PG_REPORT_EXPORT_LIMIT: { to: "FIELD_PG_EXPORT_RANGE" },
};

const coreMessages = new Map(Object.keys(pgErrorFields).map((code) => [code, code]));
for (const code of [
  "PG_PAYMENT_NOT_FOUND",
  "PG_ACCOUNT_NOT_FOUND",
  "PG_ACCOUNT_NOT_ACTIVE",
  "PG_ACCOUNT_LIMIT",
  "PG_OTP_EXPIRED",
  "PG_OTP_LIMIT",
  "PG_OTP_REQUIRED",
  "PG_OTP_COOLDOWN",
  "PG_VERIFICATION_EXPIRED",
  "PG_CUSTOMER_NOT_FOUND",
  "PG_CUSTOMER_STATE",
  "PG_EMAIL_REQUIRED",
  "PG_REPORT_NOT_FOUND",
  "PG_BILL_FETCH_EXPIRED",
  "QUOTE_INVALID",
  "IDEMPOTENCY_CONFLICT",
])
  coreMessages.set(code, code);

const pgTpin = z.string({ error: "FIELD_ENTER_TPIN" }).regex(/^\d{6}$/, "FIELD_ENTER_TPIN");
const sessionBody = z
  .discriminatedUnion("mode", [
    pgPaymentRequestSchema.options[0].extend({ tpin: pgTpin }),
    z.discriminatedUnion("method", [
      pgPaymentRequestSchema.options[1].options[0].extend({ tpin: pgTpin }),
      pgPaymentRequestSchema.options[1].options[1].extend({ tpin: pgTpin }),
    ]),
  ])
  .superRefine((value, ctx) => {
    if (value.method === "card") checkBillFetchPair(value, ctx);
  });

const pgPaymentResponseSchema = pgPaymentSchema.extend({ message: z.string().optional() });
const pgSessionResponseSchema = pgSessionSchema.extend({ message: z.string().optional() });

const callCore = createCoreCaller(coreMessages);
async function corePgCall<T>(
  operation: () => Promise<T>,
  options?: {
    retryAfter?: (seconds: number) => void;
    feeField?: "expectedFee" | "expectedCharges";
  },
) {
  return callCore(async () => {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof CoreProblemError) {
        if (error.retryAfterSeconds !== undefined) options?.retryAfter?.(error.retryAfterSeconds);
        const fieldErrors =
          error.code === "QUOTE_INVALID" && options?.feeField
            ? { [options.feeField]: "FIELD_PG_FEE_CHANGED" as const }
            : pgErrorFields[error.code];
        if (fieldErrors && error.status === 422)
          throw new ApplicationError(error.status, error.code, error.code, {
            reason: "PG_CORE_REQUEST_FIELD_REJECTED",
            fieldErrors,
          });
      }
      throw error;
    }
  });
}

const accountConfirmedSchema = pgAccountSchema.extend({ message: z.string() });
const settlementResponseSchema = coreOperations.createPgSettlement.responses[200].extend({
  message: z.string(),
});

export function isAllowedRedirect(
  redirectUrl: string | null | undefined,
  requireHttps: boolean,
  origins: readonly string[],
): boolean {
  if (!redirectUrl) return true;
  const url = URL.parse(redirectUrl);
  if (!url) return false;
  if (requireHttps && url.protocol !== "https:") return false;
  return origins.length === 0 || origins.includes(url.origin);
}

export async function registerPgRoutes(
  app: FastifyInstance,
  deps: ServiceRouteDeps & {
    credit?: PgCreditService;
    core: Pick<
      CoreClient,
      | "pgTransfer"
      | "getPgConfig"
      | "listPgBillers"
      | "fetchPgBill"
      | "lookupPgBin"
      | "quotePg"
      | "createPgSession"
      | "listPgPayments"
      | "getPgPayment"
      | "listPgAccounts"
      | "addPgAccount"
      | "verifyPgAccount"
      | "setPgAccountStatus"
      | "createPgSettlement"
    > &
      PgParityCore;
  },
) {
  const { core, database, config, factors } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const verifyTpin: ServiceRouteDeps["factors"]["verifyTpin"] = async (...args) => {
    try {
      await factors.verifyTpin(...args);
    } catch (error) {
      if (error instanceof ApplicationError && error.code === "TPIN_INVALID")
        throw new ApplicationError(422, error.code, error.message, {
          ...error.extras,
          fieldErrors: { tpin: "FIELD_PG_TPIN_INVALID" },
          reason: "PG_TPIN_FIELD_REJECTED",
        });
      throw error;
    }
  };
  const { session, agentId, audit, executeIdempotent } = createServiceContext(api, "pg", {
    ...deps,
    factors: { ...factors, verifyTpin },
  });
  const submitMoney = createMoneySubmitter(database, deps.redis, config, app.log);
  api.addHook("onSend", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
  });
  const pgProvider = config.HOSTED_PROVIDERS.pg;
  const returnUrl = new URL(pgProvider.returnPath, config.PORTAL_ORIGIN).href;

  api.get(
    "/config",
    {
      schema: { operationId: "getPgConfig", response: { 200: pgConfigSchema, ...routeErrors } },
    },
    (r) => corePgCall(() => core.getPgConfig(agentId(r), requestContext(r))),
  );

  api.get(
    "/billers",
    {
      schema: { operationId: "listPgBillers", response: { 200: pgBillersSchema, ...routeErrors } },
    },
    (r) => corePgCall(() => core.listPgBillers(agentId(r), requestContext(r))),
  );

  api.post(
    "/bills/fetch",
    {
      bodyLimit: 1024,
      config: { bucket: "bill-fetch", limit: 30 } satisfies RouteLimitConfig,
      schema: {
        operationId: "fetchPgBill",
        body: pgBillFetchRequestSchema,
        response: { 200: pgBillFetchSchema, ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.fetchPgBill(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/bin",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "lookupPgBin",
        body: pgBinRequestSchema,
        response: { 200: pgCardSchema, ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.lookupPgBin(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "quotePg",
        body: pgQuoteRequestSchema,
        response: { 200: pgQuoteSchema, ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.quotePg(agentId(r), r.body, requestContext(r))),
  );

  api.get(
    "/payments",
    {
      schema: {
        operationId: "listPgPayments",
        querystring: pgHistoryQuerySchema,
        response: { 200: pgHistorySchema, ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.listPgPayments(agentId(r), r.query, requestContext(r))),
  );

  api.get(
    "/payments/:id",
    {
      schema: {
        operationId: "getPgPayment",
        params: pgIdSchema,
        response: { 200: pgPaymentResponseSchema, ...routeErrors },
      },
    },
    async (r) => {
      const payment = await corePgCall(() =>
        core.getPgPayment(agentId(r), r.params.id, requestContext(r)),
      );
      return {
        ...payment,
        message: outcomeMessage("pg", payment.status, r.headers["accept-language"], payment.reason),
      };
    },
  );

  api.get(
    "/accounts",
    {
      schema: {
        operationId: "listPgAccounts",
        response: { 200: pgAccountsSchema, ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.listPgAccounts(agentId(r), requestContext(r))),
  );

  api.post(
    "/accounts",
    {
      config: { bucket: "add-account", limit: 5 } satisfies RouteLimitConfig,
      bodyLimit: 4096,
      schema: {
        operationId: "addPgAccount",
        headers: idempotencyHeadersSchema,
        body: pgAddAccountSchema.extend({ tpin: pgTpin }),
        response: { 200: accountConfirmedSchema, ...routeErrors },
      },
    },
    async (r) => {
      const { tpin, verificationId } = r.body;
      await verifyTpin(
        session(r),
        tpin,
        { requestId: r.id, ip: r.ip },
        normalizeIdempotencyKey(r.headers["idempotency-key"]),
      );
      const account = await corePgCall(() =>
        core.addPgAccount(agentId(r), { verificationId }, requestContext(r)),
      );
      await database.db.insert(auditLog).values(audit(r, "pg.account.registered", account.id));
      return {
        ...account,
        message: userMessage(
          "PG_ACCOUNT_ADDED",
          selectMessageLanguage(r.headers["accept-language"]),
        ),
      };
    },
  );

  api.post(
    "/accounts/:id/verify",
    {
      config: { bucket: "otp", limit: 8 } satisfies RouteLimitConfig,
      bodyLimit: 1024,
      schema: {
        operationId: "verifyPgAccount",
        params: pgIdSchema,
        body: pgVerifyAccountSchema,
        response: { 200: pgAccountSchema, ...routeErrors },
      },
    },
    async (r) => {
      const account = await corePgCall(() =>
        core.verifyPgAccount(agentId(r), r.params.id, r.body, requestContext(r)),
      );
      await database.db.insert(auditLog).values(audit(r, "pg.account.verified", account.id));
      return account;
    },
  );

  api.put(
    "/accounts/:id/status",
    {
      config: { bucket: "account-status", limit: 10 } satisfies RouteLimitConfig,
      bodyLimit: 1024,
      schema: {
        operationId: "setPgAccountStatus",
        params: pgIdSchema,
        headers: idempotencyHeadersSchema,
        body: pgAccountStatusSchema.extend({ tpin: pgTpin }),
        response: { 200: pgAccountSchema, ...routeErrors },
      },
    },
    async (r) => {
      const { status, tpin } = r.body;
      await verifyTpin(
        session(r),
        tpin,
        { requestId: r.id, ip: r.ip },
        normalizeIdempotencyKey(r.headers["idempotency-key"]),
      );
      const account = await corePgCall(() =>
        core.setPgAccountStatus(agentId(r), r.params.id, { status }, requestContext(r)),
      );
      await database.db.insert(auditLog).values(audit(r, `pg.account.${status}`, account.id));
      return account;
    },
  );

  api.post(
    "/sessions",
    {
      config: { bucket: "create", limit: config.MONEY_AGENT_LIMIT } satisfies RouteLimitConfig,
      bodyLimit: 4096,
      schema: {
        operationId: "createPgSession",
        headers: idempotencyHeadersSchema,
        body: sessionBody,
        response: {
          200: pgSessionResponseSchema,
          201: pgSessionResponseSchema,
          ...routeErrors,
          500: moneyProblemSchema,
        },
      },
    },
    (request, reply) =>
      executeIdempotent({
        request,
        reply,
        operation: "pg.session.requested",
        schema: pgSessionResponseSchema,
        auditMeta: (payment) => ({
          amount: payment.amount,
          fee: payment.expectedFee,
          method: payment.method,
        }),
        present: (payment, replayed) => {
          if (
            !isAllowedRedirect(
              payment.redirectUrl,
              config.DEPLOY_ENV === "production",
              pgProvider.allowedOrigins,
            )
          )
            throw outcomeUnknown("PG_SESSION_REDIRECT_DISALLOWED_AFTER_CREATE");
          const presented =
            replayed && Date.parse(payment.expiresAt) <= Date.now()
              ? { ...payment, redirectUrl: null }
              : payment;
          return {
            ...presented,
            message: outcomeMessage(
              "pg",
              presented.status,
              request.headers["accept-language"],
              presented.reason,
            ),
          };
        },
        submit: async ({ agentId: id, payload, clientRef }) => {
          const result = await corePgCall(
            () =>
              callMoneySubmit(() =>
                core.createPgSession(
                  id,
                  { ...payload, clientRef, returnUrl },
                  requestContext(request),
                ),
              ),
            { feeField: "expectedFee" },
          );
          return { resource: result.session, replayed: result.replayed };
        },
      }),
  );

  configurePgParityRoutes(api, {
    core,
    agentId,
    session,
    verifyTpin,
    audit,
    database,
    returnUrl,
    corePgCall,
    pgTpin,
    verifyRedirect(url) {
      if (!isAllowedRedirect(url, config.DEPLOY_ENV === "production", pgProvider.allowedOrigins))
        throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Invalid DigiLocker redirect", {
          reason: "PG_DIGILOCKER_REDIRECT_DISALLOWED",
        });
    },
  });

  api.post(
    "/settlements",
    {
      config: { bucket: "settle", limit: config.MONEY_AGENT_LIMIT } satisfies RouteLimitConfig,
      bodyLimit: 4096,
      schema: {
        operationId: "createPgSettlement",
        headers: idempotencyHeadersSchema,
        body: pgSettleSchema.extend({ tpin: pgTpin }),
        response: {
          200: settlementResponseSchema,
          201: settlementResponseSchema,
          ...routeErrors,
          500: moneyProblemSchema,
        },
      },
    },
    async (r, reply) => {
      const { tpin, ...input } = r.body;
      const id = agentId(r);
      const key = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      await verifyTpin(session(r), tpin, { requestId: r.id, ip: r.ip }, key);
      return submitMoney({
        agentId: id,
        key,
        operation: "pg.settlement.requested",
        input,
        reply,
        audit: (clientRef) => ({
          ...audit(r, "pg.settlement.requested", clientRef),
          meta: { amount: input.amount, fee: input.expectedCharges },
        }),
        schema: settlementResponseSchema,
        conflictMessage: "Settlement details changed",
        present: (resource) => ({
          ...resource,
          message: userMessage(
            "PG_SETTLEMENT_SUCCESS",
            selectMessageLanguage(r.headers["accept-language"]),
          ),
        }),
        submit: async (clientRef) => {
          const result = await corePgCall(
            () =>
              callMoneySubmit(() =>
                core.createPgSettlement(id, { ...input, clientRef }, requestContext(r)),
              ),
            { feeField: "expectedCharges" },
          );
          return {
            resource: { ...result.settlement, message: "" },
            replayed: result.replayed,
          };
        },
      });
    },
  );
  registerPgTransferRoutes(api, {
    core,
    agentId,
    session,
    verifyTpin,
    audit,
    submitMoney,
    returnUrl,
    tpin: pgTpin,
    moneyLimit: config.MONEY_AGENT_LIMIT,
    redirectAllowed: (url) =>
      isAllowedRedirect(url, config.DEPLOY_ENV === "production", pgProvider.allowedOrigins),
  });

  if (deps.credit) {
    const credit = deps.credit;
    await api.register(
      (creditApi) =>
        registerPgCreditRoutes(creditApi, {
          credit,
          context: { agentId, session },
          verifyTpin,
          moneyLimit: config.MONEY_AGENT_LIMIT,
        }),
      { prefix: "/credit" },
    );
  }
}
