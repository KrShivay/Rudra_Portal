import { fieldSchema } from "@rd/server-kit/sdk-config";
import { z } from "zod";

const optionPattern = "[a-z][a-z0-9_-]{0,63}";
export const registrationOption = z.string().regex(new RegExp(`^${optionPattern}$`));
export const redirectSchema = z.object({
  target: z.string().regex(new RegExp(`^(?:/|rd://)registration(?:/${optionPattern})?$`)),
  reason: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/),
});
const localizedText = z.object({ en: z.string(), hi: z.string() });
const redirect = redirectSchema.optional().catch(undefined);
const registrationStatus = z.enum([
  "not_started",
  "in_progress",
  "pending_review",
  "active",
  "rejected",
]);
export const registrationListSchema = z.object({
  items: z.array(
    z.object({
      option: registrationOption,
      titleCode: z.string(),
      title: localizedText.optional(),
      status: registrationStatus,
      reasonCode: z.string().optional(),
      retryAllowed: z.boolean(),
      currentStepId: z.string().optional(),
    }),
  ),
  redirect,
});
const supportedRegistrationFieldTypes = new Set([
  "sectionHeader",
  "infoBanner",
  "divider",
  "text",
  "multiline",
  "number",
  "amount",
  "mobile",
  "email",
  "pan",
  "aadhaar",
  "pincode",
  "ifsc",
  "select",
  "radio",
  "multiselect",
  "checkbox",
  "consent",
  "toggle",
  "date",
] as const);

export function unsupportedRegistrationFieldTypes(fields: unknown): string[] {
  if (!Array.isArray(fields)) return ["<invalid>"];
  const unsupported: string[] = [];
  for (const field of fields) {
    if (
      !field ||
      typeof field !== "object" ||
      typeof (field as { type?: unknown }).type !== "string"
    ) {
      unsupported.push("<invalid>");
    } else if (!supportedRegistrationFieldTypes.has((field as { type: string }).type as never)) {
      unsupported.push((field as { type: string }).type);
    }
  }
  return unsupported;
}

export const registrationFieldSchema = fieldSchema.superRefine((field, ctx) => {
  if (!supportedRegistrationFieldTypes.has(field.type as never)) {
    ctx.addIssue({
      code: "custom",
      message: `Unsupported registration field type: ${field.type}`,
    });
  }
});

const base = { stepId: z.string().min(1).max(64), redirect };
export const registrationStepSchema = z.discriminatedUnion("kind", [
  z.object({
    ...base,
    kind: z.literal("form"),
    fieldSchemaVersion: z.literal(1),
    fields: z.array(registrationFieldSchema),
    hi: z.record(z.string(), z.string()),
  }),
  z.object({
    ...base,
    kind: z.literal("otp"),
    challengeId: z.uuid(),
    resendAfter: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  }),
  z.object({
    ...base,
    kind: z.literal("biometric"),
    capture: z.object({
      provider: z.literal("rd"),
      modality: z.enum(["finger", "face"]),
      pidOptions: z.string(),
    }),
  }),
  z.object({
    ...base,
    kind: z.literal("info"),
    messageCode: z.string(),
    message: localizedText.optional(),
    action: z.enum(["continue", "retry"]).optional(),
  }),
  z.object({
    ...base,
    kind: z.literal("done"),
    status: z.enum(["pending_review", "active", "rejected"]),
    message: localizedText.optional(),
    reasonCode: z.string().optional(),
  }),
]);
export const registrationInputSchema = z.strictObject({
  stepId: base.stepId,
  payload: z.record(z.string(), z.unknown()),
});
export type RegistrationStep = z.infer<typeof registrationStepSchema>;
export type RegistrationList = z.infer<typeof registrationListSchema>;
export type RegistrationInput = z.infer<typeof registrationInputSchema>;
