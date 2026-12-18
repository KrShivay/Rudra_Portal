import type { FastifyContextConfig, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { CoreProblemError, type CoreClient } from "../../core/contract/client.js";
import { pgIdSchema } from "../../core/contract/pg.js";
import {
  pgTransferOperations,
  type PgTransferOperation,
} from "../../core/contract/pg-transfers.js";
import { ApplicationError, moneyProblemSchema, outcomeUnknown } from "../../platform/errors.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import {
  outcomeMessage,
  selectMessageLanguage,
  userMessage,
  type FieldMessage,
} from "../../platform/messages/index.js";
import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";
import {
  createCoreCaller,
  createServiceContext,
  idempotencyHeadersSchema,
  requestContext,
  routeErrors,
  type RouteLimitConfig,
} from "../bill-collect/routes.js";

const fields: Record<string, [string, FieldMessage]> = {
  AMOUNT_OUT_OF_RANGE: ["amount", "FIELD_PG_AMOUNT_RANGE"],
  INSUFFICIENT_BALANCE: ["amount", "FIELD_PG_BALANCE"],
  OTP_INVALID: ["otp", "FIELD_PG_OTP_INVALID"],
  PG_OTP_REQUIRED: ["otpRef", "FIELD_OTP_CHALLENGE"],
  PG_PINCODE_NOT_FOUND: ["pincode", "FIELD_PG_PINCODE"],
  PG_IMPS_AGE: ["dob", "FIELD_PG_DOB"],
  PG_IFSC_NOT_FOUND: ["ifsc", "FIELD_PG_BANK_NOT_FOUND"],
  BANK_IFSC_MISMATCH: ["ifsc", "FIELD_PG_BANK_NOT_FOUND"],
  PG_PENNY_DROP_FAILED: ["accountNumber", "FIELD_PG_BANK_REJECTED"],
  PG_RECIPIENT_INVALID: ["mobile", "FIELD_PG_RECIPIENT"],
  PG_SELF_TRANSFER: ["mobile", "FIELD_PG_SELF_TRANSFER"],
  PG_CUSTOM_CHARGE_INVALID: ["customBasisPoints", "FIELD_PG_CUSTOM_CHARGE"],
  PG_ORIGINAL_TRANSFER_INVALID: ["originalTransferId", "FIELD_PG_ORIGINAL_TRANSFER"],
};
const coreCall = createCoreCaller(
  new Map(
    [
      ...Object.keys(fields),
      "SENDER_NOT_FOUND",
      "BENEFICIARY_NOT_FOUND",
      "BENEFICIARY_EXISTS",
      "TRANSACTION_NOT_FOUND",
      "PG_PAYMENT_NOT_FOUND",
      "PG_OTP_LIMIT",
      "PG_OTP_EXPIRED",
      "PG_OTP_COOLDOWN",
      "PG_VERIFICATION_EXPIRED",
      "QUOTE_INVALID",
      "IDEMPOTENCY_CONFLICT",
    ].map((code) => [code, code]),
  ),
);

async function call<T>(
  operation: PgTransferOperation,
  reply: FastifyReply,
  perform: () => Promise<T>,
) {
  return coreCall(async () => {
    try {
      return await perform();
    } catch (error) {
      if (error instanceof CoreProblemError) {
        if (error.retryAfterSeconds !== undefined)
          reply.header("Retry-After", String(error.retryAfterSeconds));
        let field = fields[error.code];
        if (error.code === "QUOTE_INVALID") {
          field = [
            operation === "createPgIntraTransfer" ? "expectedFinalAmount" : "expectedCharges",
            "FIELD_PG_FEE_CHANGED",
          ];
        } else if (error.code === "PG_RECIPIENT_INVALID" || error.code === "PG_SELF_TRANSFER") {
          if (operation === "createPgInterTransfer") field = ["counterpartyId", field![1]];
          if (operation === "quotePgIntraTransfer" || operation === "createPgIntraTransfer")
            field = ["recipientId", field![1]];
        }
        if (error.status === 422 && field)
          throw new ApplicationError(422, error.code, error.code, {
            reason: "PG_CORE_TRANSFER_FIELD_REJECTED",
            fieldErrors: { [field[0]]: field[1] },
          });
      }
      throw error;
    }
  });
}

const outcomeKeys: Partial<Record<PgTransferOperation, string>> = {
  sendPgImpsOtp: "PG_CUSTOMER_OTP_SENT",
  verifyPgImpsOtp: "PG_CUSTOMER_OTP_VERIFIED",
  verifyPgImpsBeneficiary: "PG_ACCOUNT_VERIFIED",
  confirmPgImpsBeneficiary: "PG_ACCOUNT_ADDED",
  deactivatePgImpsBeneficiary: "PG_IMPS_BENEFICIARY_REMOVED",
  createPgImpsTransfer: "PG_IMPS_TRANSFER_SUCCESS",
  getPgImpsTransfer: "PG_IMPS_TRANSFER_SUCCESS",
  createPgIntraTransfer: "PG_WALLET_TRANSFER_SUCCESS",
  createPgInterTransfer: "PG_WALLET_TRANSFER_SUCCESS",
};
const secureReads = new Set<PgTransferOperation>([
  "lookupPgImpsSender",
  "registerPgImpsSender",
  "sendPgImpsOtp",
  "verifyPgImpsOtp",
  "confirmPgImpsBeneficiary",
  "deactivatePgImpsBeneficiary",
  "lookupPgIntraRecipient",
  "searchPgInterAgent",
]);

export function registerPgTransferRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<CoreClient, "pgTransfer">;
    agentId: ReturnType<typeof createServiceContext>["agentId"];
    session: ReturnType<typeof createServiceContext>["session"];
    audit: ReturnType<typeof createServiceContext>["audit"];
    verifyTpin: Parameters<typeof createServiceContext>[2]["factors"]["verifyTpin"];
    submitMoney: ReturnType<typeof createMoneySubmitter>;
    tpin: z.ZodString;
    returnUrl: string;
    redirectAllowed: (url: string | null) => boolean;
    moneyLimit: number;
  },
) {
  for (const operation of Object.keys(pgTransferOperations) as PgTransferOperation[]) {
    const entry = pgTransferOperations[operation];
    const money = "requiresIdempotencyKey" in entry;
    const topUp = operation === "createPgTopUp" || operation === "getPgTopUp";
    const path = entry.path.replace("/v1/agents/:agentId/pg", "");
    const idParam = path.endsWith("/:id");
    const query = "query" in entry ? entry.query : undefined;
    const coreBody = "body" in entry ? entry.body : undefined;
    const result = entry.responses[200];
    const body =
      money && coreBody instanceof z.ZodObject
        ? z
            .strictObject(
              Object.fromEntries(
                Object.entries(coreBody.shape).filter(
                  ([key]) =>
                    key !== "clientRef" && (operation !== "createPgTopUp" || key !== "returnUrl"),
                ),
              ),
            )
            .extend({ tpin: deps.tpin })
        : coreBody;
    const outcomeKey = outcomeKeys[operation];
    const response =
      operation === "registerPgImpsSender"
        ? z.union([
            pgTransferOperations.registerPgImpsSender.responses[200].options[0].extend({
              message: z.string(),
            }),
            pgTransferOperations.registerPgImpsSender.responses[200].options[1],
            pgTransferOperations.registerPgImpsSender.responses[200].options[2],
          ])
        : (outcomeKey || topUp) && result instanceof z.ZodObject
          ? result.extend({ message: z.string().optional() })
          : result;
    const present = (value: Record<string, unknown>, r: FastifyRequest, replayed = false) => {
      const lang = r.headers["accept-language"];
      if (topUp) {
        const status = value.status as "pending" | "success" | "failed" | "expired";
        const stale = replayed && Date.parse(String(value.expiresAt)) <= Date.now();
        const redirectUrl = stale ? null : (value.redirectUrl as string | null);
        if (!deps.redirectAllowed(redirectUrl))
          throw outcomeUnknown("PG_TRANSFER_REDIRECT_DISALLOWED_AFTER_CREATE");
        return { ...value, redirectUrl, message: outcomeMessage("pg", status, lang) };
      }
      const key =
        operation === "registerPgImpsSender" && value.status === "found"
          ? "PG_IMPS_SENDER_REGISTERED"
          : value.status === "failed"
            ? "PARTNER_DECLINED"
            : outcomeKey;
      return key ? { ...value, message: userMessage(key, selectMessageLanguage(lang)) } : value;
    };

    const rate: FastifyContextConfig & RouteLimitConfig = money
      ? { bucket: "transfer-money", limit: deps.moneyLimit }
      : secureReads.has(operation)
        ? { bucket: operation, limit: 15 }
        : {};

    app.route({
      method: entry.method,
      url: path,
      bodyLimit: 4096,
      config: rate,
      schema: {
        operationId: operation,
        ...(body && { body }),
        ...(query && { querystring: query }),
        ...(idParam && { params: pgIdSchema }),
        ...(money && { headers: idempotencyHeadersSchema }),
        response: {
          200: response,
          ...(money && { 201: response, 500: moneyProblemSchema }),
          ...routeErrors,
        },
      },
      ...(body && {
        preValidation: (r: FastifyRequest, _reply: FastifyReply, done: () => void) => {
          r.body ??= {};
          done();
        },
      }),
      async handler(r, reply) {
        const agentId = deps.agentId(r);
        const params = { agentId, ...(r.params as Record<string, string> | undefined) };
        const context = requestContext(r);
        if (!money) {
          const result = await call(operation, reply, () =>
            deps.core.pgTransfer(operation, context, params, r.query as object, r.body as object),
          );
          return present(result.value, r);
        }

        const { tpin, ...input } = r.body as { tpin: string } & Record<string, unknown>;
        const key = normalizeIdempotencyKey(r.headers["idempotency-key"] as string);
        await deps.verifyTpin(deps.session(r), tpin, { requestId: r.id, ip: r.ip }, key);
        if (
          operation === "createPgInterTransfer" &&
          (input.mode === "pull") !== !!input.originalTransferId
        )
          throw new ApplicationError(422, "VALIDATION_ERROR", "Choose the original push", {
            reason: "PG_ORIGINAL_PUSH_REQUIRED",
            fieldErrors: { originalTransferId: "FIELD_PG_ORIGINAL_TRANSFER" },
          });
        return deps.submitMoney<unknown>({
          agentId,
          key,
          operation: "pg." + operation,
          input,
          reply,
          schema: response,
          conflictMessage: "PG transfer details changed",
          audit: (clientRef) => ({
            ...deps.audit(r, "pg." + operation, clientRef),
            meta: {
              amount: input.amount ?? null,
              mode: input.mode ?? null,
              service: input.service ?? null,
              counterpartyId: input.counterpartyId ?? input.recipientId ?? null,
            },
          }),
          submit: async (clientRef) => {
            const { value, replayed } = await call(operation, reply, () =>
              callMoneySubmit(() =>
                deps.core.pgTransfer(operation, context, params, undefined, {
                  ...input,
                  clientRef,
                  ...(operation === "createPgTopUp" && { returnUrl: deps.returnUrl }),
                }),
              ),
            );
            return { resource: value, replayed };
          },
          present: (resource, replayed) =>
            present(resource as Record<string, unknown>, r, replayed) as typeof resource,
        });
      },
    });
  }
}
