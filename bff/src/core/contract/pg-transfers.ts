import { z } from "zod";
import { onboardingPincodeSchema } from "./onboarding.js";
import { pgBrowserUrlSchema, pgIdSchema, pgOtpChallengeSchema, pgOtpVerifySchema } from "./pg.js";
import { agentParamsSchema, coreProblemSchema } from "./schemas.js";

const paise = z.number().int().nonnegative();
const amount = z
  .number("FIELD_PG_AMOUNT_RANGE")
  .int("FIELD_PG_AMOUNT_RANGE")
  .positive("FIELD_PG_AMOUNT_RANGE");
const basisPoints = z.number().int().min(0).max(10_000);
const bounds = z.object({ minAmount: amount, maxAmount: amount });
export const pgTransferConfigSchema = z.object({
  imps: bounds.extend({
    dailyLimit: amount,
    pennyDropFee: paise,
    feeBasisPoints: basisPoints,
    gstBasisPoints: basisPoints,
  }),
  intra: bounds.extend({ fixedBasisPoints: basisPoints }),
  inter: bounds.extend({ step: amount }),
  topUp: bounds.extend({ step: amount, sessionValiditySeconds: z.number().int().positive() }),
});
export type PgTransferConfig = z.infer<typeof pgTransferConfigSchema>;

const service = z.enum(["SENDER_TRANSFER", "VENDOR_TRANSFER"], "FIELD_PG_SERVICE");
const phone = z.string("FIELD_PG_MOBILE").regex(/^[6-9]\d{9}$/, "FIELD_PG_MOBILE");
const mobile = z.strictObject({ mobile: phone });
const sender = mobile.extend({ service });
const names = /^[A-Za-z]+(?: [A-Za-z]+)*$/;
const text = (field: string, max: number) => z.string(field).trim().min(1, field).max(max, field);
const name = (field: string) => text(field, 50).min(2, field).regex(names, field);
const address = (field: string) => text(field, 120).regex(/^[A-Za-z0-9 ,./#'-]+$/, field);
const profile = z.object({
  firstName: name("FIELD_PG_FIRST_NAME"),
  lastName: name("FIELD_PG_LAST_NAME"),
  dob: z.iso.date("FIELD_PG_DOB"),
  gender: z.enum(["male", "female", "other"], "FIELD_PG_GENDER"),
  pincode: z.string("FIELD_PG_PINCODE").regex(/^[1-9]\d{5}$/, "FIELD_PG_PINCODE"),
  stateName: name("FIELD_PG_STATE"),
  address1: address("FIELD_PG_ADDRESS"),
  address2: address("FIELD_PG_ADDRESS").optional(),
  district: name("FIELD_PG_DISTRICT"),
  city: name("FIELD_PG_CITY"),
  documentType: z.enum(["aadhaar", "voter_id"], "FIELD_PG_DOCUMENT"),
});
const register = sender
  .extend({ ...profile.shape, idNumber: text("FIELD_PG_DOCUMENT_NUMBER", 15) })
  .superRefine((input, ctx) => {
    if (input.firstName.toLowerCase() === input.lastName.toLowerCase())
      ctx.addIssue({ code: "custom", path: ["lastName"], message: "FIELD_PG_LAST_NAME" });
    const valid = input.documentType === "aadhaar" ? /^\d{12}$/ : /^[A-Za-z0-9]{10,15}$/;
    if (!valid.test(input.idNumber))
      ctx.addIssue({ code: "custom", path: ["idNumber"], message: "FIELD_PG_DOCUMENT_NUMBER" });
  });
const bank = z.object({ bankName: z.string(), ifsc: z.string() });
const nickname = text("FIELD_PG_NICKNAME", 50).regex(/^[A-Za-z0-9 .'-]+$/, "FIELD_PG_NICKNAME");
const bankAccount = z.strictObject({
  bankName: text("FIELD_PG_BANK", 100),
  accountNumber: z
    .string("FIELD_PG_ACCOUNT_NUMBER")
    .regex(/^[A-Za-z0-9]{6,40}$/, "FIELD_PG_ACCOUNT_NUMBER"),
  ifsc: z.string("FIELD_PG_IFSC").regex(/^[A-Z]{4}[A-Z0-9]{7}$/, "FIELD_PG_IFSC"),
  nickname,
});
const beneficiary = bankAccount.extend({
  id: z.uuid(),
  holderName: z.string(),
  status: z.enum(["active", "inactive"]),
});
const lookup = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("found"),
    name: z.string(),
    mobile: phone,
    profile: profile.extend({ idLast4: z.string().length(4) }),
    remainingDailyLimit: paise,
    dailyLimit: amount,
    beneficiaries: z.array(beneficiary),
  }),
  z.object({ status: z.literal("otp_required") }),
  z.object({ status: z.literal("registration_required") }),
]);
const fees = z.object({ fee: paise, gst: paise, totalCharges: paise });
const beneKey = sender.extend({ beneficiaryId: z.uuid("FIELD_PG_BENEFICIARY") });
const impsQuoteInput = beneKey.extend({ amount });
const expectedCharges = paise;
const intent = impsQuoteInput.extend({ nickname, expectedCharges, isMerchantOtp: z.boolean() });
const otpSend = z.discriminatedUnion("purpose", [
  sender.extend({ purpose: z.literal("view") }),
  intent.extend({ purpose: z.literal("transfer") }),
]);
const otpVerify = sender.extend(pgOtpVerifySchema.shape);
const proof = z.object({ otpRef: z.uuid(), purpose: z.enum(["view", "transfer"]) });
const impsQuote = fees.extend({ amount, debitAmount: amount, remainingDailyLimit: paise });
const receipt = impsQuote.extend({
  id: z.uuid(),
  service,
  mobile: phone,
  beneficiary,
  nickname,
  status: z.enum(["success", "failed"]),
  reason: z.literal("PARTNER_DECLINED").nullable(),
  createdAt: z.iso.datetime(),
});
const preview = bankAccount.extend({
  ...fees.shape,
  verificationId: z.uuid(),
  holderName: z.string(),
  expiresAt: z.iso.datetime(),
});
const agentId = z.uuid("FIELD_PG_RECIPIENT");
const party = z.object({ id: z.uuid(), name: z.string(), mobile: phone, zone: z.string() });
const mapped = party.extend({ balance: paise, relationship: z.enum(["parent", "sub_agent"]) });
const intra = z.strictObject({
  recipientId: agentId,
  amount,
  customBasisPoints: z
    .number("FIELD_PG_CUSTOM_CHARGE")
    .int("FIELD_PG_CUSTOM_CHARGE")
    .min(0, "FIELD_PG_CUSTOM_CHARGE")
    .max(10000, "FIELD_PG_CUSTOM_CHARGE"),
});
const intraQuote = intra.extend({
  fixedBasisPoints: basisPoints,
  fixedCharge: paise,
  customCharge: paise,
  finalAmount: amount,
  balance: paise,
});
const intraReceipt = intraQuote.extend({
  id: z.uuid(),
  recipient: party,
  status: z.literal("success"),
  createdAt: z.iso.datetime(),
});
const inter = z
  .strictObject({
    counterpartyId: agentId,
    amount,
    mode: z.enum(["push", "pull", "pull_any"], "FIELD_PG_INTER_MODE"),
    originalTransferId: z.uuid("FIELD_PG_ORIGINAL_TRANSFER").optional(),
  })
  .superRefine((input, ctx) => {
    if ((input.mode === "pull") !== !!input.originalTransferId)
      ctx.addIssue({
        code: "custom",
        path: ["originalTransferId"],
        message: "FIELD_PG_ORIGINAL_TRANSFER",
      });
  });
const interReceipt = z.object({
  id: z.uuid(),
  counterparty: party,
  amount,
  mode: inter.shape.mode,
  originalTransferId: z.uuid().nullable(),
  remaining: paise.nullable(),
  status: z.literal("success"),
  createdAt: z.iso.datetime(),
});
const topUp = z.object({
  id: z.uuid(),
  amount,
  status: z.enum(["pending", "success", "failed", "expired"]),
  redirectUrl: pgBrowserUrlSchema.nullable(),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});

const problemResponses = {
  404: coreProblemSchema,
  409: coreProblemSchema,
  422: coreProblemSchema,
  429: coreProblemSchema,
  503: coreProblemSchema,
};
const clientRef = z.uuid();
function read<S extends z.ZodType>(path: string, summary: string, result: S) {
  return {
    method: "GET" as const,
    path: "/v1/agents/:agentId/pg" + path,
    summary,
    params: agentParamsSchema,
    responses: { 200: result, ...problemResponses },
  };
}
function byId<S extends z.ZodType>(path: string, summary: string, result: S) {
  return { ...read(path, summary, result), params: agentParamsSchema.extend(pgIdSchema.shape) };
}
function post<B extends z.ZodType, S extends z.ZodType>(
  path: string,
  summary: string,
  body: B,
  result: S,
) {
  return { ...read(path, summary, result), method: "POST" as const, body };
}
function money<B extends z.ZodObject, S extends z.ZodType>(
  path: string,
  summary: string,
  body: B,
  result: S,
) {
  return {
    ...post(path, summary, body, result),
    requiresIdempotencyKey: true as const,
    responses: { 201: result, 200: result, ...problemResponses },
  };
}

const interBody = inter.safeExtend({ clientRef });
export const pgTransferOperations = {
  getPgTransferConfig: read(
    "/transfer-config",
    "Read PG wallet transfer limits and rates",
    pgTransferConfigSchema,
  ),
  lookupPgImpsSender: post(
    "/imps/senders/lookup",
    "Search for a PG sender or vendor",
    sender,
    lookup,
  ),
  lookupPgImpsPincode: post(
    "/imps/pincode",
    "Find the state and district for a sender postal code",
    z.strictObject({ pincode: profile.shape.pincode }),
    onboardingPincodeSchema,
  ),
  registerPgImpsSender: post("/imps/senders", "Register a PG sender or vendor", register, lookup),
  sendPgImpsOtp: post("/imps/otp", "Send view or transfer OTP", otpSend, pgOtpChallengeSchema),
  verifyPgImpsOtp: post("/imps/otp/verify", "Verify PG sender or transfer OTP", otpVerify, proof),
  listPgImpsBanks: read(
    "/imps/banks",
    "List banks supported for PG beneficiary verification",
    z.object({ items: z.array(bank) }),
  ),
  quotePgImpsPennyDrop: post(
    "/imps/penny-drop/quote",
    "Quote a PG beneficiary verification fee",
    sender,
    fees,
  ),
  verifyPgImpsBeneficiary: money(
    "/imps/penny-drop",
    "Charge and verify a PG beneficiary at the bank",
    sender.extend({ ...bankAccount.shape, expectedCharges, clientRef }),
    preview,
  ),
  confirmPgImpsBeneficiary: post(
    "/imps/beneficiaries",
    "Save the bank-verified beneficiary",
    sender.extend({ verificationId: z.uuid("FIELD_PG_VERIFICATION") }),
    beneficiary,
  ),
  deactivatePgImpsBeneficiary: {
    ...post("/imps/beneficiaries/status", "Deactivate a PG beneficiary", beneKey, beneficiary),
    method: "PUT" as const,
  },
  quotePgImpsTransfer: post("/imps/quote", "Quote a PG IMPS transfer", impsQuoteInput, impsQuote),
  createPgImpsTransfer: money(
    "/imps/transfers",
    "Submit PG IMPS and return its receipt",
    intent.extend({ otpRef: z.uuid("FIELD_OTP_CHALLENGE"), clientRef }),
    receipt,
  ),
  listPgImpsTransfers: {
    ...read(
      "/imps/transfers",
      "Read the last five successful PG IMPS transfers",
      z.object({ items: z.array(receipt) }),
    ),
    query: z.object({ service }),
  },
  getPgImpsTransfer: byId("/imps/transfers/:id", "Read an owned PG IMPS receipt", receipt),
  lookupPgIntraRecipient: post("/intra-ft/recipient", "Find a PG agent by mobile", mobile, party),
  quotePgIntraTransfer: post("/intra-ft/quote", "Quote a PG Intra FT transfer", intra, intraQuote),
  createPgIntraTransfer: money(
    "/intra-ft/transfers",
    "Submit a PG Intra FT transfer",
    intra.extend({ expectedFinalAmount: amount, clientRef }),
    intraReceipt,
  ),
  listPgInterAgents: read(
    "/inter-ft/agents",
    "List mapped PG agents with balances",
    z.object({ items: z.array(mapped) }),
  ),
  searchPgInterAgent: post(
    "/inter-ft/agents/search",
    "Find a mapped PG agent by mobile",
    mobile,
    mapped,
  ),
  createPgInterTransfer: money(
    "/inter-ft/transfers",
    "Push or pull funds between mapped PG agents",
    interBody,
    interReceipt,
  ),
  createPgTopUp: money(
    "/add-funds/sessions",
    "Start a hosted PG wallet top-up",
    z.strictObject({ amount, returnUrl: pgBrowserUrlSchema, clientRef }),
    topUp,
  ),
  getPgTopUp: byId("/add-funds/sessions/:id", "Read PG wallet top-up status", topUp),
};

export type PgTransferOperation = keyof typeof pgTransferOperations;
export type PgTransferBody<K extends PgTransferOperation> =
  (typeof pgTransferOperations)[K] extends { body: infer B extends z.ZodType }
    ? z.output<B>
    : never;
export type PgTransferResponse<K extends PgTransferOperation> = z.output<
  (typeof pgTransferOperations)[K]["responses"][200]
>;
