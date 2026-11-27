import { z } from "zod";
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
  limits: z.object({ minAmount: amount, maxAmount: amount }),
});

const createFields = {
  accountId: z.uuid(),
  amount: amount.max(100_000_000),
  depositDate: date,
  remarks: z.string().max(140).optional(),
  slipId: z.uuid().optional(),
};
const utr = z
  .string()
  .regex(/^[A-Za-z0-9]{6,22}$/)
  .toUpperCase();
export const createCreditSchema = z.discriminatedUnion("mode", [
  z.strictObject({ ...createFields, mode: mode.exclude(["cash"]), utr }),
  z.strictObject({
    ...createFields,
    mode: z.literal("cash"),
    utr: utr.optional(),
    branch: z.string().max(60).optional(),
  }),
]);
export type CreateCredit = z.infer<typeof createCreditSchema>;

export const creditViewSchema = z.object({
  id: z.uuid(),
  account: accountSummary,
  mode,
  amount,
  utrLast4: z.string().length(4).nullable(),
  depositDate: date,
  branch: z.string().max(60).nullable(),
  remarks: z.string().max(140).nullable(),
  hasSlip: z.boolean(),
  state,
  reason: z.object({ code: z.enum(bffReasonCodes) }).nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  decidedAt: timestamp.nullable(),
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
