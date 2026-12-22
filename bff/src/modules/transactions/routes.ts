import { assertRealRequestLocation } from "../../platform/location.js";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { bbpsDetailsSchema, bcDetailsSchema } from "../../core/contract/schemas.js";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { entitlements, transactions } from "../../platform/db-schema.js";
import { createIdempotencyStore, normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { hasAepsAuthRejection, type createAepsReceiptReader } from "../aeps/receipts.js";
import type { BbpsCatalogue } from "../bbps/catalogue.js";
import type { createBbpsReceiptReader } from "../bbps/receipts.js";
import type { DmtQuotes } from "../dmt/quotes.js";
import type { createDmtReceiptReader } from "../dmt/receipts.js";
import {
  ApplicationError,
  logRequestFailure,
  mapRequestError,
  problemSchema,
} from "../../platform/errors.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import { sessionCookie, type Session, type createSessionStore } from "../../platform/session.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import type { createRechargeReceiptReader } from "../recharge/receipts.js";
import { settlementAccountNotReadyProblem } from "../settlement/accounts.js";
import type { createSettlementReceiptReader } from "../settlement/receipts.js";
import { validateTransactionDetails } from "./details.js";
import {
  listTransactionHistory,
  transactionHistoryPage,
  transactionHistoryQuery,
} from "./history.js";
import type { createSseHub } from "./events.js";
import {
  createTransactionBodySchema,
  createTransactionRequestSchema,
  transactionViewSchema,
  transactionDetailViewSchema,
  type TransactionService,
  type TransactionView,
} from "./types.js";

function withChunkMessages(view: TransactionView, language: string | undefined) {
  if (!view.dmtChunks) return view;
  return {
    ...view,
    dmtChunks: view.dmtChunks.map((chunk) => ({
      ...chunk,
      message: outcomeMessage("bc", chunk.state, language, chunk.reasonCode ?? undefined),
    })),
  };
}

export async function registerTransactionRoutes(
  app: FastifyInstance,
  deps: {
    config: Config;
    redis: Redis;
    database: Database;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    sessions: Pick<ReturnType<typeof createSessionStore>, "peek">;
    service: TransactionService;
    bbps: BbpsCatalogue;
    dmtQuotes: DmtQuotes;
    readAepsReceipt: ReturnType<typeof createAepsReceiptReader>;
    readBbpsReceipt: ReturnType<typeof createBbpsReceiptReader>;
    readDmtReceipt: ReturnType<typeof createDmtReceiptReader>;
    readReceipt: ReturnType<typeof createRechargeReceiptReader>;
    readSettlementReceipt: ReturnType<typeof createSettlementReceiptReader>;
    hub: ReturnType<typeof createSseHub>;
    core?: Pick<CoreClient, "getRefund">;
  },
  appSurface = false,
) {
  const idem = createIdempotencyStore(deps.database, deps.redis, deps.config.IDEMPOTENCY_LOCK_MS);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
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
  if (!appSurface) api.addHook("preClose", async () => deps.hub.close());
  const authorized = new WeakMap<object, { session: Session; blockedUntil: Date | null }>();
  const setupError = (required: string[]) =>
    new ApplicationError(
      403,
      required.every((item) => item === "tpin_setup") ? "TPIN_SETUP_REQUIRED" : "SETUP_REQUIRED",
      "Account setup required",
      { reason: "TRANSACTIONS_ACCOUNT_SETUP_INCOMPLETE", required },
    );
  api.post(
    "/transactions",
    {
      bodyLimit: 64 * 1024,
      // Route preValidation runs after the global CSRF/Origin check, so rejected writes never
      // reach the session or money quota checks.
      preValidation: async (r, reply) => {
        const body = r.body as { service?: unknown; details?: unknown } | null;
        if (body?.service !== "aeps") {
          const bodyBytes = Number(
            r.headers["content-length"] ?? Buffer.byteLength(JSON.stringify(r.body ?? null)),
          );
          if (bodyBytes > 16 * 1024)
            throw new ApplicationError(413, "PAYLOAD_TOO_LARGE", "Payload Too Large", {
              reason: "TRANSACTIONS_REQUEST_BODY_TOO_LARGE",
            });
        }
        const { session, profile } = await currentFor(r, true, true);
        if (profile.required.length) throw setupError(profile.required);
        const count = Number(
          await deps.redis.eval(
            `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`,
            1,
            `rl:money:${session.agentId}`,
            deps.config.MONEY_WINDOW_SECONDS,
          ),
        );
        if (count > deps.config.MONEY_AGENT_LIMIT) {
          const ttl = await deps.redis.ttl(`rl:money:${session.agentId}`);
          reply.header("Retry-After", String(Math.max(1, ttl)));
          throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
            reason: "TRANSACTIONS_SUBMISSION_QUOTA_EXCEEDED",
          });
        }
        // Give malformed service detail objects the same field errors as invalid fields.
        if (
          (body?.service === "recharge" ||
            body?.service === "bbps" ||
            body?.service === "bc" ||
            body?.service === "aeps" ||
            body?.service === "settlement") &&
          !createTransactionBodySchema.shape.details.safeParse(body.details).success
        )
          validateTransactionDetails(body.service, body.details);
        authorized.set(r.raw, { session, blockedUntil: profile.moneyBlockedUntil });
      },
      schema: {
        operationId: "createTransaction",
        headers: z
          .object({ "idempotency-key": z.uuid(), traceparent: z.string().optional() })
          .passthrough(),
        body: createTransactionRequestSchema,
        response: {
          200: transactionViewSchema,
          201: transactionViewSchema,
          ...errors,
          409: settlementAccountNotReadyProblem,
        },
      },
    },
    async (r, reply) => {
      const { service, details } = r.body;
      // AePS enquiries use the transaction endpoint but do not move money.
      if (service !== "aeps" || !["balance", "mini_statement"].includes(String(details.kind)))
        assertRealRequestLocation();
      const { session, blockedUntil } = authorized.get(r.raw)!;
      const enabled = await deps.database.db
        .select({ enabled: entitlements.enabled })
        .from(entitlements)
        .where(
          and(
            eq(entitlements.agentId, session.agentId),
            eq(entitlements.serviceCode, r.body.service),
          ),
        )
        .limit(1);
      if (!enabled[0]?.enabled)
        throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", {
          reason: "TRANSACTIONS_SERVICE_DISABLED",
        });
      if (blockedUntil && blockedUntil.getTime() > Date.now()) {
        reply.header(
          "Retry-After",
          String(Math.ceil((blockedUntil.getTime() - Date.now()) / 1000)),
        );
        throw new ApplicationError(
          403,
          "MONEY_COOLDOWN",
          "Money transactions temporarily blocked",
          { reason: "TRANSACTIONS_MONEY_COOLDOWN_ACTIVE" },
        );
      }
      // Verified on every request, including idempotent retries; never hashed, stored or logged.
      const { tpin, ...body } = r.body;
      validateTransactionDetails(body.service, body.details);
      const idempotencyKey = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      await deps.factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, idempotencyKey);
      const context = {
        requestId: r.id,
        ...(r.headers.traceparent ? { traceparent: r.headers.traceparent } : {}),
      };
      let result: Awaited<ReturnType<TransactionService["create"]>>;
      try {
        // Replays use the original intent even when its fetched bill has since expired.
        if (body.service === "bbps" && !(await idem.find(session.agentId, idempotencyKey))) {
          try {
            await deps.bbps.validatePayment(
              session.agentId,
              bbpsDetailsSchema.parse(body.details),
              body.amount,
            );
          } catch (error) {
            if (
              error instanceof CoreUnavailableError ||
              error instanceof CoreOutcomeUnknownError ||
              (error instanceof CoreProblemError && error.status >= 500)
            )
              throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
                reason: "CORE_TRANSACTION_READ_UNAVAILABLE",
              });
            throw error;
          }
        }
        // Core would reject a bad quote only after the BFF row exists, so check it here first.
        if (body.service === "bc" && !(await idem.find(session.agentId, idempotencyKey))) {
          const details = bcDetailsSchema.parse(body.details);
          if (details.kind === "transfer")
            await deps.dmtQuotes.validateTransfer(session.agentId, details, body.amount);
        }
        result = await deps.service.create({
          ...body,
          agentId: session.agentId,
          idempotencyKey,
          ...context,
          ip: r.ip,
        });
      } catch (error) {
        if (
          error instanceof ApplicationError &&
          (error.status === 503 || error.code === "REQUEST_IN_PROGRESS")
        ) {
          const retry =
            "retryAfterSeconds" in error && typeof error.retryAfterSeconds === "number"
              ? error.retryAfterSeconds
              : 1;
          const problem = mapRequestError(error, r);
          logRequestFailure(r, problem, error);
          return reply
            .header("Retry-After", String(retry))
            .code(error.status)
            .type("application/problem+json")
            .send(problem);
        }
        throw error;
      }
      if (
        body.service === "aeps" &&
        result.transaction.reason?.code === "CORE_REJECTED" &&
        (await hasAepsAuthRejection(deps.database, result.transaction.id))
      ) {
        throw new ApplicationError(
          409,
          "AGENT_AUTH_REQUIRED",
          "Authenticate with your fingerprint before making an AePS transaction",
          { reason: "TRANSACTIONS_AEPS_AGENT_AUTH_MISSING" },
        );
      }
      const message = outcomeMessage(
        result.transaction.service,
        result.transaction.state,
        r.headers["accept-language"],
        result.transaction.reason?.code,
      );
      return reply
        .code(result.replayed ? 200 : 201)
        .send({ ...withChunkMessages(result.transaction, r.headers["accept-language"]), message });
    },
  );
  // The portal SSE hub revalidates a cookie session throughout the connection.
  if (!appSurface) {
    api.get(
      "/transactions/events",
      {
        schema: {
          operationId: "streamTransactions",
          querystring: z.object({ geo: z.string().optional() }),
          response: { ...errors },
        },
      },
      async (r, reply) => {
        const id = r.cookies[sessionCookie];
        const { session } = await deps.factors.current(id, true);
        await deps.hub.open(session.agentId, id!, reply.raw, deps.sessions.peek);
        reply.hijack();
        reply
          .header("Content-Type", "text/event-stream")
          .header("Cache-Control", "no-store")
          .header("X-Accel-Buffering", "no");
        for (const [name, value] of Object.entries(reply.getHeaders()))
          if (value !== undefined) reply.raw.setHeader(name, value);
        reply.raw.writeHead(200);
        reply.raw.write(": connected\n\n");
      },
    );
  }
  api.get(
    "/transactions",
    {
      schema: {
        operationId: "listTransactions",
        querystring: transactionHistoryQuery,
        response: { 200: transactionHistoryPage, ...errors },
      },
    },
    async (r) => {
      const { session } = await currentFor(r, true);
      return listTransactionHistory(deps.database, session.agentId, r.query);
    },
  );
  api.get(
    "/transactions/:id",
    {
      schema: {
        operationId: "getTransaction",
        params: z.object({ id: z.uuid() }),
        response: { 200: transactionDetailViewSchema, ...errors },
      },
    },
    async (r) => {
      const { session } = await currentFor(r, true);
      const transaction = await deps.service.get(session.agentId, r.params.id);
      if (!transaction)
        throw new ApplicationError(404, "TRANSACTION_NOT_FOUND", "Transaction not found", {
          reason: "TRANSACTIONS_DETAIL_NOT_FOUND",
        });
      const view = withChunkMessages(transaction, r.headers["accept-language"]);
      let relatedRefundId: string | null = null;
      let relatedRefundReference: string | null = null;
      if (
        deps.core &&
        view.state === "reversed" &&
        ["recharge", "bbps", "bc", "settlement"].includes(view.service)
      ) {
        const [row] = await deps.database.db
          .select({ coreId: transactions.coreId })
          .from(transactions)
          .where(and(eq(transactions.agentId, session.agentId), eq(transactions.id, view.id)))
          .limit(1);
        if (row?.coreId) {
          try {
            const refund = await deps.core.getRefund(session.agentId, row.coreId, {
              requestId: r.id,
              ...(typeof r.headers.traceparent === "string"
                ? { traceparent: r.headers.traceparent }
                : {}),
            });
            relatedRefundId = row.coreId;
            relatedRefundReference = refund.refundReference ?? null;
          } catch {
            relatedRefundId = null;
            relatedRefundReference = null;
          }
        }
      }
      const message = outcomeMessage(
        view.service,
        view.state,
        r.headers["accept-language"],
        view.reason?.code,
      );
      if (view.service === "recharge" && view.state === "success") {
        const receipt = await deps.readReceipt(session.agentId, view.id);
        if (receipt) return { ...view, message, receipt, relatedRefundId, relatedRefundReference };
      }
      if (view.service === "bbps" && view.state === "success") {
        const bbpsReceipt = await deps.readBbpsReceipt(session.agentId, view.id, {
          requestId: r.id,
        });
        if (bbpsReceipt)
          return { ...view, message, bbpsReceipt, relatedRefundId, relatedRefundReference };
      }
      if (view.service === "aeps" && view.state === "success") {
        const aepsReceipt = await deps.readAepsReceipt(session.agentId, view.id, {
          requestId: r.id,
        });
        if (aepsReceipt)
          return { ...view, message, aepsReceipt, relatedRefundId, relatedRefundReference };
      }
      if (view.service === "bc" && view.state === "success" && (view.dmtChunks?.length ?? 0) <= 1) {
        const dmtReceipt = await deps.readDmtReceipt(session.agentId, view.id, {
          requestId: r.id,
        });
        if (dmtReceipt)
          return { ...view, message, dmtReceipt, relatedRefundId, relatedRefundReference };
      }
      if (view.service === "settlement" && view.state === "success") {
        const settlementReceipt = await deps.readSettlementReceipt(session.agentId, view.id);
        if (settlementReceipt)
          return { ...view, message, settlementReceipt, relatedRefundId, relatedRefundReference };
      }
      return { ...view, message, relatedRefundId, relatedRefundReference };
    },
  );
}
