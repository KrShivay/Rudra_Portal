import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { CoreProblemError, type CoreClient } from "../../core/contract/client.js";
import {
  cmsDepositionQuoteRequestSchema,
  cmsDepositionQuoteSchema,
  cmsDepositionRequestSchema,
  cmsDepositionResendSchema,
  cmsDepositionSchema,
  cmsDepositionVerifySchema,
  cmsEmployeeParamsSchema,
  cmsEmployeeSchema,
  cmsPaymentIdSchema,
  type CmsDeposition,
} from "../../core/contract/cms.js";
import { moneySubmissions } from "../../platform/db-schema.js";
import { ApplicationError, logRequestFailure, moneyProblemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, normalizeIdempotencyKey } from "../../platform/idempotency.js";
import {
  getRequestIntegrity,
  getRequestLocationCheck,
} from "../../platform/integrity/request-checks.js";
import {
  outcomeMessage,
  selectMessageLanguage,
  userMessage,
} from "../../platform/messages/index.js";
import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";
import { getRequestGeo } from "../../platform/request-geo.js";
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

export type CmsDepositionCore = Pick<
  CoreClient,
  | "lookupCmsEmployee"
  | "quoteCmsDeposition"
  | "initiateCmsDeposition"
  | "getCmsDeposition"
  | "verifyCmsDeposition"
  | "resendCmsDepositionOtp"
>;

const coreCall = createCoreCaller(
  new Map([
    ["CMS_EMPLOYEE_NOT_FOUND", "Employee not found"],
    ["CMS_EMPLOYEE_INACTIVE", "Employee is inactive"],
    ["CMS_PAYMENT_NOT_FOUND", "Cash pickup not found"],
    ["CMS_DEPOSITION_RESEND_EARLY", "Wait before requesting another employee OTP"],
    ["CMS_DEPOSITION_SMS_FAILED", "Employee SMS delivery failed"],
    ["CMS_DEPOSITION_RESEND_LIMIT", "No employee OTP resends remain"],
    ["QUOTE_INVALID", "Review the updated cash pickup quote"],
    ["IDEMPOTENCY_CONFLICT", "Cash pickup details changed"],
  ]),
);

const operation = "cms.deposition.requested";
const responseSchema = cmsDepositionSchema.extend({ message: z.string() });
const pendingSchema = z.object({
  status: z.literal("pending"),
  message: z.string(),
  requestId: z.string(),
});

export function cmsDepositionMessage(
  { status, reason }: Pick<CmsDeposition, "status" | "reason">,
  language: string | undefined,
) {
  if (
    (status === "pending" && reason === "CMS_DEPOSITION_OTP_INVALID") ||
    (status === "failed" && reason === "CMS_DEPOSITION_RESTART")
  )
    return userMessage(reason, selectMessageLanguage(language));
  return outcomeMessage("cms_deposition", status, language, reason)!;
}

function present(r: FastifyRequest, deposition: CmsDeposition) {
  return { ...deposition, message: cmsDepositionMessage(deposition, r.headers["accept-language"]) };
}

async function moneyResponse<T>(r: FastifyRequest, reply: FastifyReply, submit: () => Promise<T>) {
  try {
    return await submit();
  } catch (error) {
    if (!(error instanceof ApplicationError) || error.code !== "OUTCOME_UNKNOWN") throw error;
    logRequestFailure(r, error, error);
    return reply.code(202).send({
      status: "pending",
      message: userMessage(
        "CMS_DEPOSITION_PENDING",
        selectMessageLanguage(r.headers["accept-language"]),
      ),
      requestId: r.id,
    });
  }
}

export function registerCmsDepositionRoutes(
  app: FastifyInstance,
  { core, database, redis, config, factors }: ServiceRouteDeps & { core: CmsDepositionCore },
  { agentId, session, audit }: ReturnType<typeof createServiceContext>,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS, app.log);
  const submitMoney = createMoneySubmitter(database, redis, config, app.log);

  api.get(
    "/employees/:code",
    {
      config: { bucket: "employee", limit: 15 } satisfies RouteLimitConfig,
      schema: {
        operationId: "lookupCmsEmployee",
        params: cmsEmployeeParamsSchema,
        response: { 200: cmsEmployeeSchema, ...routeErrors },
      },
    },
    (r, reply) => {
      reply.header("Cache-Control", "no-store");
      return coreCall(() => core.lookupCmsEmployee(agentId(r), r.params.code, requestContext(r)));
    },
  );

  function amountCall<T>(run: () => Promise<T>) {
    return coreCall(async () => {
      try {
        return await run();
      } catch (error) {
        if (error instanceof CoreProblemError && error.code === "CMS_DEPOSITION_AMOUNT_LIMIT")
          throw new ApplicationError(422, error.code, "Amount outside cash pickup limits", {
            reason: "CMS_DEPOSITION_AMOUNT_OUTSIDE_LIMIT",
            fieldErrors: { rupees: "FIELD_CMS_DEPOSITION_AMOUNT_LIMIT" },
          });
        throw error;
      }
    });
  }

  api.post(
    "/depositions/quote",
    {
      config: { bucket: "quote", limit: 30 } satisfies RouteLimitConfig,
      bodyLimit: 1024,
      schema: {
        operationId: "quoteCmsDeposition",
        body: cmsDepositionQuoteRequestSchema,
        response: { 200: cmsDepositionQuoteSchema, ...routeErrors },
      },
    },
    (r) => amountCall(() => core.quoteCmsDeposition(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/depositions",
    {
      config: { bucket: "create", limit: config.MONEY_AGENT_LIMIT } satisfies RouteLimitConfig,
      bodyLimit: 1024,
      schema: {
        operationId: "initiateCmsDeposition",
        headers: idempotencyHeadersSchema,
        body: cmsDepositionRequestSchema.extend({ tpin: tpinSchema }),
        response: {
          200: responseSchema,
          201: responseSchema,
          202: pendingSchema,
          ...routeErrors,
          500: moneyProblemSchema,
        },
      },
    },
    async (r, reply) => {
      const id = agentId(r);
      const key = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      const { tpin, ...input } = r.body;
      await factors.verifyTpin(session(r), tpin, { requestId: r.id, ip: r.ip }, key);
      return moneyResponse(r, reply, () =>
        submitMoney({
          agentId: id,
          key,
          operation,
          input,
          audit: (clientRef) => ({
            ...audit(r, operation, clientRef),
            meta: { total: input.expectedTotal },
          }),
          reply,
          schema: responseSchema,
          present: (resource) => present(r, resource),
          conflictMessage: "Cash pickup details changed",
          submit: async (clientRef) => {
            const result = await amountCall(() =>
              callMoneySubmit(() =>
                core.initiateCmsDeposition(id, { ...input, clientRef }, requestContext(r)),
              ),
            );
            return { resource: present(r, result.deposition), replayed: result.replayed };
          },
        }),
      );
    },
  );

  api.get(
    "/depositions/by-key/:key",
    {
      schema: {
        operationId: "findCmsDeposition",
        params: z.object({ key: z.uuid() }),
        response: { 200: z.object({ deposition: responseSchema.nullable() }), ...routeErrors },
      },
    },
    async (r, reply) => {
      reply.header("Cache-Control", "no-store");
      const id = agentId(r);
      const row = await idem.find(id, normalizeIdempotencyKey(r.params.key));
      if (row?.operation !== operation || !row.resourceId) return { deposition: null };
      const result = await coreCall(async () => {
        try {
          return await core.getCmsDeposition(id, row.resourceId!, requestContext(r));
        } catch (error) {
          if (
            error instanceof CoreProblemError &&
            error.status === 404 &&
            error.code === "CMS_PAYMENT_NOT_FOUND"
          )
            return null;
          throw error;
        }
      });
      return { deposition: result && present(r, result) };
    },
  );

  api.get(
    "/depositions/:id",
    {
      schema: {
        operationId: "getCmsDeposition",
        params: cmsPaymentIdSchema,
        response: { 200: responseSchema, ...routeErrors },
      },
    },
    async (r, reply) => {
      reply.header("Cache-Control", "no-store");
      const result = await coreCall(() =>
        core.getCmsDeposition(agentId(r), r.params.id, requestContext(r)),
      );
      return present(r, result);
    },
  );

  api.post(
    "/depositions/:id/verify",
    {
      config: { bucket: "deposition-verify", limit: 15 } satisfies RouteLimitConfig,
      bodyLimit: 1024,
      schema: {
        operationId: "verifyCmsDeposition",
        params: cmsPaymentIdSchema,
        body: cmsDepositionVerifySchema,
        response: {
          200: responseSchema,
          202: pendingSchema,
          ...routeErrors,
          500: moneyProblemSchema,
        },
      },
    },
    (r, reply) =>
      moneyResponse(r, reply, async () => {
        const integrity = getRequestIntegrity();
        const locationCheck = getRequestLocationCheck();
        if (database.db && (integrity || locationCheck)) {
          await database.db
            .insert(moneySubmissions)
            .values({
              id: randomUUID(),
              agentId: agentId(r),
              operation: "cms.deposition.verify",
              geo: getRequestGeo(),
              integrity: integrity ?? null,
              locationCheck: locationCheck ?? null,
              createdAt: new Date(),
            })
            .catch(() => {});
        }
        const result = await coreCall(() =>
          callMoneySubmit(() =>
            core.verifyCmsDeposition(agentId(r), r.params.id, r.body, requestContext(r)),
          ),
        );
        return present(r, result);
      }),
  );

  api.post(
    "/depositions/:id/resend",
    {
      config: { bucket: "deposition-resend", limit: 6 } satisfies RouteLimitConfig,
      bodyLimit: 1024,
      schema: {
        operationId: "resendCmsDepositionOtp",
        params: cmsPaymentIdSchema,
        body: cmsDepositionResendSchema,
        response: { 200: responseSchema, ...routeErrors },
      },
    },
    async (r) => {
      const result = await coreCall(() =>
        core.resendCmsDepositionOtp(agentId(r), r.params.id, r.body, requestContext(r)),
      );
      return present(r, result);
    },
  );
}
