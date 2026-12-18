import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  createSubAgentSchema,
  subAgentDetailSchema,
  subAgentInputSchema,
  subAgentPageSchema,
  subAgentParamsSchema,
  subAgentQuerySchema,
  subAgentServicesInputSchema,
  subAgentStatesSchema,
  subAgentStatusInputSchema,
  type SubAgentDetail,
} from "../../core/contract/subagents.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { selectMessageLanguage, userMessage } from "../../platform/messages/index.js";
import {
  createIdempotencyStore,
  normalizeIdempotencyKey,
  requestHash,
} from "../../platform/idempotency.js";
import { sessionCookie } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const subAgentResponseSchema = subAgentDetailSchema.extend({ message: z.string().optional() });
const coreMessages = new Map([
  ["SUBAGENT_NOT_MANAGER", "Sub-agent management is not available for this account"],
  ["SUBAGENT_NOT_FOUND", "Sub-agent not found"],
  ["SUBAGENT_MOBILE_REGISTERED", "This mobile number is already registered"],
  ["SUBAGENT_STATE_INVALID", "Choose a valid state"],
  ["SUBAGENT_PIN_INVALID", "Enter a valid PIN code"],
  ["SUBAGENT_SERVICE_NOT_ALLOWED", "You can only enable services you have yourself"],
  ["SUBAGENT_LIMIT_TOO_HIGH", "The limit cannot be higher than your own limit"],
  ["SUBAGENT_STATUS_LOCKED", "A pending sub-agent cannot be activated or deactivated yet"],
  ["IDEMPOTENCY_CONFLICT", "Idempotency conflict"],
]);
const tpinSchema = z
  .string()
  .regex(/^\d{6}$/)
  .optional();
const writeHeaders = z
  .object({ "idempotency-key": z.uuid(), traceparent: z.string().optional() })
  .passthrough();
const rate = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;
const readLimit = 120;
const writeLimit = 30;
const windowSeconds = 60;

async function coreSubAgentCall<T>(load: () => Promise<T>, reply?: FastifyReply) {
  try {
    return await load();
  } catch (error) {
    if (
      reply &&
      (error instanceof CoreProblemError || error instanceof CoreUnavailableError) &&
      error.retryAfterSeconds !== undefined
    )
      reply.header("Retry-After", String(error.retryAfterSeconds));
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (message && error.code === "IDEMPOTENCY_CONFLICT")
        throw new ApplicationError(error.status, "IDEMPOTENCY_CONFLICT", message, {
          reason: "CORE_SUBAGENT_IDEMPOTENCY_CONFLICT",
        });
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "SUBAGENTS_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
        reason: "SUBAGENTS_CORE_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
        reason: "CORE_SUBAGENT_CALL_UNAVAILABLE",
      });
    throw error;
  }
}

type Deps = {
  core: Pick<
    CoreClient,
    | "listSubAgentStates"
    | "listSubAgents"
    | "createSubAgent"
    | "getSubAgent"
    | "setSubAgentStatus"
    | "updateSubAgentServices"
  >;
  database: Database;
  redis: Redis;
  config: Config;
  factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin">;
};
type Access = {
  agentId: string;
  session: Awaited<ReturnType<Deps["factors"]["current"]>>["session"];
};

export async function registerSubAgentRoutes(app: FastifyInstance, deps: Deps) {
  const { core, redis, config } = deps;
  const idem = createIdempotencyStore(deps.database, redis, config.IDEMPOTENCY_LOCK_MS, app.log);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const access = new WeakMap<FastifyRequest, Access>();
  const context = (r: FastifyRequest) => ({
    requestId: r.id,
    ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
  });
  // Only distributors manage sub-agents. The active-session guard also rejects half-logged-in
  // sessions, so a pending second factor cannot reach these routes.
  api.addHook("preValidation", async (request, reply) => {
    const write = request.method !== "GET";
    const { session, profile } = await deps.factors.current(request.cookies[sessionCookie], true);
    if (profile.role !== "distributor")
      throw new ApplicationError(
        403,
        "SUBAGENT_NOT_MANAGER",
        coreMessages.get("SUBAGENT_NOT_MANAGER")!,
        { reason: "SUBAGENTS_MANAGER_ROLE_REQUIRED" },
      );
    if (write && profile.required.length) {
      const only = profile.required.every((item) => item === "tpin_setup");
      throw new ApplicationError(
        403,
        only ? "TPIN_SETUP_REQUIRED" : "SETUP_REQUIRED",
        "Account setup required",
        { reason: "SUBAGENTS_ACCOUNT_SETUP_INCOMPLETE", required: profile.required },
      );
    }
    const key = `rl:subagents:${write ? "write" : "read"}:${session.agentId}`;
    const count = Number(await redis.eval(rate, 1, key, windowSeconds));
    if (count > (write ? writeLimit : readLimit)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "SUBAGENTS_ROUTE_QUOTA_EXCEEDED",
      });
    }
    access.set(request, { agentId: session.agentId, session });
  });

  // One write path for create, status and services: TPIN on every call (retries included), a
  // stored idempotency key, an audit row without personal data, then the Core call.
  async function write(
    r: FastifyRequest,
    reply: FastifyReply,
    spec: {
      operation: string;
      tpin: string | undefined;
      // Everything the caller chose, for the request hash.
      input: unknown;
      resourceId?: string;
      audit: Record<string, string | number | boolean | undefined>;
      run: (
        agentId: string,
        clientRef: string,
      ) => Promise<{ value: SubAgentDetail; created?: boolean }>;
    },
  ) {
    const { agentId, session } = access.get(r)!;
    const key = normalizeIdempotencyKey(
      (r.headers as { "idempotency-key": string })["idempotency-key"],
    );
    // Verified on every request, including idempotent retries; never hashed, stored or logged.
    await deps.factors.verifyTpin(session, spec.tpin, { requestId: r.id, ip: r.ip }, key);
    const hash = requestHash(spec.input);
    const token = await idem.acquire(agentId, key);
    if (!token) {
      reply.header("Retry-After", "1");
      throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress", {
        reason: "SUBAGENT_REQUEST_IDEMPOTENCY_LOCK_HELD",
      });
    }
    const creates = spec.resourceId === undefined;
    try {
      let clientRef: string;
      let replayed = false;
      const existing = await idem.find(agentId, key);
      if (existing) {
        if (
          existing.operation !== spec.operation ||
          existing.requestHash !== hash ||
          !existing.resourceId
        )
          throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict", {
            reason: "SUBAGENT_REQUEST_REPLAY_MISMATCH",
          });
        clientRef = existing.resourceId;
        replayed = true;
      } else {
        clientRef = spec.resourceId ?? randomUUID();
        const at = new Date();
        await deps.database.db.transaction(async (tx) => {
          await idem.insert(tx, {
            agentId,
            key,
            operation: spec.operation,
            requestHash: hash,
            resourceId: clientRef,
            responseStatus: creates ? 201 : 200,
            createdAt: at,
            expiresAt: new Date(at.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
          });
          await tx.insert(auditLog).values({
            actorId: agentId,
            action: spec.operation,
            ip: r.ip,
            requestId: r.id,
            meta: { ...spec.audit, ...(creates ? { clientRef } : {}) },
          });
        });
      }
      try {
        // A replayed status or services change returns the current record instead of applying
        // an old change on top of a newer one.
        const message = userMessage(
          creates ? "SUBAGENT_CREATED" : "SUBAGENT_UPDATED",
          selectMessageLanguage(r.headers["accept-language"]),
        );
        if (replayed && !creates) {
          const current = await coreSubAgentCall(
            () => core.getSubAgent(agentId, spec.resourceId!, context(r)),
            reply,
          );
          return await reply.code(200).send({ ...current, message });
        }
        const result = await spec.run(agentId, clientRef);
        return await reply
          .code(result.created === false || replayed ? 200 : creates ? 201 : 200)
          .send({ ...result.value, message });
      } catch (error) {
        // A Core rejection means nothing changed: free the key. For a create, a 503 keeps it, so
        // a retry re-sends the same clientRef and Core replays instead of creating twice.
        if (!replayed && error instanceof ApplicationError && (!creates || error.status !== 503))
          await idem.delete(agentId, key);
        throw error;
      }
    } finally {
      await idem.release(agentId, key, token);
    }
  }

  api.get(
    "/states",
    {
      schema: {
        operationId: "listSubAgentStates",
        response: { 200: subAgentStatesSchema, ...errors },
      },
    },
    (r, reply) =>
      coreSubAgentCall(() => core.listSubAgentStates(access.get(r)!.agentId, context(r)), reply),
  );

  api.get(
    "/",
    {
      schema: {
        operationId: "listSubAgents",
        querystring: subAgentQuerySchema,
        response: { 200: subAgentPageSchema, ...errors },
      },
    },
    (r, reply) =>
      coreSubAgentCall(
        () => core.listSubAgents(access.get(r)!.agentId, r.query, context(r)),
        reply,
      ),
  );

  api.get(
    "/:id",
    {
      schema: {
        operationId: "getSubAgent",
        params: subAgentParamsSchema,
        response: { 200: subAgentDetailSchema, ...errors },
      },
    },
    (r, reply) =>
      coreSubAgentCall(
        () => core.getSubAgent(access.get(r)!.agentId, r.params.id, context(r)),
        reply,
      ),
  );

  api.post(
    "/",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "createSubAgent",
        headers: writeHeaders,
        // Optional so a missing TPIN maps to TPIN_REQUIRED, like the money writes.
        body: subAgentInputSchema.extend({ tpin: tpinSchema }),
        response: { 200: subAgentResponseSchema, 201: subAgentResponseSchema, ...errors },
      },
    },
    async (r, reply) => {
      const { tpin, ...input } = r.body;
      return write(r, reply, {
        operation: "subagent.created",
        tpin,
        input,
        audit: { state: input.state },
        async run(agentId, clientRef) {
          const body = createSubAgentSchema.parse({ ...input, clientRef });
          const result = await coreSubAgentCall(
            () => core.createSubAgent(agentId, body, context(r)),
            reply,
          );
          return { value: result.subAgent, created: !result.replayed };
        },
      });
    },
  );

  api.put(
    "/:id/status",
    {
      bodyLimit: 2 * 1024,
      schema: {
        operationId: "setSubAgentStatus",
        headers: writeHeaders,
        params: subAgentParamsSchema,
        body: subAgentStatusInputSchema.extend({ tpin: tpinSchema }),
        response: { 200: subAgentResponseSchema, ...errors },
      },
    },
    async (r, reply) => {
      const { tpin, ...input } = r.body;
      const { id } = r.params;
      return write(r, reply, {
        operation: "subagent.status.set",
        tpin,
        input: { id, ...input },
        resourceId: id,
        // The reason is free text and may name a person, so only its presence is recorded.
        audit: { subAgentId: id, status: input.status, reason: input.reason !== undefined },
        async run(agentId) {
          return {
            value: await coreSubAgentCall(
              () => core.setSubAgentStatus(agentId, id, input, context(r)),
              reply,
            ),
          };
        },
      });
    },
  );

  api.put(
    "/:id/services",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "updateSubAgentServices",
        headers: writeHeaders,
        params: subAgentParamsSchema,
        body: subAgentServicesInputSchema.extend({ tpin: tpinSchema }),
        response: { 200: subAgentResponseSchema, ...errors },
      },
    },
    async (r, reply) => {
      const { tpin, ...input } = r.body;
      const { id } = r.params;
      return write(r, reply, {
        operation: "subagent.services.updated",
        tpin,
        input: { id, ...input },
        resourceId: id,
        audit: {
          subAgentId: id,
          services: input.services.length,
          limitChanged: input.limit !== undefined,
        },
        async run(agentId) {
          return {
            value: await coreSubAgentCall(
              () => core.updateSubAgentServices(agentId, id, input, context(r)),
              reply,
            ),
          };
        },
      });
    },
  );
}
