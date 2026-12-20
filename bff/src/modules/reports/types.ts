import { z } from "zod";
import {
  aepsKindSchema,
  creditModes,
  rechargeKindSchema,
  transactionStateSchema,
} from "../../core/contract/schemas.js";

export const reportServices = [
  "recharge",
  "bbps",
  "bc",
  "settlement",
  "aeps",
  "upi",
  "pg",
  "insurance",
  "cms",
  "network",
  "credit",
] as const;
const service = z.enum(reportServices);
const cursor = z.string().max(200);
const optionalText = z.string().nullable().optional();
const timestamp = z.iso.datetime();
const paise = z.number().int().nonnegative();

const pgMethods = ["card", "net_banking"] as const;
const pgCardTypes = ["debit", "credit"] as const;
const networkKinds = ["credit", "inter_network", "reversal"] as const;
const networkDirections = ["sent", "received"] as const;

const kind = z.enum([
  ...rechargeKindSchema.options,
  "transfer",
  "verify",
  "payout",
  ...aepsKindSchema.options,
  "dynamic_qr",
  ...pgMethods,
  ...networkKinds,
]);
const mode = z.enum(creditModes);

const reportFilterKeySchema = z.enum([
  "kind",
  "category",
  "mode",
  "transferDirection",
  "cardType",
  "cardNetwork",
]);
export type ReportFilterKey = z.infer<typeof reportFilterKeySchema>;

const reportFilterOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
});
const reportFilterSchema = z.object({
  key: reportFilterKeySchema,
  label: z.string(),
  options: z.array(reportFilterOptionSchema),
});
export type ReportFilter = z.infer<typeof reportFilterSchema>;

type FilterDef = {
  key: ReportFilterKey;
  label: string;
  options?: readonly { value: string; label: string }[];
  validate?: (value: string) => boolean;
};

const optionSet = (values: readonly string[]) => (value: string) => values.includes(value);

// Single source of truth for per-service filter validation and UI metadata.
export const reportServiceFilters: Partial<Record<z.infer<typeof service>, readonly FilterDef[]>> =
  {
    recharge: [
      {
        key: "kind",
        label: "Type",
        options: [
          { value: "prepaid", label: "Prepaid" },
          { value: "postpaid", label: "Postpaid" },
          { value: "dth", label: "DTH" },
        ],
        validate: optionSet(rechargeKindSchema.options),
      },
    ],
    bbps: [{ key: "category", label: "Category" }],
    aeps: [
      {
        key: "kind",
        label: "Type",
        options: [
          { value: "withdrawal", label: "Cash withdrawal" },
          { value: "balance", label: "Balance enquiry" },
          { value: "mini_statement", label: "Mini statement" },
          { value: "aadhaar_pay", label: "Aadhaar Pay" },
        ],
        validate: optionSet(aepsKindSchema.options),
      },
    ],
    credit: [
      {
        key: "mode",
        label: "Mode",
        options: [
          { value: "neft", label: "NEFT" },
          { value: "rtgs", label: "RTGS" },
          { value: "imps", label: "IMPS" },
          { value: "cash", label: "Cash deposit" },
        ],
        validate: optionSet(creditModes),
      },
    ],
    network: [
      {
        key: "transferDirection",
        label: "Direction",
        options: [
          { value: "sent", label: "Sent" },
          { value: "received", label: "Received" },
        ],
        validate: optionSet(networkDirections),
      },
    ],
    pg: [
      {
        key: "cardType",
        label: "Card type",
        options: [
          { value: "debit", label: "Debit card" },
          { value: "credit", label: "Credit card" },
        ],
        validate: optionSet(pgCardTypes),
      },
      { key: "cardNetwork", label: "Card network" },
    ],
  };

export const sortDirectionSchema = z.enum(["asc", "desc"]);
const reportSortSchema = z.enum(["date", "amount"]);
export const reportExportRowCap = 5_000;

const reportFilterQueryFields = {
  kind: kind.optional(),
  category: z.string().trim().min(1).max(64).optional(),
  mode: mode.optional(),
  transferDirection: z.enum(networkDirections).optional(),
  cardType: z.enum(pgCardTypes).optional(),
  cardNetwork: z.string().trim().min(1).max(40).optional(),
};

const reportFilterKeys = Object.keys(reportFilterQueryFields) as ReportFilterKey[];

function validateServiceFilters<
  T extends { service: z.infer<typeof service> } & Partial<Record<ReportFilterKey, string>>,
>(value: T, ctx: z.RefinementCtx) {
  const allowed = reportServiceFilters[value.service] ?? [];
  for (const key of reportFilterKeys) {
    const supplied = value[key];
    if (supplied === undefined) continue;
    const def = allowed.find((item) => item.key === key);
    if (!def || (def.validate && !def.validate(supplied))) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `Invalid ${key} filter for ${value.service}`,
      });
    }
  }
}

const reportExportQueryBaseSchema = z.object({
  service,
  from: z.iso.date().describe("First IST day, inclusive"),
  to: z.iso.date().describe("Last IST day, inclusive. Up to 31 days including both endpoints."),
  ...reportFilterQueryFields,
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

export const reportExportQuerySchema =
  reportExportQueryBaseSchema.superRefine(validateServiceFilters);

export const reportQuerySchema = reportExportQueryBaseSchema
  .extend({
    cursor: cursor.optional().describe("Opaque cursor from the previous page"),
    limit: z.coerce
      .number()
      .pipe(z.literal([10, 25, 50]))
      .default(25)
      .meta({ enum: [10, 25, 50] }),
  })
  .superRefine(validateServiceFilters);

export const reportRowSchema = z.object({
  id: z.uuid(),
  service,
  kind: kind
    .nullable()
    .optional()
    .describe("Stored recharge, money transfer, AePS, PG or network kind"),
  createdAt: timestamp,
  completedAt: timestamp.nullable(),
  amount: paise.describe("Amount in paise, excluding quoted fees for BBPS and money transfers"),
  fee: paise.nullable().optional().describe("Transaction, gateway or transfer fee in paise"),
  gst: paise.nullable().optional().describe("Settlement GST in paise"),
  total: paise.describe("Total in paise, including any fee"),
  settlementAmount: paise.nullable().optional().describe("PG net settlement amount in paise"),
  commission: paise.nullable().optional().describe("UPI cash withdrawal commission in paise"),
  walletCredit: paise.nullable().optional().describe("UPI wallet credit in paise"),
  state: transactionStateSchema,
  reasonCode: z.string().nullable(),
  reference: z
    .string()
    .nullable()
    .describe(
      "Partner, bank, gateway, provider or operator reference. Null for credit and network.",
    ),
  operator: optionalText.describe("Recharge operator"),
  circle: optionalText.describe("Recharge circle"),
  number: optionalText.describe(
    "Full recharge number. Older receipts without a stored full number show only the last four characters.",
  ),
  cmsKind: z.literal("cash_pickup").optional().describe("CMS employee cash pickup"),
  biller: optionalText.describe("BBPS or CMS biller"),
  category: optionalText.describe("BBPS biller category"),
  customerName: optionalText.describe("BBPS customer name"),
  billNumber: optionalText.describe("BBPS bill number"),
  cardLast4: optionalText.describe("Last four digits of a fetched credit card bill"),
  policyNumber: optionalText.describe("Insurance LIC policy number"),
  account: optionalText.describe(
    "First full BBPS biller parameter or CMS customer reference. Older BBPS receipts without full parameters show the first masked value.",
  ),
  senderMobile: optionalText.describe("Full money transfer sender mobile number"),
  senderName: optionalText.describe("Money transfer sender name, if captured"),
  beneficiaryName: optionalText.describe("Money transfer beneficiary name"),
  holderName: optionalText.describe("Settlement account holder name"),
  bankName: optionalText.describe("Money transfer or AePS bank"),
  accountNumber: optionalText.describe("Full beneficiary account number when available"),
  accountType: z.enum(["savings", "current"]).nullable().optional(),
  ifsc: optionalText.describe("Beneficiary bank IFSC"),
  mode: mode.nullable().optional().describe("Money transfer or credit deposit mode"),
  iin: optionalText.describe("AePS bank IIN"),
  customerMobile: optionalText.describe("Full AePS or UPI customer mobile number"),
  companyAccount: optionalText.describe("Credit account bank name and last four digits"),
  utr: optionalText.describe("Full credit deposit, settlement payout or UPI reference (UTR)"),
  depositDate: z.iso.date().nullable().optional(),
  decidedAt: timestamp.nullable().optional(),
  cardType: z.enum(pgCardTypes).nullable().optional().describe("PG card type"),
  cardNetwork: optionalText.describe("PG or BBPS card network"),
  transferDirection: z
    .enum(networkDirections)
    .nullable()
    .optional()
    .describe("Network transfer direction"),
  counterpartyId: optionalText.describe("Network transfer counterparty ID"),
  counterpartyName: optionalText.describe("Network transfer counterparty name"),
  counterpartyMobile: optionalText.describe("Full network transfer counterparty mobile number"),
  remarks: optionalText.describe("Network transfer remarks"),
});

const reportCountsSchema = z.object({
  success: z.int().nonnegative(),
});

export const reportPageSchema = z.object({
  service,
  items: z.array(reportRowSchema),
  nextCursor: cursor.nullable(),
  counts: reportCountsSchema,
  filters: z.array(reportFilterSchema).optional(),
});

export type ReportService = z.infer<typeof service>;
export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportRow = z.infer<typeof reportRowSchema>;

export type ReportCounts = z.infer<typeof reportCountsSchema>;
