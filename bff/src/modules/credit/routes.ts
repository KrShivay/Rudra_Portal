import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { sessionCookie } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";
import {
  cashBranchPageSchema,
  cashBranchQuerySchema,
  depositBanksSchema,
} from "./deposit-schemas.js";
import type { createCreditService } from "./service.js";
import { inspectSlip } from "./slip-inspect.js";
import {
  accountsSchema,
  createCreditSchema,
  creditListQuerySchema,
  creditPageSchema,
  CREDIT_SLIP_MAX_BYTES,
  creditViewSchema,
  slipContentTypes,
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
const unsupportedFile = (status: 415 | 422) =>
  new ApplicationError(status, "UNSUPPORTED_FILE", "Upload a PNG, JPEG or PDF file");

type CreditApi = Pick<
  ReturnType<typeof createCreditService>,
  | "isPasswordLocked"
  | "accounts"
  | "depositBanks"
  | "depositBranches"
  | "uploadSlip"
  | "create"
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
    factors: Pick<ReturnType<typeof createFactorService>, "current">;
    service: CreditApi;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const authorized = new WeakMap<FastifyRequest, string>();

  async function authorize(r: FastifyRequest) {
    const { session, profile, identity } = await factors.current(
      r.cookies[sessionCookie],
      true,
      true,
    );
    if (identity.pinLocked || (await service.isPasswordLocked(session.agentId)))
      throw new ApplicationError(403, "ACCOUNT_LOCKED", "Account locked");
    const required = profile.required.filter((item) => item !== "tpin_setup");
    if (required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", { required });
    authorized.set(r, session.agentId);
  }

  function writeGuard(quota: string, max: number, window: number) {
    return async (r: FastifyRequest, reply: FastifyReply) => {
      await authorize(r);
      const key = `rl:${quota}:${authorized.get(r)!}`;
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
        throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
      }
    };
  }
  const moneyWrite = writeGuard("money", config.MONEY_AGENT_LIMIT, config.MONEY_WINDOW_SECONDS);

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

  await api.register(async (upload) => {
    // Keep raw file parsers out of the JSON endpoints.
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser(slipContentTypes, { parseAs: "buffer" }, (_r, body, done) =>
      done(null, body),
    );
    upload.withTypeProvider<ZodTypeProvider>().post(
      "/slips",
      {
        bodyLimit: CREDIT_SLIP_MAX_BYTES,
        preValidation: writeGuard("credit-slip", 10, 600),
        errorHandler(error) {
          if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE")
            throw new ApplicationError(413, "FILE_TOO_LARGE", "Slip is larger than 1 MiB");
          if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") throw unsupportedFile(415);
          throw error;
        },
        schema: {
          operationId: "uploadCreditSlip",
          response: { 201: z.object({ slipId: z.uuid() }), 415: problemSchema, ...errors },
        },
      },
      async (r, reply) => {
        const contentType = r.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
        const type = slipContentTypes.find((value) => value === contentType);
        if (!type) throw unsupportedFile(415);
        if (!Buffer.isBuffer(r.body) || !inspectSlip(type, r.body)) throw unsupportedFile(422);
        return reply.code(201).send(await service.uploadSlip(authorized.get(r)!, type, r.body));
      },
    );
  });

  api.post(
    "/requests",
    {
      bodyLimit: 16 * 1024,
      preValidation: moneyWrite,
      schema: {
        operationId: "createCreditRequest",
        headers: z
          .object({ "idempotency-key": z.uuid(), traceparent: z.string().optional() })
          .passthrough(),
        body: createCreditSchema,
        response: { 200: creditViewSchema, 201: creditViewSchema, ...errors },
      },
    },
    async (r, reply) => {
      try {
        const result = await service.create(r.body, {
          agentId: authorized.get(r)!,
          idempotencyKey: r.headers["idempotency-key"],
          traceparent: r.headers.traceparent,
          requestId: r.id,
          ip: r.ip,
        });
        return await reply.code(result.replayed ? 200 : 201).send(result.view);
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
    async (r) => service.list(authorized.get(r)!, r.query),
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
    async (r) => service.get(authorized.get(r)!, r.params.id),
  );

  api.post(
    "/requests/:id/cancel",
    {
      bodyLimit: 16 * 1024,
      preValidation: moneyWrite,
      schema: {
        operationId: "cancelCreditRequest",
        params: idParams,
        response: { 200: creditViewSchema, ...errors },
      },
    },
    async (r) => service.cancel(authorized.get(r)!, r.params.id, { requestId: r.id, ip: r.ip }),
  );
}
