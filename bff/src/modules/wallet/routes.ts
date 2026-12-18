import { and, eq, inArray } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  paymentServiceCodeSchema,
  statementPageSchema,
  statementQuerySchema,
  walletSchema,
} from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { transactions } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import { sortStatement, walletStatementSort } from "./statement-sort.js";

const statementItemSchema = statementPageSchema.shape.items.element
  .omit({ transactionId: true })
  .extend({
    transactionReference: z.uuid().nullable(),
    service: paymentServiceCodeSchema.nullable(),
  });

export async function registerWalletRoutes(
  app: FastifyInstance,
  deps: {
    factors: Pick<ReturnType<typeof createFactorService>, "current"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    core: CoreClient;
    database?: Database;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  const errors = {
    401: problemSchema,
    403: problemSchema,
    404: problemSchema,
    422: problemSchema,
    503: problemSchema,
  };
  const context = (r: { id: string; headers: import("node:http").IncomingHttpHeaders }) => ({
    requestId: r.id,
    ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
  });
  async function convert<T>(
    call: () => Promise<T>,
    r: Pick<FastifyRequest, "id" | "headers">,
    reply: import("fastify").FastifyReply,
  ): Promise<T | undefined> {
    try {
      return await call();
    } catch (error) {
      if (
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        (error instanceof CoreProblemError && error.status === 503)
      ) {
        const retry = "retryAfterSeconds" in error ? (error.retryAfterSeconds ?? 1) : 1;
        // Throw rather than send (see bbps/routes.ts); the error handler keeps this header.
        reply.header("Retry-After", String(retry));
        throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
          reason: "CORE_WALLET_READ_UNAVAILABLE",
        });
      }
      if (error instanceof CoreProblemError && error.status === 422)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Unprocessable Content", {
          reason: "WALLET_CORE_STATEMENT_REQUEST_REJECTED",
        });
      if (
        error instanceof CoreProblemError &&
        error.status === 404 &&
        error.code === "WALLET_NOT_FOUND"
      )
        throw new ApplicationError(404, "WALLET_NOT_FOUND", "Wallet not found", {
          reason: "WALLET_CORE_WALLET_MISSING",
        });
      throw error;
    }
  }
  api.get(
    "/wallet",
    {
      schema: {
        operationId: "getWallet",
        response: { 200: walletSchema.omit({ agentId: true }), ...errors },
      },
    },
    async (r, reply) => {
      const { session } = await currentFor(r, true);
      const wallet = await convert(
        () => deps.core.getWallet(session.agentId, context(r)),
        r,
        reply,
      );
      if (!wallet) return;
      return walletSchema.omit({ agentId: true }).parse(wallet);
    },
  );
  api.get(
    "/wallet/statement",
    {
      schema: {
        operationId: "getWalletStatement",
        querystring: statementQuerySchema.extend(walletStatementSort),
        response: {
          200: statementPageSchema.extend({
            items: statementItemSchema.array(),
          }),
          ...errors,
        },
      },
    },
    async (r, reply) => {
      const { session } = await currentFor(r, true);
      const { sort = "date", direction = "desc", ...query } = r.query;
      const read = (params: typeof query) =>
        deps.core.getStatement(session.agentId, params, context(r));
      const page = await convert(
        () =>
          sort === "date" && direction === "desc"
            ? read(query)
            : sortStatement(read, query, sort, direction),
        r,
        reply,
      );
      if (!page) return;
      const coreIds = [
        ...new Set(
          page.items.map((item) => item.transactionId).filter((id): id is string => id !== null),
        ),
      ];
      const byCoreId = new Map<
        string,
        { id: string; service: z.infer<typeof paymentServiceCodeSchema> }
      >();
      if (coreIds.length > 0 && deps.database) {
        const rows = await deps.database.db
          .select({
            id: transactions.id,
            coreId: transactions.coreId,
            service: transactions.service,
          })
          .from(transactions)
          .where(
            and(eq(transactions.agentId, session.agentId), inArray(transactions.coreId, coreIds)),
          );
        for (const row of rows) {
          if (row.coreId) {
            const parsedService = paymentServiceCodeSchema.safeParse(row.service);
            if (parsedService.success) {
              byCoreId.set(row.coreId, { id: row.id, service: parsedService.data });
            }
          }
        }
      }
      return {
        ...page,
        items: page.items.map(({ transactionId, ...item }) => {
          const match = transactionId ? byCoreId.get(transactionId) : undefined;
          return statementItemSchema.parse({
            ...item,
            transactionReference: match?.id ?? null,
            service: match?.service ?? null,
          });
        }),
      };
    },
  );
}
