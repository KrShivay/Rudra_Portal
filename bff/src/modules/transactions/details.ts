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

const detailsSchemas: Partial<Record<z.infer<typeof paymentServiceCodeSchema>, z.ZodType>> = {
  recharge: rechargeDetailsSchema,
  bbps: bbpsDetailsSchema,
  bc: bcDetailsSchema,
  aeps: aepsDetailsSchema,
  settlement: settlementDetailsSchema,
};

export function validateTransactionDetails(service: keyof typeof detailsSchemas, details: unknown) {
  const result = detailsSchemas[service]?.safeParse(details);
  if (!result || result.success) return;
  const fieldErrors = Object.fromEntries(
    result.error.issues.map((issue) => [
      issue.path.length ? `details.${String(issue.path[0])}` : "details",
      issue.code === "unrecognized_keys"
        ? "Remove unsupported fields"
        : "Required or invalid value",
    ]),
  );
  throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid transaction details", {
    fieldErrors,
  });
}
