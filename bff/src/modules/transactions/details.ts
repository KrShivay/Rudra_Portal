import type { z } from "zod";
import {
  aepsDetailsSchema,
  bbpsDetailsSchema,
  bcDetailsSchema,
  rechargeDetailsSchema,
  settlementDetailsSchema,
  type paymentServiceCodeSchema,
} from "../../core/contract/schemas.js";
import { ApplicationError } from "../../platform/errors.js";
import { schemaFieldErrors } from "../../platform/validation.js";

const detailsSchemas: Partial<Record<z.infer<typeof paymentServiceCodeSchema>, z.ZodType>> = {
  recharge: rechargeDetailsSchema,
  bbps: bbpsDetailsSchema,
  bc: bcDetailsSchema,
  aeps: aepsDetailsSchema,
  settlement: settlementDetailsSchema,
};

export function validateTransactionDetails(service: keyof typeof detailsSchemas, details: unknown) {
  const result = detailsSchemas[service]?.safeParse(details, { reportInput: true });
  if (!result || result.success) return;
  const fieldErrorCodes = schemaFieldErrors(
    result.error.issues.map((issue) => ({
      ...issue,
      path: ["details", ...issue.path],
      ...(issue.code === "unrecognized_keys" && { message: "FIELD_UNSUPPORTED" }),
    })),
  );
  throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid transaction details", {
    reason: "TRANSACTIONS_DETAILS_SCHEMA_INVALID",
    fieldErrorCodes,
  });
}
