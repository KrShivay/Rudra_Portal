import { storedGeo } from "../../platform/geo.js";
import { z } from "zod";
import { cashBranches, depositDetails } from "./deposit-schemas.js";

const mode = z.enum(["neft", "rtgs", "imps", "cash"]);
const state = z.enum(["pending", "success", "failed"]);
const slipType = z.enum(["image/png", "image/jpeg", "application/pdf"]);
const status = z.enum(["none", "queued", "applied", "conflict"]);
const reasonCode = z.enum(["UTR_NOT_FOUND", "AMOUNT_MISMATCH", "DUPLICATE_UTR"]);

const bankName = z
  .string()
  .trim()
  .min(1)
  .refine((value) => [...value].length <= 80, {
    message: "Bank name must contain at most 80 characters",
  })
  .meta({ maxLength: 80 });
const modes = z.array(mode).min(1);

export const accountInput = z.strictObject({
  bankName,
  accountLast4: z.string().regex(/^[0-9]{4}$/),
  ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
  accountRef: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  modes,
  depositDetails: depositDetails.nullable().optional(),
  cashBranches: cashBranches.optional(),
});
export const accountPatch = z
  .strictObject({
    bankName,
    modes,
    active: z.boolean(),
    depositDetails: depositDetails.nullable(),
    cashBranches,
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0);
export const accountView = z.object({
  ...accountInput.shape,
  bankName: z.string(),
  id: z.uuid(),
  active: z.boolean(),
  depositDetails: depositDetails.nullable(),
  cashBranches,
});
export const accountFilters = z.object({
  search: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .refine((value) => !value.includes("\0"))
    .optional(),
  active: z.enum(["true", "false"]).optional(),
  pageSize: z.coerce.number<number>().int().min(1).max(100).default(20),
  cursor: z
    .string()
    .max(768)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
});
export const accountCursor = z.tuple([
  z.string().refine((value) => !value.includes("\0")),
  z.uuid(),
]);
export const accountPage = z.object({
  items: z.array(accountView),
  nextCursor: z.string().nullable(),
});

export const requestView = z.object({
  id: z.uuid(),
  agent: z.object({ id: z.uuid(), name: z.string(), mobileMasked: z.string() }),
  account: z.object({ id: z.uuid(), bankName: z.string(), accountLast4: z.string() }),
  mode,
  amount: z.number().int().positive(),
  utr: z.string().nullable(),
  depositDate: z.iso.date(),
  branch: z.string().nullable(),
  remarks: z.string().nullable(),
  hasSlip: z.boolean(),
  slipContentType: slipType.nullable(),
  state,
  reason: z.object({ code: z.string() }).nullable(),
  decisionStatus: status,
  decidedBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
});
export const requestFilters = z.object({
  state: state.optional(),
  from: z.iso.date(),
  to: z.iso.date(),
  agent: z.string().trim().min(1).max(120).optional(),
  cursor: z
    .string()
    .max(160)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
});
export const requestPage = z.object({
  items: z.array(requestView),
  nextCursor: z.string().nullable(),
});
export const requestCursor = z.tuple([z.iso.datetime(), z.uuid()]);

const note = z
  .string()
  .refine((value) => [...value].length <= 200, {
    message: "Note must contain at most 200 characters",
  })
  .meta({ maxLength: 200 })
  .optional();
export const decisionInput = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approve"), note }),
  z.strictObject({ decision: z.literal("reject"), reasonCode, note }),
]);
const slipToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const slipGrantResponse = z.object({ grant: slipToken, expiresAt: z.iso.datetime() });
export const slipViewInput = z.object({ grant: slipToken });

export type AccountInput = z.infer<typeof accountInput>;
export type AccountPatch = z.infer<typeof accountPatch>;
export type AccountFilters = z.infer<typeof accountFilters>;
export type RequestFilters = z.infer<typeof requestFilters>;
export const requestDetail = requestView.extend({ geo: storedGeo.nullable().optional() });

export type RequestView = z.infer<typeof requestView>;
export type DecisionInput = z.infer<typeof decisionInput>;
