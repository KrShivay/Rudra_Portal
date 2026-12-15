import type { FastifyContextConfig, FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import {
  idempotencyHeadersSchema,
  routeErrors,
  type createServiceContext,
  type RouteLimitConfig,
} from "../bill-collect/routes.js";
import type { createCreditService } from "../credit/service.js";
import { registerSlipUpload } from "../credit/slip-upload.js";
import { accountsSchema, createCreditSchema, creditViewSchema } from "../credit/types.js";

export type PgCreditService = Pick<
  ReturnType<typeof createCreditService>,
  "accounts" | "uploadSlip" | "create" | "get"
>;

export async function registerPgCreditRoutes(
  app: FastifyInstance,
  deps: {
    credit: PgCreditService;
    context: Pick<ReturnType<typeof createServiceContext>, "agentId" | "session">;
    verifyTpin: Parameters<typeof createServiceContext>[2]["factors"]["verifyTpin"];
    moneyLimit: number;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const { credit, context } = deps;
  const slipLimit = { bucket: "pg-credit-slip", limit: 10 };
  const moneyLimit: FastifyContextConfig & RouteLimitConfig = {
    bucket: "pg-credit-submit",
    limit: deps.moneyLimit,
  };
  api.get(
    "/accounts",
    {
      schema: {
        operationId: "listPgCreditAccounts",
        response: { 200: accountsSchema, ...routeErrors },
      },
    },
    () => credit.accounts(),
  );
  await registerSlipUpload(api, {
    operationId: "uploadPgCreditSlip",
    errors: routeErrors,
    contentTypes: ["image/png", "image/jpeg"],
    unsupported: { code: "PG_CREDIT_UNSUPPORTED_FILE", field: "FIELD_PG_CREDIT_SLIP" },
    config: slipLimit,
    save: (r, type, data) => credit.uploadSlip(context.agentId(r), type, data),
  });
  api.post(
    "/requests",
    {
      config: moneyLimit,
      bodyLimit: 16 * 1024,
      preValidation: (r: FastifyRequest, _reply, done) => {
        r.body ??= {};
        done();
      },
      schema: {
        operationId: "createPgCreditRequest",
        headers: idempotencyHeadersSchema,
        body: createCreditSchema,
        response: { 200: creditViewSchema, 201: creditViewSchema, ...routeErrors },
      },
    },
    async (r, reply) => {
      const { tpin, ...input } = r.body;
      const idempotencyKey = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      await deps.verifyTpin(
        context.session(r),
        tpin,
        { requestId: r.id, ip: r.ip },
        idempotencyKey,
      );
      try {
        const { view, replayed } = await credit.create(input, {
          agentId: context.agentId(r),
          idempotencyKey,
          requestId: r.id,
          ip: r.ip,
          traceparent:
            typeof r.headers.traceparent === "string" ? r.headers.traceparent : undefined,
          wallet: "pg",
        });
        return await reply.code(replayed ? 200 : 201).send({
          ...view,
          message: outcomeMessage("credit", view.state, r.headers["accept-language"]),
        });
      } catch (error) {
        if (error instanceof ApplicationError && error.code === "REQUEST_IN_PROGRESS")
          reply.header("Retry-After", "1");
        throw error;
      }
    },
  );
  api.get(
    "/requests/:id",
    {
      schema: {
        operationId: "getPgCreditRequest",
        params: z.object({ id: z.uuid() }),
        response: { 200: creditViewSchema, ...routeErrors },
      },
    },
    async (r) => {
      const view = await credit.get(context.agentId(r), r.params.id, "pg");
      return {
        ...view,
        message: outcomeMessage("credit", view.state, r.headers["accept-language"]),
      };
    },
  );
}
