import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";
import type {
  PgTransferBody,
  PgTransferConfig,
  PgTransferResponse,
} from "../contract/pg-transfers.js";
import { lookupPgIfsc } from "./pg.js";
import { getPgWallet } from "./pg-wallet.js";
import { checkPgAmount, pgDebit, pgFee, pgLock, pgMoney, type PgSql } from "./pg-transfer-money.js";

type Sender = PgTransferBody<"lookupPgImpsSender">;
type Beneficiary = PgTransferResponse<"confirmPgImpsBeneficiary">;
type Intent = PgTransferBody<"sendPgImpsOtp"> & { purpose: "transfer" };
const banks = ["FICT0000001", "FICT0000002", "SAMP0000001", "DEMO0000001"];
export const pgImpsBanks = () => ({ items: banks.map(lookupPgIfsc) });

function senderKey({ service, mobile }: Sender) {
  return `pg-imps:${service}:${mobile}`;
}

async function senderRow(sql: PgSql, agentId: string, { service, mobile }: Sender) {
  const [row] = await sql`select s.name,s.profile, exists(select 1 from pg_imps_access a
    where a.service=s.service and a.mobile=s.mobile and a.agent_id=${agentId}) as allowed
    from pg_imps_senders s where s.service=${service} and s.mobile=${mobile}`;
  return row;
}

async function requireSender(sql: PgSql, agentId: string, sender: Sender) {
  if (!(await senderRow(sql, agentId, sender))?.allowed)
    throw new ApplicationError(404, "SENDER_NOT_FOUND", "PG sender unavailable", {
      reason: "SIM_PG_IMPS_SENDER_NOT_ALLOWED",
    });
}

async function remaining(sql: PgSql, sender: Sender, config: PgTransferConfig) {
  const [row] = await sql`select coalesce(sum((receipt->>'amount')::bigint),0) as used
    from pg_transfer_writes where operation='createPgImpsTransfer'
    and receipt->>'service'=${sender.service} and receipt->>'mobile'=${sender.mobile}
    and receipt->>'status'='success' and created_at >= date_trunc('day',now(),'Asia/Kolkata')`;
  return Math.max(0, config.imps.dailyLimit - Number(row!.used));
}

export async function lookupPgImpsSender(
  sql: PgSql,
  agentId: string,
  input: Sender,
  config: PgTransferConfig,
): Promise<PgTransferResponse<"lookupPgImpsSender">> {
  const row = await senderRow(sql, agentId, input);
  if (!row) return { status: "registration_required" };
  if (!row.allowed) return { status: "otp_required" };
  const records = await sql`select details from pg_imps_beneficiaries
    where agent_id=${agentId} and service=${input.service} and mobile=${input.mobile} and active order by created_at,id`;
  return {
    status: "found",
    name: row.name,
    mobile: input.mobile,
    profile: row.profile,
    dailyLimit: config.imps.dailyLimit,
    remainingDailyLimit: await remaining(sql, input, config),
    beneficiaries: records.map((record) => record.details as Beneficiary),
  };
}

export async function registerPgImpsSender(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"registerPgImpsSender">,
  config: PgTransferConfig,
) {
  const { service, mobile, firstName, lastName, dob, idNumber, ...profile } = input;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const age =
    Number(today.slice(0, 4)) - Number(dob.slice(0, 4)) - Number(today.slice(5) < dob.slice(5));
  if (age < 18 || age > 120)
    throw new ApplicationError(422, "PG_IMPS_AGE", "Sender must be 18 to 120", {
      reason: "SIM_PG_IMPS_SENDER_AGE_OUT_OF_RANGE",
    });
  await sql.begin(async (tx) => {
    await pgLock(tx, senderKey(input));
    if (await senderRow(tx, agentId, input)) return;
    await tx`insert into pg_imps_senders (service,mobile,name,profile) values
      (${service},${mobile},${firstName + " " + lastName},${tx.json({ ...profile, firstName, lastName, dob, idLast4: idNumber.slice(-4) })})`;
    await tx`insert into pg_imps_access (agent_id,service,mobile) values (${agentId},${service},${mobile})`;
  });
  return lookupPgImpsSender(sql, agentId, input, config);
}

function intentHash({
  service,
  mobile,
  beneficiaryId,
  amount,
  nickname,
  expectedCharges,
  isMerchantOtp,
}: Omit<Intent, "purpose">) {
  return requestHash({
    service,
    mobile,
    beneficiaryId: beneficiaryId.toLowerCase(),
    amount,
    nickname,
    expectedCharges,
    isMerchantOtp,
  });
}

export async function sendPgImpsOtp(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"sendPgImpsOtp">,
  config: PgTransferConfig,
) {
  return sql.begin(async (tx) => {
    await pgLock(tx, senderKey(input));
    if (!(await senderRow(tx, agentId, input)))
      throw new ApplicationError(404, "SENDER_NOT_FOUND", "Sender not found", {
        reason: "SIM_PG_IMPS_OTP_SENDER_UNKNOWN",
      });
    if (input.purpose === "transfer") {
      const quote = await quotePgImpsTransfer(tx, agentId, input, config);
      checkCharges(quote.totalCharges, input.expectedCharges);
    }
    const now = new Date();
    const recent = await tx`select created_at from pg_imps_otps where agent_id=${agentId}
      and service=${input.service} and mobile=${input.mobile} and purpose=${input.purpose}
      and created_at > ${new Date(now.getTime() - 600_000)} order by created_at desc limit 3`;
    if (recent.length === 3)
      throw new ApplicationError(429, "PG_OTP_LIMIT", "OTP send limit reached", {
        reason: "SIM_PG_IMPS_OTP_SEND_LIMIT_REACHED",
      });
    if (recent[0] && now.getTime() - recent[0].created_at.getTime() < 30_000)
      throw new ApplicationError(429, "PG_OTP_COOLDOWN", "Wait before asking for another OTP", {
        reason: "SIM_PG_IMPS_OTP_RESEND_TOO_SOON",
      });
    await tx`update pg_imps_otps set closed_at=${now} where agent_id=${agentId}
      and service=${input.service} and mobile=${input.mobile} and purpose=${input.purpose} and closed_at is null`;
    const otpRef = randomUUID();
    const expiresAt = new Date(now.getTime() + 300_000);
    const merchant = input.purpose === "transfer" && input.isMerchantOtp;
    await tx`insert into pg_imps_otps (id,agent_id,service,mobile,purpose,merchant,intent_hash,expires_at)
      values (${otpRef},${agentId},${input.service},${input.mobile},${input.purpose},
        ${merchant},${input.purpose === "transfer" ? intentHash(input) : null},${expiresAt})`;
    return {
      otpRef,
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: new Date(now.getTime() + 30_000).toISOString(),
    };
  });
}

async function openOtp(
  tx: postgres.TransactionSql,
  agentId: string,
  input: Sender & { otpRef: string },
) {
  const [row] = await tx`select * from pg_imps_otps where id=${input.otpRef} and agent_id=${agentId}
    and service=${input.service} and mobile=${input.mobile} and closed_at is null and expires_at>now() for update`;
  if (!row)
    throw new ApplicationError(409, "PG_OTP_EXPIRED", "Request a new OTP", {
      reason: "SIM_PG_IMPS_OTP_CHALLENGE_UNUSABLE",
    });
  if (row.attempts >= 3)
    throw new ApplicationError(429, "PG_OTP_LIMIT", "OTP attempt limit reached", {
      reason: "SIM_PG_IMPS_OTP_ATTEMPTS_EXHAUSTED",
    });
  return row;
}

export async function verifyPgImpsOtp(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"verifyPgImpsOtp">,
) {
  const result = await sql.begin(async (tx) => {
    const row = await openOtp(tx, agentId, input);
    if (input.otp !== (row.merchant ? "654321" : "123456")) {
      if (!row.verified_at)
        await tx`update pg_imps_otps set attempts=attempts+1 where id=${row.id}`;
      return null;
    }
    await tx`update pg_imps_otps set verified_at=now() where id=${row.id}`;
    if (row.purpose === "view")
      await tx`insert into pg_imps_access (agent_id,service,mobile) values
        (${agentId},${input.service},${input.mobile}) on conflict do nothing`;
    return { otpRef: input.otpRef, purpose: row.purpose };
  });
  if (!result)
    throw new ApplicationError(422, "OTP_INVALID", "Invalid OTP", {
      reason: "SIM_PG_IMPS_OTP_VALUE_MISMATCH",
    });
  return result;
}

function charges(fee: number, config: PgTransferConfig) {
  const gst = pgFee(fee, config.imps.gstBasisPoints);
  return { fee, gst, totalCharges: fee + gst };
}

function checkCharges(charges: number, expected: number) {
  if (charges !== expected)
    throw new ApplicationError(422, "QUOTE_INVALID", "Charges changed", {
      reason: "SIM_PG_IMPS_QUOTED_CHARGES_CHANGED",
    });
}

export async function quotePgImpsPennyDrop(
  sql: PgSql,
  agentId: string,
  input: Sender,
  config: PgTransferConfig,
) {
  await requireSender(sql, agentId, input);
  return charges(config.imps.pennyDropFee, config);
}

export function verifyPgImpsBeneficiary(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"verifyPgImpsBeneficiary">,
  config: PgTransferConfig,
) {
  return pgMoney(sql, agentId, "verifyPgImpsBeneficiary", input, async (tx, id) => {
    await pgLock(tx, senderKey(input));
    const quote = await quotePgImpsPennyDrop(tx, agentId, input, config);
    const [duplicate] = await tx`select 1 from pg_imps_beneficiaries where agent_id=${agentId}
      and service=${input.service} and mobile=${input.mobile} and active
      and details->>'accountNumber'=${input.accountNumber} and details->>'ifsc'=${input.ifsc}`;
    if (duplicate)
      throw new ApplicationError(409, "BENEFICIARY_EXISTS", "Beneficiary already active", {
        reason: "SIM_PG_IMPS_PENNY_DROP_BENEFICIARY_ALREADY_ACTIVE",
      });
    checkCharges(quote.totalCharges, input.expectedCharges);
    const { bankName } = lookupPgIfsc(input.ifsc);
    if (bankName !== input.bankName)
      throw new ApplicationError(422, "BANK_IFSC_MISMATCH", "Bank and IFSC do not match", {
        reason: "SIM_PG_IMPS_PENNY_DROP_BANK_IFSC_MISMATCH",
      });
    if (input.accountNumber.endsWith("00"))
      throw new ApplicationError(422, "PG_PENNY_DROP_FAILED", "Bank verification failed", {
        reason: "SIM_PG_IMPS_PENNY_DROP_ACCOUNT_UNVERIFIED",
      });
    const expires = new Date(Date.now() + 300_000);
    const { accountNumber, ifsc, nickname } = input;
    const names = ["ASHA FICTIONAL", "RAVI FICTIONAL", "MEERA FICTIONAL"];
    const holderName = names[parseInt(requestHash(accountNumber).slice(0, 2), 16) % names.length]!;
    const result = {
      ...quote,
      verificationId: id,
      accountNumber,
      ifsc,
      nickname,
      bankName,
      holderName,
      expiresAt: expires.toISOString(),
    };
    await pgDebit(tx, agentId, quote.totalCharges, "PG beneficiary verification");
    if (quote.totalCharges)
      await tx`insert into ledger_entries (account,direction,amount,narration)
        values ('revenue:pg','credit',${quote.totalCharges},'PG beneficiary verification')`;
    await tx`insert into pg_imps_verifications (id,agent_id,service,mobile,details,expires_at)
      values (${id},${agentId},${input.service},${input.mobile},${tx.json(result)},${expires})`;
    return result;
  });
}

export async function confirmPgImpsBeneficiary(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"confirmPgImpsBeneficiary">,
) {
  return sql.begin(async (tx) => {
    await pgLock(tx, senderKey(input));
    const [row] = await tx`select * from pg_imps_verifications where id=${input.verificationId}
      and agent_id=${agentId} and service=${input.service} and mobile=${input.mobile} for update`;
    if (!row)
      throw new ApplicationError(409, "PG_VERIFICATION_EXPIRED", "Verification unavailable", {
        reason: "SIM_PG_IMPS_BENEFICIARY_VERIFICATION_UNKNOWN",
      });
    if (row.beneficiary_id) {
      const [saved] =
        await tx`select details,active from pg_imps_beneficiaries where id=${row.beneficiary_id}`;
      return { ...saved!.details, status: saved!.active ? "active" : "inactive" };
    }
    if (row.expires_at <= new Date())
      throw new ApplicationError(409, "PG_VERIFICATION_EXPIRED", "Verification expired", {
        reason: "SIM_PG_IMPS_BENEFICIARY_VERIFICATION_TIMED_OUT",
      });
    const { accountNumber, ifsc, holderName, bankName, nickname } = row.details;
    const [duplicate] = await tx`select 1 from pg_imps_beneficiaries where agent_id=${agentId}
      and service=${input.service} and mobile=${input.mobile} and active
      and details->>'accountNumber'=${accountNumber} and details->>'ifsc'=${ifsc}`;
    if (duplicate)
      throw new ApplicationError(409, "BENEFICIARY_EXISTS", "Beneficiary already active", {
        reason: "SIM_PG_IMPS_SAVE_BENEFICIARY_ALREADY_ACTIVE",
      });
    const id = randomUUID();
    const result = { id, accountNumber, ifsc, holderName, bankName, nickname, status: "active" };
    await tx`insert into pg_imps_beneficiaries (id,agent_id,service,mobile,details)
      values (${id},${agentId},${input.service},${input.mobile},${tx.json(result)})`;
    await tx`update pg_imps_verifications set beneficiary_id=${id} where id=${row.id}`;
    return result;
  });
}

function beneficiaryMissing(reason: string): never {
  throw new ApplicationError(404, "BENEFICIARY_NOT_FOUND", "Beneficiary unavailable", { reason });
}

export async function deactivatePgImpsBeneficiary(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"deactivatePgImpsBeneficiary">,
) {
  const [row] =
    await sql`update pg_imps_beneficiaries set active=false where id=${input.beneficiaryId}
    and agent_id=${agentId} and service=${input.service} and mobile=${input.mobile} returning details`;
  if (!row) return beneficiaryMissing("SIM_PG_IMPS_DEACTIVATE_BENEFICIARY_NOT_FOUND");
  return { ...row.details, status: "inactive" };
}

async function activeBeneficiary(
  sql: PgSql,
  agentId: string,
  input: PgTransferBody<"quotePgImpsTransfer">,
  lock: boolean,
) {
  const [row] = await sql`select details from pg_imps_beneficiaries where id=${input.beneficiaryId}
    and agent_id=${agentId} and mobile=${input.mobile} and service=${input.service} and active
    ${lock ? sql`for update` : sql``}`;
  return row
    ? (row.details as Beneficiary)
    : beneficiaryMissing("SIM_PG_IMPS_TRANSFER_ACTIVE_BENEFICIARY_MISSING");
}

async function transferQuote(
  sql: PgSql,
  agentId: string,
  input: PgTransferBody<"quotePgImpsTransfer">,
  config: PgTransferConfig,
) {
  const remainingDailyLimit = await remaining(sql, input, config);
  const { amount } = input;
  checkPgAmount(amount, {
    ...config.imps,
    maxAmount: Math.min(config.imps.maxAmount, remainingDailyLimit),
  });
  const fees = charges(pgFee(amount, config.imps.feeBasisPoints), config);
  const debitAmount = amount + fees.totalCharges;
  if (debitAmount > (await getPgWallet(sql, agentId)).balance)
    throw new ApplicationError(422, "INSUFFICIENT_BALANCE", "Insufficient PG balance", {
      reason: "SIM_PG_IMPS_QUOTE_DEBIT_EXCEEDS_BALANCE",
    });
  return { ...fees, amount, debitAmount, remainingDailyLimit };
}

export async function quotePgImpsTransfer(
  sql: PgSql,
  agentId: string,
  input: PgTransferBody<"quotePgImpsTransfer">,
  config: PgTransferConfig,
) {
  await activeBeneficiary(sql, agentId, input, false);
  return transferQuote(sql, agentId, input, config);
}

export function createPgImpsTransfer(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"createPgImpsTransfer">,
  config: PgTransferConfig,
) {
  return pgMoney(sql, agentId, "createPgImpsTransfer", input, async (tx, id) => {
    await pgLock(tx, senderKey(input));
    const beneficiary = await activeBeneficiary(tx, agentId, input, true);
    const quote = await transferQuote(tx, agentId, input, config);
    checkCharges(quote.totalCharges, input.expectedCharges);
    const challenge = await openOtp(tx, agentId, input);
    if (
      !challenge.verified_at ||
      challenge.purpose !== "transfer" ||
      challenge.intent_hash !== intentHash(input)
    )
      throw new ApplicationError(
        422,
        "PG_OTP_REQUIRED",
        "Verify an OTP for these transfer details",
        { reason: "SIM_PG_IMPS_TRANSFER_OTP_INTENT_MISMATCH" },
      );
    await tx`update pg_imps_otps set closed_at=now() where id=${challenge.id}`;
    const failed = beneficiary.accountNumber.endsWith("01");
    if (!failed) {
      await pgDebit(tx, agentId, quote.debitAmount, "PG IMPS transfer");
      await tx`insert into ledger_entries (account,direction,amount,narration)
        values ('partner:pg-imps','credit',${quote.amount},'PG IMPS transfer')`;
      if (quote.totalCharges)
        await tx`insert into ledger_entries (account,direction,amount,narration)
        values ('revenue:pg','credit',${quote.totalCharges},'PG IMPS charges')`;
    }
    const { service, mobile, nickname } = input;
    return {
      ...quote,
      id,
      service,
      mobile,
      nickname,
      beneficiary,
      status: failed ? "failed" : "success",
      reason: failed ? "PARTNER_DECLINED" : null,
      createdAt: new Date().toISOString(),
    };
  });
}

export async function listPgImpsTransfers(sql: PgSql, agentId: string, service: Sender["service"]) {
  const rows = await sql`select receipt from pg_transfer_writes where agent_id=${agentId}
    and operation='createPgImpsTransfer' and receipt->>'service'=${service}
    and receipt->>'status'='success' order by created_at desc,id desc limit 5`;
  return { items: rows.map((row) => row.receipt) };
}

export async function getPgImpsTransfer(sql: PgSql, agentId: string, id: string) {
  const [row] = await sql`select receipt from pg_transfer_writes where agent_id=${agentId}
    and operation='createPgImpsTransfer' and id=${id}`;
  if (!row)
    throw new ApplicationError(404, "TRANSACTION_NOT_FOUND", "PG IMPS receipt unavailable", {
      reason: "SIM_PG_IMPS_RECEIPT_ID_UNKNOWN",
    });
  return row.receipt;
}
