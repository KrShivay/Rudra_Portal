import type { FastifyInstance } from "fastify";
import { jsonSchemaTransform, type ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { CoreClient } from "../../core/contract/client.js";
import { coreOperations as pg } from "../../core/contract/paths.js";
import { pgCustomerIdSchema, pgReportIdSchema } from "../../core/contract/pg.js";
import { auditLog } from "../../platform/db-schema.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { selectMessageLanguage, userMessage } from "../../platform/messages/index.js";
import {
  idempotencyHeadersSchema,
  requestContext,
  routeErrors,
  type RouteLimitConfig,
  type ServiceRouteDeps,
} from "../bill-collect/routes.js";

export type PgParityCore = Pick<
  CoreClient,
  | "lookupPgIfsc"
  | "verifyPgBankAccount"
  | "lookupPgCustomer"
  | "sendPgCustomerOtp"
  | "verifyPgCustomerOtp"
  | "startPgCustomerKyc"
  | "getPgCustomerKyc"
  | "updatePgCustomerProfile"
  | "listPgCustomerAccounts"
  | "verifyPgCustomerBankAccount"
  | "addPgCustomerAccount"
  | "getPgWallet"
  | "quotePgSettlement"
  | "getPgStats"
  | "listPgReports"
  | "getPgReport"
  | "exportPgReport"
>;

export function configurePgParityRoutes(
  app: FastifyInstance,
  deps: {
    core: PgParityCore;
    agentId: (request: object) => string;
    session: (request: object) => Parameters<ServiceRouteDeps["factors"]["verifyTpin"]>[0];
    verifyTpin: ServiceRouteDeps["factors"]["verifyTpin"];
    audit: (
      request: { id: string },
      action: string,
      target?: string,
    ) => typeof auditLog.$inferInsert;
    database: ServiceRouteDeps["database"];
    returnUrl: string;
    verifyRedirect: (url: string) => void;
    corePgCall: <T>(
      load: () => Promise<T>,
      options?: { retryAfter?: (seconds: number) => void },
    ) => Promise<T>;
    pgTpin: z.ZodString;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const { core, agentId, corePgCall } = deps;
  const accountVerified = pg.verifyPgBankAccount.responses[200].extend({ message: z.string() });
  const customer = pg.lookupPgCustomer.responses[200];
  const message = (key: string, language: string | undefined) =>
    userMessage(key, selectMessageLanguage(language));

  api.post(
    "/accounts/ifsc",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "lookupPgIfsc",
        body: pg.lookupPgIfsc.body,
        response: { 200: pg.lookupPgIfsc.responses[200], ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.lookupPgIfsc(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/accounts/penny-drop",
    {
      bodyLimit: 1024,
      config: { bucket: "penny-drop", limit: 5 } satisfies RouteLimitConfig,
      schema: {
        operationId: "verifyPgBankAccount",
        body: pg.verifyPgBankAccount.body,
        response: { 200: accountVerified, ...routeErrors },
      },
    },
    async (r) => ({
      ...(await corePgCall(() => core.verifyPgBankAccount(agentId(r), r.body, requestContext(r)))),
      message: message("PG_ACCOUNT_VERIFIED", r.headers["accept-language"]),
    }),
  );

  api.post(
    "/customers/lookup",
    {
      bodyLimit: 1024,
      config: { bucket: "customer-lookup", limit: 15 } satisfies RouteLimitConfig,
      schema: {
        operationId: "lookupPgCustomer",
        body: pg.lookupPgCustomer.body,
        response: { 200: customer, ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.lookupPgCustomer(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/customers/:customerId/otp",
    {
      bodyLimit: 2048,
      config: { bucket: "customer-otp-send", limit: 5 } satisfies RouteLimitConfig,
      schema: {
        operationId: "sendPgCustomerOtp",
        params: pgCustomerIdSchema,
        body: pg.sendPgCustomerOtp.body,
        response: {
          200: pg.sendPgCustomerOtp.responses[200].extend({ message: z.string() }),
          ...routeErrors,
        },
      },
    },
    async (r, reply) => ({
      ...(await corePgCall(
        () => core.sendPgCustomerOtp(agentId(r), r.params.customerId, r.body, requestContext(r)),
        {
          retryAfter: (seconds) => {
            reply.header("Retry-After", String(seconds));
          },
        },
      )),
      message: message("PG_CUSTOMER_OTP_SENT", r.headers["accept-language"]),
    }),
  );

  api.post(
    "/customers/:customerId/otp/verify",
    {
      bodyLimit: 1024,
      config: { bucket: "customer-otp-verify", limit: 8 } satisfies RouteLimitConfig,
      schema: {
        operationId: "verifyPgCustomerOtp",
        params: pgCustomerIdSchema,
        body: pg.verifyPgCustomerOtp.body,
        response: {
          200: pg.verifyPgCustomerOtp.responses[200].extend({ message: z.string() }),
          ...routeErrors,
        },
      },
    },
    async (r) => ({
      ...(await corePgCall(() =>
        core.verifyPgCustomerOtp(agentId(r), r.params.customerId, r.body, requestContext(r)),
      )),
      message: message("PG_CUSTOMER_OTP_VERIFIED", r.headers["accept-language"]),
    }),
  );

  api.post(
    "/customers/:customerId/digilocker/start",
    {
      bodyLimit: 1024,
      config: { bucket: "customer-kyc", limit: 5 } satisfies RouteLimitConfig,
      schema: {
        operationId: "startPgCustomerKyc",
        params: pgCustomerIdSchema,
        response: { 200: pg.startPgCustomerKyc.responses[200], ...routeErrors },
      },
    },
    async (r) => {
      const result = await corePgCall(() =>
        core.startPgCustomerKyc(
          agentId(r),
          r.params.customerId,
          { returnUrl: deps.returnUrl },
          requestContext(r),
        ),
      );
      deps.verifyRedirect(result.redirectUrl);
      return result;
    },
  );

  api.get(
    "/customers/:customerId/digilocker/status",
    {
      schema: {
        operationId: "getPgCustomerKyc",
        params: pgCustomerIdSchema,
        response: { 200: customer, ...routeErrors },
      },
    },
    (r) =>
      corePgCall(() => core.getPgCustomerKyc(agentId(r), r.params.customerId, requestContext(r))),
  );

  api.put(
    "/customers/:customerId/profile",
    {
      bodyLimit: 1024,
      config: { bucket: "customer-profile", limit: 10 } satisfies RouteLimitConfig,
      schema: {
        operationId: "updatePgCustomerProfile",
        params: pgCustomerIdSchema,
        body: pg.updatePgCustomerProfile.body,
        response: { 200: customer.extend({ message: z.string() }), ...routeErrors },
      },
    },
    async (r) => ({
      ...(await corePgCall(() =>
        core.updatePgCustomerProfile(agentId(r), r.params.customerId, r.body, requestContext(r)),
      )),
      message: message("PG_CUSTOMER_EMAIL_UPDATED", r.headers["accept-language"]),
    }),
  );

  api.get(
    "/customers/:customerId/accounts",
    {
      schema: {
        operationId: "listPgCustomerAccounts",
        params: pgCustomerIdSchema,
        response: { 200: pg.listPgCustomerAccounts.responses[200], ...routeErrors },
      },
    },
    (r) =>
      corePgCall(() =>
        core.listPgCustomerAccounts(agentId(r), r.params.customerId, requestContext(r)),
      ),
  );

  api.post(
    "/customers/:customerId/accounts/penny-drop",
    {
      bodyLimit: 1024,
      config: { bucket: "penny-drop", limit: 5 } satisfies RouteLimitConfig,
      schema: {
        operationId: "verifyPgCustomerBankAccount",
        params: pgCustomerIdSchema,
        body: pg.verifyPgCustomerBankAccount.body,
        response: { 200: accountVerified, ...routeErrors },
      },
    },
    async (r) => ({
      ...(await corePgCall(() =>
        core.verifyPgCustomerBankAccount(
          agentId(r),
          r.params.customerId,
          r.body,
          requestContext(r),
        ),
      )),
      message: message("PG_ACCOUNT_VERIFIED", r.headers["accept-language"]),
    }),
  );

  api.post(
    "/customers/:customerId/accounts",
    {
      bodyLimit: 1024,
      config: { bucket: "add-account", limit: 5 } satisfies RouteLimitConfig,
      schema: {
        operationId: "addPgCustomerAccount",
        params: pgCustomerIdSchema,
        headers: idempotencyHeadersSchema,
        body: pg.addPgCustomerAccount.body.extend({ tpin: deps.pgTpin }),
        response: {
          200: pg.addPgCustomerAccount.responses[200].extend({ message: z.string() }),
          ...routeErrors,
        },
      },
    },
    async (r) => {
      const { tpin, verificationId } = r.body;
      await deps.verifyTpin(
        deps.session(r),
        tpin,
        { requestId: r.id, ip: r.ip },
        normalizeIdempotencyKey(r.headers["idempotency-key"]),
      );
      const account = await corePgCall(() =>
        core.addPgCustomerAccount(
          agentId(r),
          r.params.customerId,
          { verificationId },
          requestContext(r),
        ),
      );
      await deps.database.db
        .insert(auditLog)
        .values(deps.audit(r, "pg.customer.account.registered", account.id));
      return { ...account, message: message("PG_ACCOUNT_ADDED", r.headers["accept-language"]) };
    },
  );

  api.get(
    "/wallet",
    {
      schema: {
        operationId: "getPgWallet",
        response: { 200: pg.getPgWallet.responses[200], ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.getPgWallet(agentId(r), requestContext(r))),
  );

  api.post(
    "/settlement/charges",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "quotePgSettlement",
        body: pg.quotePgSettlement.body,
        response: { 200: pg.quotePgSettlement.responses[200], ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.quotePgSettlement(agentId(r), r.body, requestContext(r))),
  );

  api.get(
    "/stats",
    {
      schema: {
        operationId: "getPgStats",
        querystring: pg.getPgStats.query,
        response: { 200: pg.getPgStats.responses[200], ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.getPgStats(agentId(r), r.query, requestContext(r))),
  );

  api.get(
    "/reports",
    {
      schema: {
        operationId: "listPgReports",
        response: { 200: pg.listPgReports.responses[200], ...routeErrors },
      },
    },
    (r) => corePgCall(() => core.listPgReports(agentId(r), requestContext(r))),
  );

  api.get(
    "/reports/:reportId",
    {
      schema: {
        operationId: "getPgReport",
        params: pgReportIdSchema,
        querystring: pg.getPgReport.query,
        response: { 200: pg.getPgReport.responses[200], ...routeErrors },
      },
    },
    (r) =>
      corePgCall(() => core.getPgReport(agentId(r), r.params.reportId, r.query, requestContext(r))),
  );

  api.get(
    "/reports/:reportId/export",
    {
      config: {
        bucket: "report-export",
        limit: 5,
        swaggerTransform: (input: Parameters<typeof jsonSchemaTransform>[0]) => {
          const result = jsonSchemaTransform(input);
          return {
            ...result,
            schema: {
              ...result.schema,
              response: {
                ...(result.schema.response as object),
                200: { content: { "text/csv": { schema: { type: "string" } } } },
              },
            },
          };
        },
      },
      schema: {
        operationId: "exportPgReport",
        params: pgReportIdSchema,
        querystring: pg.exportPgReport.query,
        response: { 200: z.string(), ...routeErrors },
      },
    },
    async (r, reply) => {
      const { csv } = await corePgCall(() =>
        core.exportPgReport(agentId(r), r.params.reportId, r.query, requestContext(r)),
      );
      return reply
        .type("text/csv; charset=utf-8")
        .header("Content-Disposition", `attachment; filename="${r.params.reportId}.csv"`)
        .send(csv);
    },
  );
}
