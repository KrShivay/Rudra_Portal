import { requestGeoJson } from "../../platform/request-geo.js";
import { createHash, randomUUID } from "node:crypto";
import postgres from "postgres";
import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import { bcTransferFee, bcVerifyFee, maskAadhaar } from "../contract/bc.js";
import { dmtChunkPlanSchema, dmtChunkSchema } from "../contract/schemas.js";
import type { dmtConfigSchema } from "../contract/schemas.js";
import type {
  BcDetails,
  CreateTransaction,
  DmtBeneficiary,
  DmtIfscInfo,
  DmtQuote,
  DmtSender,
  dmtAddBeneficiarySchema,
  dmtKycBiometricSchema,
  dmtKycOtpRequestSchema,
  dmtKycOtpVerifySchema,
  dmtQuoteRequestSchema,
  dmtRegisterSenderSchema,
  dmtVerifySenderSchema,
} from "../contract/schemas.js";

import { pidQualityAccepted } from "./helpers.js";

type Sql = postgres.Sql;
type Row = postgres.Row;

// Deterministic fictional behaviour (see docs/CORE_CONTRACT.md).
const validOtp = "123456";
const otpTtlMs = 10 * 60_000;
export const defaultDmtConfig = {
  splitEnabled: true,
  chunkAmount: 500_000,
  requiredSenderFields: [],
} satisfies z.infer<typeof dmtConfigSchema>;

export function listDmtBanks() {
  const banks = new Map(
    Object.entries(ifscTable).map(([ifsc, bank]) => [ifsc.slice(0, 4), bank.bank]),
  );
  return { items: [...banks].map(([ifscPrefix, name]) => ({ name, ifscPrefix })) };
}

export async function getDmtChunk(sql: Sql, agentId: string, clientRef: string, chunkId: string) {
  const [row] = await sql`select result from transactions
    where agent_id=${agentId} and client_ref=${clientRef} and service='bc'`;
  const chunk = (row?.result?.chunks as unknown[] | undefined)?.find(
    (item) => (item as { id?: string }).id === chunkId,
  );
  if (!chunk)
    return fail("SIM_DMT_TRANSFER_CHUNK_ID_UNKNOWN", 404, "NOT_FOUND", "Transfer chunk not found");
  return dmtChunkSchema.parse(chunk);
}

const quoteTtlMs = 5 * 60_000;
const monthlyLimit = { none: 2_500_000, verified: 20_000_000 } as const;

const ifscTable: Record<string, { bank: string; branch: string }> = {
  FICT0000001: { bank: "Fictional Bank", branch: "Main Branch" },
  FICT0000002: { bank: "Fictional Bank", branch: "Harbour Branch" },
  SAMP0000001: { bank: "Sample Co-operative Bank", branch: "Central Branch" },
  DEMO0000001: { bank: "Demo Bank of India", branch: "Market Road Branch" },
};

const fail = (reason: string, status: number, code: string, message: string): never => {
  throw new ApplicationError(status, code, message, { reason });
};
const iso = (value: unknown) => new Date(value as string).toISOString();
const hashAccount = (account: string) => createHash("sha256").update(account).digest("hex");

export function lookupIfsc(ifsc: string): DmtIfscInfo {
  const entry = ifscTable[ifsc];
  if (!entry) return fail("SIM_DMT_IFSC_DIRECTORY_MISS", 404, "NOT_FOUND", "IFSC not found");
  return { ifsc, ...entry };
}

async function senderView(sql: Sql, row: Row): Promise<DmtSender> {
  const monthly = monthlyLimit[row.kyc as keyof typeof monthlyLimit];
  const [usage] =
    await sql`select coalesce(sum(d.amount),0) as used from dmt_transfers d join transactions t on t.id=d.transaction_id where d.sender_mobile=${row.mobile} and d.kind='transfer' and t.state in ('pending','success') and d.created_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`;
  const used = Number(usage?.used ?? 0);
  return {
    mobile: row.mobile,
    name: row.name,
    status: row.status,
    kyc: row.kyc,
    aadhaarMasked: row.aadhaar_masked,
    limits: { monthly, used, available: Math.max(0, monthly - used) },
  };
}

async function findSender(sql: Sql, mobile: string): Promise<Row> {
  const [row] = await sql`select * from dmt_senders where mobile=${mobile}`;
  return row ?? fail("SIM_DMT_SENDER_MOBILE_UNKNOWN", 404, "SENDER_NOT_FOUND", "Sender not found");
}

async function activeSender(sql: Sql, mobile: string): Promise<Row> {
  const row = await findSender(sql, mobile);
  if (row.status !== "active")
    return fail("SIM_DMT_SENDER_NOT_ACTIVATED", 409, "SENDER_NOT_ACTIVE", "Sender is not active");
  return row;
}

async function issueOtp(sql: Sql, mobile: string, purpose: string, aadhaarMasked: string | null) {
  const ref = randomUUID();
  await sql`insert into dmt_otp_requests (ref,mobile,purpose,aadhaar_masked,expires_at) values (${ref},${mobile},${purpose},${aadhaarMasked},${new Date(Date.now() + otpTtlMs)})`;
  return ref;
}

async function consumeOtp(sql: Sql, ref: string, mobile: string, purpose: string, otp: string) {
  if (otp !== validOtp)
    return fail("SIM_DMT_OTP_VALUE_MISMATCH", 422, "OTP_INVALID", "Invalid OTP");
  const [row] = await sql`update dmt_otp_requests set expires_at=clock_timestamp()
    where ref=${ref} and mobile=${mobile} and purpose=${purpose} and expires_at > clock_timestamp()
    returning *`;
  return row ?? fail("SIM_DMT_OTP_CHALLENGE_UNUSABLE", 422, "OTP_INVALID", "Invalid OTP");
}

export async function getSender(sql: Sql, mobile: string) {
  return senderView(sql, await findSender(sql, mobile));
}

export async function registerSender(
  sql: Sql,
  body: z.infer<typeof dmtRegisterSenderSchema>,
  config: z.infer<typeof dmtConfigSchema> = defaultDmtConfig,
): Promise<{ otpRef: string }> {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`dmt-sender:${body.mobile}`}, 0))`;
    const [existing] = await tx`select status from dmt_senders where mobile=${body.mobile}`;
    if (existing?.status === "active")
      return fail(
        "SIM_DMT_REGISTER_SENDER_ALREADY_ACTIVE",
        409,
        "SENDER_EXISTS",
        "Sender already exists",
      );
    if (config.requiredSenderFields.some((field) => !body[field]))
      return fail(
        "SIM_DMT_REGISTER_REQUIRED_FIELDS_MISSING",
        422,
        "VALIDATION_ERROR",
        "Sender registration fields are required",
      );
    await tx`insert into dmt_senders (mobile,agent_id,name,status,address,date_of_birth,pincode)
      values (${body.mobile},${body.agentId},${body.name},'otp_pending',${body.address ?? null},
        ${body.dateOfBirth ?? null},${body.pincode ?? null})
      on conflict (mobile) do update set agent_id=excluded.agent_id, name=excluded.name,
        address=excluded.address, date_of_birth=excluded.date_of_birth, pincode=excluded.pincode`;
    return { otpRef: await issueOtp(tx, body.mobile, "sender", null) };
  });
}

export async function verifySender(
  sql: Sql,
  mobile: string,
  body: z.infer<typeof dmtVerifySenderSchema>,
) {
  await findSender(sql, mobile);
  await consumeOtp(sql, body.otpRef, mobile, "sender", body.otp);
  await sql`update dmt_senders set status='active' where mobile=${mobile}`;
  return getSender(sql, mobile);
}

export async function startKycOtp(
  sql: Sql,
  mobile: string,
  body: z.infer<typeof dmtKycOtpRequestSchema>,
): Promise<{ kycRef: string }> {
  await activeSender(sql, mobile);
  return { kycRef: await issueOtp(sql, mobile, "kyc", maskAadhaar(body.aadhaar)) };
}

export async function verifyKycOtp(
  sql: Sql,
  mobile: string,
  body: z.infer<typeof dmtKycOtpVerifySchema>,
) {
  await findSender(sql, mobile);
  const request = await consumeOtp(sql, body.kycRef, mobile, "kyc", body.otp);
  await sql`update dmt_senders set kyc='verified', aadhaar_masked=${request.aadhaar_masked} where mobile=${mobile}`;
  return getSender(sql, mobile);
}

// The PID block is read only for its quality score and is never stored or logged.
export async function submitKycBiometric(
  sql: Sql,
  mobile: string,
  body: z.infer<typeof dmtKycBiometricSchema>,
) {
  await activeSender(sql, mobile);
  if (!pidQualityAccepted(body.pidData))
    return fail(
      "SIM_DMT_KYC_BIOMETRIC_REJECTED",
      422,
      "KYC_FAILED",
      "Biometric verification failed",
    );
  await sql`update dmt_senders set kyc='verified', aadhaar_masked=${maskAadhaar(body.aadhaar)} where mobile=${mobile}`;
  return getSender(sql, mobile);
}

const beneficiaryView = (row: Row): DmtBeneficiary => ({
  id: row.id,
  name: row.name,
  bankName: row.bank_name,
  ifsc: row.ifsc,
  accountMasked: row.account_masked,
  verified: row.verified_name !== null,
  verifiedName: row.verified_name,
});

export async function listBeneficiaries(sql: Sql, mobile: string) {
  await findSender(sql, mobile);
  const rows =
    await sql`select * from dmt_beneficiaries where sender_mobile=${mobile} order by created_at,id`;
  return { items: rows.map(beneficiaryView) };
}

export async function addBeneficiary(
  sql: Sql,
  mobile: string,
  body: z.infer<typeof dmtAddBeneficiarySchema>,
) {
  await activeSender(sql, mobile);
  const ifsc = ifscTable[body.ifsc];
  const accountHash = hashAccount(body.accountNumber);
  const accountMasked = `${"X".repeat(body.accountNumber.length - 4)}${body.accountNumber.slice(-4)}`;
  return sql.begin(async (tx) => {
    let verifiedName: string | null = null;
    if (body.verificationRef) {
      // Lock the outcome before consuming the reference, including against reversals.
      const [outcome] = await tx`select id from transactions where id=${body.verificationRef}
        and state='success' and completed_at > now() - interval '30 minutes' for update`;
      const [verification] = outcome
        ? await tx`update dmt_transfers set verification_used_at=now()
            where transaction_id=${outcome.id} and kind='verify' and beneficiary_id is null
            and sender_mobile=${mobile} and account_hash=${accountHash} and ifsc=${body.ifsc}
            and verification_used_at is null returning verified_name`
        : [];
      if (!verification?.verified_name)
        return fail(
          "SIM_DMT_ADD_BENEFICIARY_VERIFICATION_UNUSABLE",
          422,
          "VERIFICATION_INVALID",
          "Account verification is invalid or has expired",
        );
      verifiedName = verification.verified_name;
    }
    if (!ifsc)
      return fail("SIM_DMT_ADD_BENEFICIARY_IFSC_UNKNOWN", 422, "VALIDATION_ERROR", "Unknown IFSC");
    const [row] = await tx`insert into dmt_beneficiaries
      (id,sender_mobile,name,bank_name,ifsc,account_masked,account_hash,verified_name)
      values (${randomUUID()},${mobile},${verifiedName ?? body.name},${ifsc.bank},${body.ifsc},${accountMasked},${accountHash},${verifiedName})
      on conflict (sender_mobile,ifsc,account_hash) do update
      set name=excluded.name, verified_name=excluded.verified_name
      where excluded.verified_name is not null and dmt_beneficiaries.verified_name is null
      returning *`;
    return row
      ? beneficiaryView(row)
      : fail(
          "SIM_DMT_ADD_BENEFICIARY_ALREADY_EXISTS",
          409,
          "BENEFICIARY_EXISTS",
          "Beneficiary already exists",
        );
  });
}

export async function deleteBeneficiary(sql: Sql, id: string) {
  const rows = await sql`delete from dmt_beneficiaries where id=${id} returning id`;
  if (!rows.length)
    fail(
      "SIM_DMT_DELETE_BENEFICIARY_NOT_OWNED",
      404,
      "BENEFICIARY_NOT_FOUND",
      "Beneficiary not found",
    );
}

export async function createQuote(
  sql: Sql,
  body: z.infer<typeof dmtQuoteRequestSchema>,
  config: z.infer<typeof dmtConfigSchema> = defaultDmtConfig,
): Promise<DmtQuote> {
  await activeSender(sql, body.senderMobile);
  const amount = body.kind === "transfer" ? body.amount : 0;
  const chunks = [];
  if (body.kind === "transfer" && config.splitEnabled) {
    if (Math.ceil(amount / config.chunkAmount) > 1000)
      return fail(
        "SIM_DMT_QUOTE_SPLIT_CAPACITY_EXCEEDED",
        422,
        "AMOUNT_OUT_OF_RANGE",
        "The transfer exceeds the configured split capacity",
      );
    for (let remaining = amount; remaining > 0; remaining -= config.chunkAmount) {
      const principal = Math.min(remaining, config.chunkAmount);
      chunks.push({ amount: principal, fee: bcTransferFee(principal) });
    }
  }
  const fee = chunks.length
    ? chunks.reduce((sum, chunk) => sum + chunk.fee, 0)
    : body.kind === "transfer"
      ? bcTransferFee(amount)
      : bcVerifyFee;
  const mode = body.kind === "transfer" ? body.mode : null;
  const expiresAt = new Date(Date.now() + quoteTtlMs);
  const quoteRef = randomUUID();
  await sql`insert into dmt_quotes (ref,sender_mobile,kind,mode,amount,fee,expires_at,chunks)
    values (${quoteRef},${body.senderMobile},${body.kind},${mode},${amount},${fee},${expiresAt},
      ${chunks.length ? sql.json(chunks) : null})`;
  return {
    quoteRef,
    amount,
    fee,
    total: amount + fee,
    expiresAt: iso(expiresAt),
    ...(chunks.length && { split: { chunkCount: chunks.length, chunks } }),
  };
}

export interface PreparedBc {
  details: BcDetails;
  beneficiary: Row | null;
  quoteRef: string | null;
  // The amount that counts against the sender's limit and drives the amount triggers.
  transferAmount: number;
  verificationTrigger?: number;
  limitExceeded: boolean;
  chunks?: z.infer<typeof dmtChunkPlanSchema>[];
}

// Validates a BC create before anything is written; HTTP errors here create nothing.
export async function prepareBc(
  tx: postgres.TransactionSql,
  { details, amount }: Extract<CreateTransaction, { service: "bc" }>,
): Promise<PreparedBc> {
  const sender = await activeSender(tx, details.senderMobile);
  if ("account" in details) {
    lookupIfsc(details.account.ifsc);
    if (amount !== bcVerifyFee)
      return fail(
        "SIM_DMT_NEW_ACCOUNT_VERIFICATION_FEE_MISMATCH",
        422,
        "QUOTE_INVALID",
        "Amount does not match the fee",
      );
    const suffix = Number(details.account.accountNumber.slice(-2));
    return {
      details,
      beneficiary: null,
      quoteRef: null,
      transferAmount: 0,
      verificationTrigger: [11, 12, 13].includes(suffix) ? suffix : undefined,
      limitExceeded: false,
    };
  }
  const [beneficiary] =
    await tx`select * from dmt_beneficiaries where id=${details.beneficiaryId} and sender_mobile=${details.senderMobile}`;
  if (!beneficiary)
    return fail(
      "SIM_DMT_SUBMISSION_BENEFICIARY_NOT_OWNED",
      404,
      "BENEFICIARY_NOT_FOUND",
      "Beneficiary not found",
    );
  if (details.kind === "verify") {
    if (amount !== bcVerifyFee)
      return fail(
        "SIM_DMT_SAVED_ACCOUNT_VERIFICATION_FEE_MISMATCH",
        422,
        "QUOTE_INVALID",
        "Amount does not match the fee",
      );
    return { details, beneficiary, quoteRef: null, transferAmount: 0, limitExceeded: false };
  }
  const [quote] = await tx`select * from dmt_quotes where ref=${details.quoteRef}`;
  if (
    !quote ||
    quote.used_by !== null ||
    quote.kind !== "transfer" ||
    quote.sender_mobile !== details.senderMobile ||
    quote.mode !== details.mode ||
    new Date(quote.expires_at).getTime() <= Date.now() ||
    Number(quote.amount) + Number(quote.fee) !== amount
  )
    return fail(
      "SIM_DMT_TRANSFER_QUOTE_UNUSABLE",
      422,
      "QUOTE_INVALID",
      "Quote is unknown, expired or does not match",
    );
  const { limits } = await senderView(tx, sender);
  const transferAmount = Number(quote.amount);
  return {
    details,
    beneficiary,
    quoteRef: details.quoteRef,
    transferAmount,
    ...(Array.isArray(quote.chunks) && {
      chunks: quote.chunks.map((chunk) => dmtChunkPlanSchema.parse(chunk)),
    }),
    limitExceeded: transferAmount > limits.available,
  };
}

// Stores the BC link row once the transaction row exists and returns the final row.
export async function recordBc(
  tx: postgres.TransactionSql,
  row: Row,
  bc: PreparedBc,
  clientRef: string,
): Promise<Row> {
  const { details } = bc;
  const account = "account" in details ? details.account : undefined;
  const verifiedName =
    details.kind === "verify"
      ? account
        ? account.accountNumber.endsWith("42")
          ? "ASHA FICTIONAL"
          : "RAVI FICTIONAL"
        : String(bc.beneficiary?.name).toUpperCase()
      : null;
  await tx`insert into dmt_transfers
    (geo,transaction_id,sender_mobile,beneficiary_id,kind,amount,verified_name,account_hash,ifsc)
    values (${requestGeoJson(tx)},${row.id},${details.senderMobile},${"beneficiaryId" in details ? details.beneficiaryId : null},
    ${details.kind},${bc.transferAmount},${verifiedName},${account ? hashAccount(account.accountNumber) : null},${account?.ifsc ?? null})`;
  if (bc.quoteRef) await tx`update dmt_quotes set used_by=${clientRef} where ref=${bc.quoteRef}`;
  const finalized = row.state === "success" ? await finalizeBcSuccess(tx, row.id) : row;
  const chunk = bc.chunks?.length === 1 ? bc.chunks[0] : undefined;
  if (!chunk) return finalized;
  const [updated] = await tx`update transactions set result=${tx.json({
    ...finalized.result,
    chunks: [
      {
        ...chunk,
        id: finalized.id,
        reference: finalized.partner_ref ?? `DMT-${finalized.id}`,
        state: finalized.state,
        reasonCode: finalized.reason_code,
        completedAt: finalized.completed_at ? iso(finalized.completed_at) : null,
      },
    ],
  })} where id=${row.id} returning *`;
  return updated!;
}

// Called when a BC transaction becomes successful: sets the result and, for a penny drop,
// marks the beneficiary verified.
export async function finalizeBcSuccess(tx: postgres.TransactionSql, id: string): Promise<Row> {
  const [link] =
    await tx`select d.*, t.partner_ref from dmt_transfers d join transactions t on t.id=d.transaction_id where d.transaction_id=${id}`;
  if (!link) throw new Error("Missing BC link");
  const bankRef = String(link.partner_ref);
  const result =
    link.kind === "verify"
      ? {
          bankRef,
          verifiedName: link.verified_name,
          ...(link.beneficiary_id === null && { verificationRef: id }),
        }
      : {
          bankRef,
          utr: bankRef.startsWith("DMT-") ? `UTR-${id}` : `UTR${bankRef.replace(/\D/g, "")}`,
        };
  if (link.kind === "verify" && link.beneficiary_id !== null)
    await tx`update dmt_beneficiaries set verified_name=${link.verified_name} where id=${link.beneficiary_id}`;
  const [updated] =
    await tx`update transactions set result=${tx.json(result)} where id=${id} returning *`;
  if (!updated) throw new Error("Update failed");
  return updated;
}
