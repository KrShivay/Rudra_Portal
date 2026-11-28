import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { CoreClient } from "../../core/contract/client.js";
import {
  pgAccountSchema,
  pgAccountsSchema,
  pgAccountStatusSchema,
  pgAddAccountSchema,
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
} from "../../core/contract/pg.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import {
  createCoreCaller,
  createServiceContext,
  idempotencyHeadersSchema,
  requestContext,
  routeErrors,
  tpinSchema,
  type RouteLimitConfig,
  type ServiceRouteDeps,
} from "../bill-collect/routes.js";

const coreMessages = new Map([
  ["PG_BIN_UNSUPPORTED", "This card is not supported"],
  ["PG_PAYMENT_NOT_FOUND", "Payment not found"],
  ["PG_ACCOUNT_NOT_FOUND", "Beneficiary not found"],
  ["PG_ACCOUNT_NOT_ACTIVE", "Choose a verified, active beneficiary"],
  ["PG_ACCOUNT_LIMIT", "The beneficiary limit was reached"],
  ["PG_OTP_EXPIRED", "The OTP expired. Add the same beneficiary again to request a new code"],
  ["PG_OTP_LIMIT", "The OTP attempt limit was reached"],
  ["OTP_INVALID", "Incorrect beneficiary OTP"],
  ["AMOUNT_OUT_OF_RANGE", "The amount is outside the allowed limits"],
  ["QUOTE_INVALID", "The fee changed. Review a new quote before continuing"],
  ["IDEMPOTENCY_CONFLICT", "Payment details changed"],
]);

const sessionBody = z.discriminatedUnion("method", [
  pgPaymentRequestSchema.options[0].extend({ tpin: tpinSchema }),
  pgPaymentRequestSchema.options[1].extend({ tpin: tpinSchema }),
]);

const corePgCall = createCoreCaller(coreMessages);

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
    core: Pick<
      CoreClient,
      | "getPgConfig"
      | "lookupPgBin"
      | "quotePg"
      | "createPgSession"
      | "listPgPayments"
      | "getPgPayment"
      | "listPgAccounts"
      | "addPgAccount"
      | "verifyPgAccount"
      | "setPgAccountStatus"
    >;
  },
) {
  const { core, database, config, factors } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const { session, agentId, audit, executeIdempotent } = createServiceContext(api, "pg", deps);
  const returnUrl = new URL("/pg/return", config.PORTAL_ORIGIN).href;

  api.get(
    "/config",
    {
      schema: { operationId: "getPgConfig", response: { 200: pgConfigSchema, ...routeErrors } },
    },
    (r) => corePgCall(() => core.getPgConfig(agentId(r), requestContext(r))),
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
        response: { 200: pgPaymentSchema, ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.getPgPayment(agentId(r), r.params.id, requestContext(r))),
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
        body: pgAddAccountSchema,
        response: { 200: pgAccountSchema, ...routeErrors },
      },
    },
    async (r) => {
      const account = await corePgCall(() =>
        core.addPgAccount(agentId(r), r.body, requestContext(r)),
      );
      await database.db.insert(auditLog).values(audit(r, "pg.account.registered", account.id));
      return account;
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
        body: pgAccountStatusSchema.extend({ tpin: tpinSchema }),
        response: { 200: pgAccountSchema, ...routeErrors },
      },
    },
    async (r) => {
      const { status, tpin } = r.body;
      await factors.verifyTpin(
        session(r),
        tpin,
        { requestId: r.id, ip: r.ip },
        r.headers["idempotency-key"],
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
        response: { 200: pgSessionSchema, 201: pgSessionSchema, ...routeErrors },
      },
    },
    (request, reply) =>
      executeIdempotent({
        request,
        reply,
        operation: "pg.session.requested",
        auditMeta: (payment) => ({
          amount: payment.amount,
          fee: payment.expectedFee,
          method: payment.method,
        }),
        submit: async ({ agentId: id, payload, clientRef }) => {
          const result = await corePgCall(() =>
            core.createPgSession(id, { ...payload, clientRef, returnUrl }, requestContext(request)),
          );
          if (
            !isAllowedRedirect(
              result.session.redirectUrl,
              config.DEPLOY_ENV === "production",
              config.PG_REDIRECT_ORIGINS,
            )
          )
            throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Hosted payment unavailable");
          return { resource: result.session, replayed: result.replayed };
        },
      }),
  );
}
