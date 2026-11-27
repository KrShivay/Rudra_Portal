import { and, eq, inArray } from "drizzle-orm";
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
import { coreOperations } from "../../core/contract/paths.js";
import {
  dmtIfscInfoSchema,
  dmtRegisterSenderSchema,
  dmtVerifySenderSchema,
  type CoreErrorCode,
} from "../../core/contract/schemas.js";
import { createCatalogueCache } from "../../platform/catalogue-cache.js";
import type { Database } from "../../platform/db.js";
import { dmtBeneficiaryAccounts, entitlements } from "../../platform/db-schema.js";
import { ApplicationError, mapError, problemSchema } from "../../platform/errors.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import { sessionCookie } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";
import type { DmtQuotes } from "./quotes.js";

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
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

// Core business answers the agent can act on. Other 4xx answers become generic errors.
const passthrough: Partial<Record<CoreErrorCode, string>> = {
  SENDER_NOT_FOUND: "Sender not found",
  SENDER_EXISTS: "Sender already exists",
  SENDER_NOT_ACTIVE: "Sender is not active",
  BENEFICIARY_NOT_FOUND: "Beneficiary not found",
  BENEFICIARY_EXISTS: "Beneficiary already exists",
  VERIFICATION_INVALID: "Account verification is invalid or has expired",
  OTP_INVALID: "The OTP is wrong or has expired",
  KYC_FAILED: "Aadhaar verification failed",
  QUOTE_INVALID: "Get a new quote before paying",
  VALIDATION_ERROR: "Unprocessable Content",
  NOT_FOUND: "Not found",
};

interface Limit {
  bucket: string;
  max: number;
  window: number;
}
// Per agent and window (seconds); OTP, KYC and quote calls are the expensive or abusable ones.
const limit = (bucket: string, max: number, window: number) => ({
  config: { limit: { bucket, max, window } satisfies Limit },
});
const otpSend = limit("otp-send", 5, 600);
const otpVerify = limit("otp-verify", 10, 600);
const kyc = limit("kyc", 5, 600);
const quoting = limit("quote", 30, 60);
const general: Limit = { bucket: "general", max: 120, window: 60 };

export async function registerDmtRoutes(
  app: FastifyInstance,
  deps: {
    core: CoreClient;
    quotes: DmtQuotes;
    database: Database;
    redis: Redis;
    keyring: Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;
    factors: Pick<ReturnType<typeof createFactorService>, "current">;
    now?: () => number;
  },
) {
  const { core } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const cached = createCatalogueCache(deps.redis, "dmt", deps.now);
  const agentIds = new WeakMap<FastifyRequest, string>();
  api.addHook("preValidation", async (request, reply) => {
    const { session } = await deps.factors.current(request.cookies[sessionCookie], true);
    const [row] = await deps.database.db
      .select({ enabled: entitlements.enabled })
      .from(entitlements)
      .where(and(eq(entitlements.agentId, session.agentId), eq(entitlements.serviceCode, "bc")))
      .limit(1);
    if (!row?.enabled)
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    agentIds.set(request, session.agentId);
    const { bucket, max, window } =
      (request.routeOptions.config as { limit?: Limit }).limit ?? general;
    const key = `rl:dmt:${bucket}:${session.agentId}`;
    const count = Number(
      await deps.redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        window,
      ),
    );
    if (count > max) {
      reply.header("Retry-After", String(Math.max(1, await deps.redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
  });

  async function read<T>(load: () => Promise<T>, request: FastifyRequest, reply: FastifyReply) {
    try {
      return await load();
    } catch (error) {
      if (error instanceof CoreProblemError && error.status >= 400 && error.status < 500) {
        const message = passthrough[error.code];
        if (message) throw new ApplicationError(error.status, error.code, message);
        throw new ApplicationError(
          error.status === 404 ? 404 : error.status === 409 ? 409 : 422,
          error.status === 404
            ? "NOT_FOUND"
            : error.status === 409
              ? "CONFLICT"
              : "VALIDATION_ERROR",
          "Request rejected",
        );
      }
      if (
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        (error instanceof CoreProblemError && error.status >= 500)
      ) {
        const retry = "retryAfterSeconds" in error ? (error.retryAfterSeconds ?? 1) : 1;
        const problem = mapError(
          new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable"),
          request.id,
        );
        void reply
          .header("Retry-After", String(retry))
          .code(503)
          .type("application/problem+json")
          .send(problem);
        return;
      }
      throw error;
    }
  }
  // Runs a Core call and sets the success status only when the call produced a result.
  async function respond<T>(
    status: number,
    load: () => Promise<T>,
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const result = await read(load, request, reply);
    if (result !== undefined) void reply.code(status);
    return result;
  }

  const sender = coreOperations.getDmtSender;
  const senderBody = sender.params;
  api.post(
    "/senders/lookup",
    {
      schema: {
        operationId: "getDmtSender",
        body: senderBody,
        response: { 200: sender.responses[200], ...errors },
      },
    },
    (r, reply) => read(() => core.getDmtSender(r.body.mobile, context(r)), r, reply),
  );

  const register = coreOperations.registerDmtSender;
  api.post(
    "/senders",
    {
      ...otpSend,
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "registerDmtSender",
        body: dmtRegisterSenderSchema.omit({ agentId: true }),
        response: { 201: register.responses[201], ...errors },
      },
    },
    (r, reply) =>
      respond(
        201,
        () => core.registerDmtSender({ ...r.body, agentId: agentIds.get(r)! }, context(r)),
        r,
        reply,
      ),
  );

  const verify = coreOperations.verifyDmtSender;
  api.post(
    "/senders/verify",
    {
      ...otpVerify,
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "verifyDmtSender",
        body: dmtVerifySenderSchema.extend(senderBody.shape),
        response: { 200: verify.responses[200], ...errors },
      },
    },
    (r, reply) => {
      const { mobile, ...body } = r.body;
      return read(() => core.verifyDmtSender(mobile, body, context(r)), r, reply);
    },
  );

  const kycOtp = coreOperations.startDmtKycOtp;
  api.post(
    "/senders/kyc/otp",
    {
      ...kyc,
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "startDmtKycOtp",
        body: kycOtp.body.extend(senderBody.shape),
        response: { 200: kycOtp.responses[200], ...errors },
      },
    },
    (r, reply) => {
      const { mobile, ...body } = r.body;
      return read(() => core.startDmtKycOtp(mobile, body, context(r)), r, reply);
    },
  );

  const kycVerify = coreOperations.verifyDmtKycOtp;
  api.post(
    "/senders/kyc/otp/verify",
    {
      ...otpVerify,
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "verifyDmtKycOtp",
        body: kycVerify.body.extend(senderBody.shape),
        response: { 200: kycVerify.responses[200], ...errors },
      },
    },
    (r, reply) => {
      const { mobile, ...body } = r.body;
      return read(() => core.verifyDmtKycOtp(mobile, body, context(r)), r, reply);
    },
  );

  const biometric = coreOperations.submitDmtKycBiometric;
  api.post(
    "/senders/kyc/biometric",
    {
      ...kyc,
      // Room for the PID XML (up to 20,000 characters) and device info.
      bodyLimit: 64 * 1024,
      schema: {
        operationId: "submitDmtKycBiometric",
        body: biometric.body.extend(senderBody.shape),
        response: { 200: biometric.responses[200], ...errors },
      },
    },
    (r, reply) => {
      const { mobile, ...body } = r.body;
      return read(() => core.submitDmtKycBiometric(mobile, body, context(r)), r, reply);
    },
  );

  const list = coreOperations.listDmtBeneficiaries;
  const listResponse = list.responses[200];
  api.post(
    "/senders/beneficiaries/lookup",
    {
      schema: {
        operationId: "listDmtBeneficiaries",
        body: senderBody,
        response: {
          200: listResponse.extend({
            items: z.array(
              listResponse.shape.items.element.extend({ accountNumber: z.string().optional() }),
            ),
          }),
          ...errors,
        },
      },
    },
    (r, reply) =>
      read(
        async () => {
          const result = await core.listDmtBeneficiaries(r.body.mobile, context(r));
          if (!result.items.length) return result;
          try {
            const stored = await deps.database.db
              .select({
                beneficiaryId: dmtBeneficiaryAccounts.beneficiaryId,
                accountNumberEnc: dmtBeneficiaryAccounts.accountNumberEnc,
              })
              .from(dmtBeneficiaryAccounts)
              .where(
                inArray(
                  dmtBeneficiaryAccounts.beneficiaryId,
                  result.items.map(({ id }) => id),
                ),
              );
            const accounts = new Map(
              stored.map(({ beneficiaryId, accountNumberEnc }) => [
                beneficiaryId,
                unseal(deps.keyring, accountNumberEnc),
              ]),
            );
            return {
              ...result,
              items: result.items.map((item) => {
                const accountNumber = accounts.get(item.id);
                return accountNumber === undefined ? item : { ...item, accountNumber };
              }),
            };
          } catch {
            return result;
          }
        },
        r,
        reply,
      ),
  );

  const add = coreOperations.addDmtBeneficiary;
  api.post(
    "/senders/beneficiaries",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "addDmtBeneficiary",
        body: add.body.extend(senderBody.shape),
        response: { 201: add.responses[201], ...errors },
      },
    },
    (r, reply) =>
      respond(
        201,
        async () => {
          const { mobile, ...body } = r.body;
          const beneficiary = await core.addDmtBeneficiary(mobile, body, context(r));
          // Keep the full number sealed for beneficiary lists and receipts.
          await deps.database.db
            .insert(dmtBeneficiaryAccounts)
            .values({
              beneficiaryId: beneficiary.id,
              accountNumberEnc: seal(deps.keyring, body.accountNumber),
            })
            .onConflictDoNothing()
            .catch(() => undefined);
          return beneficiary;
        },
        r,
        reply,
      ),
  );

  const remove = coreOperations.deleteDmtBeneficiary;
  api.delete(
    "/beneficiaries/:id",
    {
      schema: {
        operationId: "deleteDmtBeneficiary",
        params: remove.params,
        response: { 204: z.null(), ...errors },
      },
    },
    async (r, reply) => {
      const done = await read(
        async () => {
          await core.deleteDmtBeneficiary(r.params.id, context(r));
          return true;
        },
        r,
        reply,
      );
      if (!done) return;
      await deps.database.db
        .delete(dmtBeneficiaryAccounts)
        .where(eq(dmtBeneficiaryAccounts.beneficiaryId, r.params.id))
        .catch(() => undefined);
      return reply.code(204).send(null);
    },
  );

  const ifsc = coreOperations.lookupDmtIfsc;
  api.get(
    "/ifsc/:ifsc",
    {
      schema: {
        operationId: "lookupDmtIfsc",
        params: ifsc.params,
        response: { 200: ifsc.responses[200], ...errors },
      },
    },
    (r, reply) =>
      read(
        () =>
          cached(`ifsc:${r.params.ifsc}`, dmtIfscInfoSchema, 24 * 3600, () =>
            core.lookupDmtIfsc(r.params.ifsc, context(r)),
          ),
        r,
        reply,
      ),
  );

  const quote = coreOperations.quoteDmt;
  api.post(
    "/quote",
    {
      ...quoting,
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "quoteDmt",
        body: quote.body,
        response: { 200: quote.responses[200], ...errors },
      },
    },
    (r, reply) =>
      read(
        async () => {
          const result = await core.quoteDmt(r.body, context(r));
          await deps.quotes.remember(agentIds.get(r)!, r.body, result);
          return result;
        },
        r,
        reply,
      ),
  );
}
