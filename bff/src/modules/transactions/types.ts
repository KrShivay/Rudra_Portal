// Shared interface between the transaction service (C1) and its routes, txn-status worker
// and SSE fan-out (C3). The public BFF view never contains Core IDs or request details.
import { z } from "zod";
import {
  aepsEnquiryKinds,
  aepsHandoffSchema,
  dmtChunkSchema,
  aepsKindSchema,
  aepsResultSchema,
  bbpsBillerSchema,
  bbpsCardSchema,
  bbpsFetchSchema,
  bbpsResultSchema,
  bcResultSchema,
  paymentServiceCodeSchema,
  reasonCodes,
  rechargeKindSchema,
  transactionStateSchema,
  type Transaction,
} from "../../core/contract/schemas.js";
import { settlementReceiptSchema } from "../settlement/receipts.js";

export const bffReasonCodes = [...reasonCodes, "CORE_REJECTED", "CORE_UNAVAILABLE"] as const;

const timestamp = z.iso.datetime({ offset: false });
const rechargeReceiptSchema = z.object({
  kind: rechargeKindSchema,
  operatorName: z.string().max(80),
  circleName: z.string().max(80).optional(),
  // Full number; rows from before it was stored show the masked last four.
  number: z.string().max(32),
  amount: z.number().int().positive(),
  operatorRef: z.string().max(64),
  completedAt: timestamp,
});
export const moneyParitySchema = z.object({
  dmtChunks: z.array(dmtChunkSchema.extend({ message: z.string().optional() })).optional(),
  handoff: aepsHandoffSchema.optional(),
});
export const transactionViewSchema = moneyParitySchema.extend({
  // BFF transaction ID; also the clientRef sent to Core.
  id: z.uuid(),
  service: paymentServiceCodeSchema,
  amount: z.number().int().nonnegative(),
  state: transactionStateSchema,
  reason: z.object({ code: z.enum(bffReasonCodes) }).nullable(),
  partnerRef: z.string().max(64).nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: timestamp.nullable(),
  reversedAt: timestamp.nullable(),
  message: z.string().optional(),
});
const bbpsReceiptSchema = bbpsResultSchema.extend({
  billerName: bbpsBillerSchema.shape.name,
  category: bbpsBillerSchema.shape.category,
  params: z.record(z.string().max(64), z.string().max(128)),
  customerName: bbpsFetchSchema.shape.customerName,
  billNumber: bbpsFetchSchema.shape.billNumber,
  card: bbpsCardSchema.optional(),
  payerDocumentMasked: z.string().max(8).optional(),
  amount: z.number().int().positive(),
  completedAt: timestamp,
});
const dmtReceiptSchema = bcResultSchema
  .pick({
    bankRef: true,
    utr: true,
    verificationRef: true,
  })
  .extend({
    kind: z.enum(["verify", "transfer"]),
    senderMobile: z.string().max(32),
    beneficiaryName: z.string().max(80),
    bankName: z.string().max(80),
    // Full number; beneficiaries not added through the BFF show Core's masked form.
    accountNumber: z.string().max(32),
    ifsc: z.string().max(11),
    mode: z.enum(["imps", "neft"]).optional(),
    // Transfer amount (0 for a verification); the wallet debit is amount + fee.
    amount: z.number().int().min(0),
    fee: z.number().int().min(0),
    completedAt: timestamp,
  });
const aepsReceiptSchema = aepsResultSchema.omit({ customerName: true }).extend({
  kind: aepsKindSchema,
  customerMobile: z.string().regex(/^[0-9]{10}$/),
  amount: z.number().int().nonnegative(),
  completedAt: timestamp,
});
export const transactionDetailViewSchema = transactionViewSchema.extend({
  receipt: rechargeReceiptSchema.optional(),
  bbpsReceipt: bbpsReceiptSchema.optional(),
  dmtReceipt: dmtReceiptSchema.optional(),
  aepsReceipt: aepsReceiptSchema.optional(),
  settlementReceipt: settlementReceiptSchema.optional(),
  relatedRefundId: z.string().max(64).nullable().optional(),
  relatedRefundReference: z.string().max(64).nullable().optional(),
});
export type TransactionView = z.infer<typeof transactionViewSchema>;

export const createTransactionBodySchema = z.object({
  service: paymentServiceCodeSchema,
  amount: z
    .number()
    .int()
    .nonnegative()
    .describe(
      "Positive paise, or zero for AePS enquiries. Maximum 100,000,000 paise except settlement payouts, which include quoted fees and GST.",
    ),
  details: z.record(z.string().max(64), z.unknown()),
});
// The TPIN rides in the request body but is checked before the service and never stored.
// Optional in the schema so a missing value maps to TPIN_REQUIRED, not VALIDATION_ERROR.
export const createTransactionRequestSchema = createTransactionBodySchema
  .extend({
    tpin: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
  })
  .refine(
    ({ service, details, amount }) =>
      amount <= 100_000_000 || (service === "settlement" && details.kind === "payout"),
    { path: ["amount"], message: "Amount exceeds 100,000,000 paise" },
  )
  .refine(
    ({ service, amount, details }) => {
      const enquiry = service === "aeps" && aepsEnquiryKinds.some((kind) => kind === details.kind);
      return enquiry ? amount === 0 : amount > 0;
    },
    { path: ["amount"], message: "Invalid amount for this service or transaction kind" },
  );
type CreateTransactionBody = z.infer<typeof createTransactionBodySchema>;

export interface CreateTransactionInput extends CreateTransactionBody {
  agentId: string;
  // Browser Idempotency-Key (UUID), scoped per agent; never sent to Core.
  idempotencyKey: string;
  requestId: string;
  ip: string;
  traceparent?: string;
}

export interface TransactionService {
  // Reserve the key, persist the BFF row, audit, call Core. Returns the transaction in any
  // state (pending on unknown outcome). Replays return the current view with replayed=true.
  // Throws ApplicationError 409 IDEMPOTENCY_CONFLICT (same key, different body),
  // 409 REQUEST_IN_PROGRESS (same key in flight) and 503 SERVICE_UNAVAILABLE (Core not called).
  create(
    input: CreateTransactionInput,
  ): Promise<{ transaction: TransactionView; replayed: boolean }>;
  get(agentId: string, id: string): Promise<TransactionView | null>;
  // Worker step for one pending transaction: ask Core (by clientRef), apply allowed
  // transitions, publish changes. Null when the transaction does not exist.
  refresh(
    id: string,
    context: { requestId: string },
  ): Promise<{ view: TransactionView; changed: boolean; final: boolean } | null>;
  // Apply one Core transaction (from the change feed or a lookup): allowed transitions only,
  // publishes on change. Null when the BFF has no transaction with that clientRef.
  applyCoreTransaction(
    transaction: Transaction,
  ): Promise<{ view: TransactionView; changed: boolean } | null>;
  // Durable sweep: pending transactions whose next check is due (Redis job loss recovery).
  duePending(now: Date, limit: number): Promise<string[]>;
  // Change-feed cursor, stored durably in Postgres.
  readFeedCursor(): Promise<string | null>;
  writeFeedCursor(cursor: string): Promise<void>;
  // Delete expired idempotency records; returns the number removed.
  purgeExpiredIdempotency(now: Date): Promise<number>;
}

// Implemented by C3 (Redis pub/sub + BullMQ txn-status queue); injected into the service.
export interface TransactionEvents {
  changed(agentId: string, view: TransactionView): Promise<void>;
  scheduleCheck(id: string, attempt: number): Promise<void>;
}

// Redis pub/sub channel (ioredis keyPrefix does not apply to channels: prefix explicitly).
export const transactionChannel = (redisPrefix: string, agentId: string) =>
  `${redisPrefix}txn:${agentId}`;
export const txnStatusQueue = "txn-status";
