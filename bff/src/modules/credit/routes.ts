import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import type { Session } from "../../platform/session.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import {
  cashBranchPageSchema,
  cashBranchQuerySchema,
  depositBanksSchema,
} from "./deposit-schemas.js";
import type { createCreditService } from "./service.js";
import { registerSlipUpload } from "./slip-upload.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import {
  accountsSchema,
  createCreditSchema,
  creditListQuerySchema,
  creditPageSchema,
  creditViewSchema,
  creditTpinSchema,
  editCreditSchema,
} from "./types.js";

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
const idParams = z.object({ id: z.uuid() });
const idempotentHeaders = z
  .object({ "idempotency-key": z.uuid(), traceparent: z.string().optional() })
  .passthrough();

type CreditApi = Pick<
  ReturnType<typeof createCreditService>,
  | "isPasswordLocked"
  | "accounts"
  | "depositBanks"
  | "depositBranches"
  | "uploadSlip"
  | "create"
  | "edit"
  | "get"
  | "list"
  | "cancel"
>;

export async function registerCreditRoutes(
  app: FastifyInstance,
  {
    config,
    redis,
    factors,
    service,
  }: {
    config: Config;
    redis: Redis;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    service: CreditApi;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(factors.current, factors.currentFor);
  const authorized = new WeakMap<FastifyRequest, Session>();

  async function authorize(r: FastifyRequest) {
    const { session, profile, identity } = await currentFor(r, true, true);
    if (identity.pinLocked || (await service.isPasswordLocked(session.agentId)))
      throw new ApplicationError(403, "ACCOUNT_LOCKED", "Account locked", {
        reason: "CREDIT_ACCOUNT_LOCKED",
      });
    const { required } = profile;
    if (required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        reason: "CREDIT_ACCOUNT_SETUP_INCOMPLETE",
        required,
      });
    authorized.set(r, session);
  }

  function writeGuard(quota: string, max: number, window: number) {
    return async (r: FastifyRequest, reply: FastifyReply) => {
      await authorize(r);
      const key = `rl:${quota}:${authorized.get(r)!.agentId}`;
      const count = Number(
        await redis.eval(
          "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
          1,
          key,
          window,
        ),
      );
      if (count > max) {
        reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
        throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
          reason: "CREDIT_SUBMISSION_QUOTA_EXCEEDED",
        });
      }
    };
  }
  const moneyWrite = writeGuard("money", config.MONEY_AGENT_LIMIT, config.MONEY_WINDOW_SECONDS);
  const requestWrite = async (r: FastifyRequest, reply: FastifyReply) => {
    r.body ??= {};
    await moneyWrite(r, reply);
  };

  api.get(
    "/accounts",
    {
      preValidation: authorize,
      schema: { operationId: "getCreditAccounts", response: { 200: accountsSchema, ...errors } },
    },
    async () => service.accounts(),
  );

  api.get(
    "/deposit-banks",
    {
      preValidation: authorize,
      schema: {
        operationId: "listCreditDepositBanks",
        response: { 200: depositBanksSchema, ...errors },
      },
    },
    async () => service.depositBanks(),
  );

  api.get(
    "/deposit-banks/:id/branches",
    {
      preValidation: authorize,
      schema: {
        operationId: "listCreditDepositBranches",
        params: idParams,
        querystring: cashBranchQuerySchema,
        response: { 200: cashBranchPageSchema, ...errors },
      },
    },
    async (r) => service.depositBranches(r.params.id, r.query),
  );

  await registerSlipUpload(api, {
    operationId: "uploadCreditSlip",
    preValidation: writeGuard("credit-slip", 10, 600),
    errors,
    save: (r, type, data) => service.uploadSlip(authorized.get(r)!.agentId, type, data),
  });

  api.post(
    "/requests",
    {
      bodyLimit: 16 * 1024,
      preValidation: requestWrite,
      schema: {
        operationId: "createCreditRequest",
        headers: idempotentHeaders,
        body: createCreditSchema,
        response: { 200: creditViewSchema, 201: creditViewSchema, ...errors },
      },
    },
    async (r, reply) => {
      try {
        const session = authorized.get(r)!;
        const { tpin, ...input } = r.body;
        const idempotencyKey = normalizeIdempotencyKey(r.headers["idempotency-key"]);
        await factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, idempotencyKey);
        const result = await service.create(input, {
          agentId: session.agentId,
          idempotencyKey,
          traceparent: r.headers.traceparent,
          requestId: r.id,
          ip: r.ip,
        });
        const view = {
          ...result.view,
          message: outcomeMessage("credit", result.view.state, r.headers["accept-language"]),
        };
        return await reply.code(result.replayed ? 200 : 201).send(view);
      } catch (error) {
        if (error instanceof ApplicationError && error.code === "REQUEST_IN_PROGRESS")
          reply.header("Retry-After", "1");
        throw error;
      }
    },
  );

  api.get(
    "/requests",
    {
      preValidation: authorize,
      schema: {
        operationId: "listCreditRequests",
        querystring: creditListQuerySchema,
        response: { 200: creditPageSchema, ...errors },
      },
    },
    async (r) => service.list(authorized.get(r)!.agentId, r.query),
  );

  api.get(
    "/requests/:id",
    {
      preValidation: authorize,
      schema: {
        operationId: "getCreditRequest",
        params: idParams,
        response: { 200: creditViewSchema, ...errors },
      },
    },
    async (r) => {
      const view = await service.get(authorized.get(r)!.agentId, r.params.id);
      return {
        ...view,
        message: outcomeMessage("credit", view.state, r.headers["accept-language"]),
      };
    },
  );

  api.patch(
    "/requests/:id",
    {
      bodyLimit: 16 * 1024,
      preValidation: requestWrite,
      schema: {
        operationId: "editCreditRequest",
        params: idParams,
        headers: idempotentHeaders,
        body: editCreditSchema.extend({ tpin: creditTpinSchema }),
        response: { 200: creditViewSchema, ...errors },
      },
    },
    async (r, reply) => {
      const session = authorized.get(r)!;
      const { tpin, ...input } = r.body;
      if (Object.keys(input).length === 0)
        throw new ApplicationError(422, "CREDIT_EDIT_EMPTY", "Enter a credit request change", {
          reason: "CREDIT_EDIT_NO_FIELDS",
        });
      const idempotencyKey = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      await factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, idempotencyKey);
      try {
        const view = await service.edit(r.params.id, input, {
          agentId: session.agentId,
          idempotencyKey,
          traceparent: r.headers.traceparent,
          requestId: r.id,
          ip: r.ip,
        });
        return {
          ...view,
          message: outcomeMessage("credit", view.state, r.headers["accept-language"]),
        };
      } catch (error) {
        if (error instanceof ApplicationError && error.code === "CREDIT_EDIT_PENDING")
          reply.header("Retry-After", "1");
        throw error;
      }
    },
  );

  api.post(
    "/requests/:id/cancel",
    {
      bodyLimit: 16 * 1024,
      preValidation: requestWrite,
      schema: {
        operationId: "cancelCreditRequest",
        params: idParams,
        body: z.strictObject({
          remarks: z
            .string({ error: "FIELD_CANCEL_REMARKS" })
            .trim()
            .max(140)
            .regex(/^[A-Za-z0-9, ]+$/, { error: "FIELD_CANCEL_REMARKS" }),
        }),
        response: { 200: creditViewSchema, ...errors },
      },
    },
    async (r) => {
      const view = await service.cancel(authorized.get(r)!.agentId, r.params.id, r.body.remarks, {
        requestId: r.id,
        ip: r.ip,
      });
      return {
        ...view,
        message: outcomeMessage("credit", view.state, r.headers["accept-language"]),
      };
    },
  );
}
