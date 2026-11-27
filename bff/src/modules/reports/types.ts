import { z } from "zod";
import {
  aepsKindSchema,
  creditModes,
  rechargeKindSchema,
  transactionStateSchema,
} from "../../core/contract/schemas.js";

const service = z.enum(["recharge", "bbps", "bc", "aeps", "credit", "settlement"]);
const cursor = z.string().max(200);
const optionalText = z.string().nullable().optional();
const timestamp = z.iso.datetime();
const paise = z.number().int().nonnegative();

const kind = z.enum([
  ...rechargeKindSchema.options,
  "transfer",
  "verify",
  "payout",
  ...aepsKindSchema.options,
]);
const mode = z.enum(creditModes);

export const sortDirectionSchema = z.enum(["asc", "desc"]);
export const reportSortSchema = z.enum(["date", "amount", "status"]);
export const reportExportRowCap = 5_000;

export const reportExportQuerySchema = z.object({
  service,
  from: z.iso.date().describe("First IST day, inclusive"),
  to: z.iso.date().describe("Last IST day, inclusive. Up to 31 days including both endpoints."),
  state: transactionStateSchema.optional(),
  search: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .describe(
      "Case-insensitive transaction ID, partner reference, bill number or UTR search. Sealed verification references with a lookup hash require an exact match.",
    ),
  sort: reportSortSchema.optional(),
  direction: sortDirectionSchema.optional(),
});

export const reportQuerySchema = reportExportQuerySchema.extend({
  cursor: cursor.optional().describe("Opaque cursor from the previous page"),
  limit: z.coerce
    .number()
    .pipe(z.literal([10, 25, 50]))
    .default(25)
    .meta({ enum: [10, 25, 50] }),
});

export const reportRowSchema = z.object({
  id: z.uuid(),
  service,
  kind: kind.nullable().optional().describe("Stored recharge, money transfer or AePS kind"),
  createdAt: timestamp,
  completedAt: timestamp.nullable(),
  amount: paise.describe("Amount in paise, excluding the fee for money transfers"),
  fee: paise.nullable().optional().describe("Money transfer or verification fee in paise"),
  gst: paise.nullable().optional().describe("Settlement GST in paise"),
  total: paise.describe("Total in paise, including any fee"),
  state: transactionStateSchema,
  reasonCode: z.string().nullable(),
  reference: z
    .string()
    .nullable()
    .describe("Partner, bank or operator reference. Null for credit."),
  operator: optionalText.describe("Recharge operator"),
  circle: optionalText.describe("Recharge circle"),
  number: optionalText.describe(
    "Full recharge number. Older receipts without a stored full number show only the last four characters.",
  ),
  biller: optionalText.describe("BBPS biller"),
  category: optionalText.describe("BBPS biller category"),
  customerName: optionalText.describe("BBPS customer name"),
  billNumber: optionalText.describe("BBPS bill number"),
  account: optionalText.describe(
    "First full BBPS biller parameter. Older receipts without full parameters show the first masked value.",
  ),
  senderMobile: optionalText.describe("Full money transfer sender mobile number"),
  senderName: optionalText.describe("Money transfer sender name, if captured"),
  beneficiaryName: optionalText.describe("Money transfer beneficiary name"),
  holderName: optionalText.describe("Settlement account holder name"),
  bankName: optionalText.describe("Money transfer or AePS bank"),
  accountNumber: optionalText.describe("Full beneficiary account number"),
  ifsc: optionalText.describe("Beneficiary bank IFSC"),
  mode: mode.nullable().optional().describe("Money transfer or credit deposit mode"),
  iin: optionalText.describe("AePS bank IIN"),
  customerMobile: optionalText.describe("Full AePS customer mobile number"),
  companyAccount: optionalText.describe("Credit account bank name and last four digits"),
  utr: optionalText.describe("Full credit deposit or settlement payout reference (UTR)"),
  depositDate: z.iso.date().nullable().optional(),
  decidedAt: timestamp.nullable().optional(),
});

export const reportCountsSchema = z.object({
  pending: z.int().nonnegative(),
  success: z.int().nonnegative(),
  failed: z.int().nonnegative(),
  reversed: z.int().nonnegative(),
});

export const reportPageSchema = z.object({
  service,
  items: z.array(reportRowSchema),
  nextCursor: cursor.nullable(),
  counts: reportCountsSchema,
});

export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportRow = z.infer<typeof reportRowSchema>;
export type ReportPage = z.infer<typeof reportPageSchema>;

export type ReportCounts = z.infer<typeof reportCountsSchema>;
