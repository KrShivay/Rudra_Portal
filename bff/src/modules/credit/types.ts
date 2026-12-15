import { z } from "zod";
import { paiseBound } from "@rd/server-kit/validation-fields";
import { creditModes } from "../../core/contract/schemas.js";
import { bffReasonCodes } from "../transactions/types.js";

export const CREDIT_SLIP_MAX_BYTES = 1_048_576;
export const slipSignatures = {
  "image/png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/jpeg": Buffer.from([0xff, 0xd8, 0xff]),
  "application/pdf": Buffer.from("%PDF-"),
};
export const slipContentTypes = Object.keys(slipSignatures) as (keyof typeof slipSignatures)[];

const mode = z.enum(creditModes);
const state = z.enum(["pending", "success", "failed"]);
const amount = z.number().int().positive();
const date = z.iso.date();
const timestamp = z.iso.datetime();
const accountSummary = z.object({
  bankName: z.string().max(80),
  accountLast4: z.string().regex(/^\d{4}$/),
});

export const accountsSchema = z.object({
  accounts: z.array(
    accountSummary.extend({
      id: z.uuid(),
      ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
      modes: z.array(mode).min(1),
    }),
  ),
  limits: z.object({
    minAmount: amount,
    maxAmount: amount,
    depositDateWindowDays: z.number().int().nonnegative(),
  }),
});

const creditRemarksSchema = z
  .string({ error: "FIELD_CREDIT_REMARKS" })
  .trim()
  .max(140)
  .regex(/^[A-Za-z0-9,. ]+$/, { error: "FIELD_CREDIT_REMARKS" });
export const creditTpinSchema = z
  .string({ error: "FIELD_ENTER_TPIN" })
  .regex(/^\d{6}$/, { error: "FIELD_ENTER_TPIN" });
const utr = z
  .string({ error: "FIELD_CREDIT_UTR" })
  .regex(/^[A-Za-z0-9]{6,22}$/, { error: "FIELD_CREDIT_UTR" })
  .toUpperCase();
const editableFields = {
  depositDate: date,
  branchName: z
    .string({ error: "FIELD_BRANCH_NAME" })
    .trim()
    .max(55)
    .regex(/^[A-Za-z ]+$/, { error: "FIELD_BRANCH_NAME" }),
  branchCode: z
    .string({ error: "FIELD_BRANCH_CODE" })
    .trim()
    .regex(/^[A-Za-z0-9]{1,15}$/, { error: "FIELD_BRANCH_CODE" }),
  remarks: creditRemarksSchema,
  slipId: z.uuid({ error: "FIELD_SLIP_REQUIRED" }),
};
const createFields = {
  ...editableFields,
  accountId: z.uuid({ error: "FIELD_CREDIT_ACCOUNT" }),
  amount: z.number().int().positive({ error: paiseBound }).max(100_000_000, { error: paiseBound }),
};
const createCreditFields = z.discriminatedUnion("mode", [
  z.strictObject({ ...createFields, mode: mode.exclude(["cash"]), utr }),
  z.strictObject({ ...createFields, mode: z.literal("cash"), utr: utr.optional() }),
]);
export const createCreditSchema = z.discriminatedUnion("mode", [
  createCreditFields.options[0].extend({ tpin: creditTpinSchema }),
  createCreditFields.options[1].extend({ tpin: creditTpinSchema }),
]);
export type CreateCredit = z.infer<typeof createCreditFields>;

export const editCreditSchema = z
  .strictObject({ ...editableFields, utr: utr.nullable() })
  .partial();
export type EditCredit = z.infer<typeof editCreditSchema>;
export const creditViewSchema = z.object({
  id: z.uuid(),
  account: accountSummary,
  mode,
  amount,
  utrLast4: z.string().length(4).nullable(),
  utr: z.string().nullable(),
  depositDate: date,
  branch: z.string().max(60).nullable(),
  branchName: z.string().max(60).nullable(),
  branchCode: z.string().max(15).nullable(),
  remarks: z.string().max(140).nullable(),
  hasSlip: z.boolean(),
  slipId: z.uuid().nullable(),
  state,
  reason: z.object({ code: z.enum(bffReasonCodes) }).nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  decidedAt: timestamp.nullable(),
  message: z.string().optional(),
});
export type CreditView = z.infer<typeof creditViewSchema>;

const cursor = z.string().max(200);
export const creditListQuerySchema = z.object({
  from: date,
  to: date,
  state: state.optional(),
  cursor: cursor.optional(),
});
export type CreditListQuery = z.infer<typeof creditListQuerySchema>;
export const creditPageSchema = z.object({
  items: z.array(creditViewSchema),
  nextCursor: cursor.nullable(),
});
export const creditCursorSchema = z.tuple([timestamp, z.uuid()]);
export const creditEventSchema = z.object({ event: z.literal("credit"), view: creditViewSchema });
