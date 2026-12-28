import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import type { requireReportAccess } from "../refunds/access.js";
import type { TransactionService } from "../transactions/types.js";
import type { createSupportRepository } from "./repository.js";
import {
  supportLookupParams,
  supportRemarkBody,
  supportTicketBody,
  supportTicketDetail,
  supportTicketPage,
  supportTicketParams,
  supportTicketQuery,
  supportTicketView,
  supportTransaction,
} from "./schemas.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const submissionLimit = 5;
const windowSeconds = 3600;
const transactionId = z.uuid();
type Access = Pick<Awaited<ReturnType<typeof requireReportAccess>>, "agentId" | "pastServices">;

export async function registerSupportRoutes(
  app: FastifyInstance,
  deps: {
    access: (request: FastifyRequest) => Promise<Access>;
    redis: Pick<Redis, "eval" | "ttl">;
    repository: ReturnType<typeof createSupportRepository>;
    transactions: Pick<TransactionService, "get">;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const access = new WeakMap<FastifyRequest, Access>();
  api.addHook("preValidation", async (request) => {
    access.set(request, await deps.access(request));
  });

  async function lookup(
    { agentId, pastServices }: Access,
    { serviceCode, transactionRef }: z.infer<typeof supportLookupParams>,
  ) {
    if (!pastServices.includes(serviceCode))
      throw new ApplicationError(422, "VALIDATION_ERROR", "Service unavailable", {
        reason: "SUPPORT_LOOKUP_SERVICE_DISABLED",
        fieldErrors: { serviceCode: "FIELD_SUPPORT_SERVICE" },
      });
    const id = transactionId.safeParse(transactionRef);
    const transaction = id.success ? await deps.transactions.get(agentId, id.data) : null;
    if (!transaction || transaction.service !== serviceCode)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Transaction not found", {
        reason: "SUPPORT_LOOKUP_TRANSACTION_UNKNOWN",
        fieldErrors: { transactionRef: "FIELD_SUPPORT_TRANSACTION_NOT_FOUND" },
      });
    return {
      serviceCode,
      transactionRef: transaction.id,
      amount: transaction.amount,
      status: transaction.state,
      createdAt: transaction.createdAt,
    };
  }

  async function limit(agentId: string, action: "create" | "remark", reply: FastifyReply) {
    const key = `rl:support:${action}:${agentId}`;
    const count = Number(
      await deps.redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        windowSeconds,
      ),
    );
    if (count > submissionLimit) {
      reply.header("Retry-After", String(Math.max(1, await deps.redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "SUPPORT_ROUTE_QUOTA_EXCEEDED",
      });
    }
  }

  api.get(
    "/transactions/:serviceCode/:transactionRef",
    {
      schema: {
        operationId: "lookupSupportTransaction",
        params: supportLookupParams,
        response: { 200: supportTransaction, ...errors },
      },
    },
    (request) => lookup(access.get(request)!, request.params),
  );

  api.get(
    "/tickets",
    {
      schema: {
        operationId: "listSupportTickets",
        querystring: supportTicketQuery,
        response: { 200: supportTicketPage, ...errors },
      },
    },
    async (request) => deps.repository.list(access.get(request)!.agentId, request.query.page),
  );

  api.post(
    "/tickets",
    {
      bodyLimit: 16 * 1024,
      schema: {
        operationId: "createSupportTicket",
        body: supportTicketBody,
        response: { 201: supportTicketView, 413: problemSchema, ...errors },
      },
    },
    async (request, reply) => {
      const agent = access.get(request)!;
      const { serviceCode, transactionRef, ...body } = request.body;
      if (Boolean(serviceCode) !== Boolean(transactionRef))
        throw new ApplicationError(422, "VALIDATION_ERROR", "Complete the transaction fields", {
          reason: "SUPPORT_CREATE_TRANSACTION_FIELDS_INCOMPLETE",
          fieldErrors: serviceCode
            ? { transactionRef: "FIELD_SUPPORT_TRANSACTION_REQUIRED" }
            : { serviceCode: "FIELD_SUPPORT_SERVICE" },
        });
      const transaction =
        serviceCode && transactionRef
          ? await lookup(agent, { serviceCode, transactionRef })
          : undefined;
      await limit(agent.agentId, "create", reply);
      const context = { requestId: request.id, ip: request.ip };
      const ticket = transaction
        ? await deps.repository.create(agent.agentId, body, context, transaction)
        : await deps.repository.create(agent.agentId, body, context);
      return reply.code(201).send(ticket);
    },
  );

  api.get(
    "/tickets/:id",
    {
      schema: {
        operationId: "getSupportTicket",
        params: supportTicketParams,
        response: { 200: supportTicketDetail, 404: problemSchema, ...errors },
      },
    },
    (request) => deps.repository.get(access.get(request)!.agentId, request.params.id),
  );

  api.post(
    "/tickets/:id/remarks",
    {
      bodyLimit: 16 * 1024,
      schema: {
        operationId: "addSupportRemark",
        params: supportTicketParams,
        body: supportRemarkBody,
        response: {
          201: supportTicketDetail,
          404: problemSchema,
          409: problemSchema,
          413: problemSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      const { agentId } = access.get(request)!;
      await limit(agentId, "remark", reply);
      const ticket = await deps.repository.addRemark(
        agentId,
        request.params.id,
        request.body.text,
        {
          requestId: request.id,
          ip: request.ip,
        },
      );
      return reply.code(201).send(ticket);
    },
  );
}
