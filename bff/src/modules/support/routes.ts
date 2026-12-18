import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { sessionCookie } from "../../platform/session.js";
import type { createSupportRepository } from "./repository.js";
import {
  supportTicketBody,
  supportTicketPage,
  supportTicketQuery,
  supportTicketView,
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

export async function registerSupportRoutes(
  app: FastifyInstance,
  deps: {
    current: (id: string | undefined) => Promise<{ session: { agentId: string } }>;
    redis: Pick<Redis, "eval" | "ttl">;
    repository: ReturnType<typeof createSupportRepository>;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const agents = new WeakMap<FastifyRequest, string>();
  api.addHook("preValidation", async (request) => {
    const { session } = await deps.current(request.cookies[sessionCookie]);
    agents.set(request, session.agentId);
  });

  api.get(
    "/tickets",
    {
      schema: {
        operationId: "listSupportTickets",
        querystring: supportTicketQuery,
        response: { 200: supportTicketPage, ...errors },
      },
    },
    async (request) => deps.repository.list(agents.get(request)!, request.query.page),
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
      const agentId = agents.get(request)!;
      const key = `rl:support:create:${agentId}`;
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
      const ticket = await deps.repository.create(agentId, request.body, {
        requestId: request.id,
        ip: request.ip,
      });
      return reply.code(201).send(ticket);
    },
  );
}
