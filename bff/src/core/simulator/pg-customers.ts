import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";
import {
  pgCustomerSchema,
  type pgOtpSendSchema,
  type pgOtpVerifySchema,
  type pgPaymentIntentSchema,
} from "../contract/pg.js";

const otpTtlMs = 5 * 60_000;
const otpCooldownMs = 30_000;
const otpWindowMs = 10 * 60_000;
const kycTtlMs = 10 * 60_000;
type Query = postgres.Sql | postgres.TransactionSql;
type PaymentIntent = z.infer<typeof pgPaymentIntentSchema>;

function customerView(row: postgres.Row) {
  return pgCustomerSchema.parse({
    id: row.id,
    mobile: row.mobile,
    email: row.email,
    name: row.name,
    status: row.kyc_verified_at
      ? "verified"
      : row.mobile_verified_at
        ? "kyc_required"
        : "otp_required",
    digiLockerVerified: row.kyc_verified_at !== null,
  });
}

async function customer(sql: Query, agentId: string, id: string, lock = false) {
  const [row] = await sql`select * from pg_customers where id=${id} and agent_id=${agentId}
    ${lock ? sql`for update` : sql``}`;
  if (!row)
    throw new ApplicationError(404, "PG_CUSTOMER_NOT_FOUND", "Customer not found", {
      reason: "SIM_PG_CUSTOMER_ID_NOT_OWNED",
    });
  return row;
}

function invalidCustomerState(reason: string): never {
  throw new ApplicationError(409, "PG_CUSTOMER_STATE", "Complete the required customer step", {
    reason,
  });
}

export async function pgVerifiedCustomer(sql: Query, agentId: string, id: string, lock = false) {
  const row = await customer(sql, agentId, id, lock);
  if (!row.kyc_verified_at) invalidCustomerState("SIM_PG_CUSTOMER_KYC_NOT_VERIFIED");
  return row;
}

export async function lookupPgCustomer(sql: postgres.Sql, agentId: string, mobile: string) {
  const [row] = await sql`insert into pg_customers (id,agent_id,mobile)
    values (${randomUUID()},${agentId},${mobile})
    on conflict (agent_id,mobile) do update set mobile=excluded.mobile returning *`;
  return customerView(row!);
}

function intentHash({
  accountId,
  amount,
  category,
  bin,
  last4,
  expectedFee,
  billerId,
  fetchRef,
}: PaymentIntent) {
  return requestHash({
    accountId: accountId.toLowerCase(),
    amount,
    category,
    bin,
    last4,
    expectedFee,
    ...(billerId !== undefined && { billerId }),
    ...(fetchRef !== undefined && { fetchRef: fetchRef.toLowerCase() }),
  });
}

export async function sendPgCustomerOtp(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  body: z.infer<typeof pgOtpSendSchema>,
) {
  return sql.begin(async (tx) => {
    const row = await customer(tx, agentId, id, true);
    if (body.purpose === "onboarding" ? row.mobile_verified_at : !row.kyc_verified_at)
      invalidCustomerState("SIM_PG_CUSTOMER_OTP_PURPOSE_STATE_MISMATCH");
    if (body.purpose === "payment" && !row.email)
      throw new ApplicationError(409, "PG_EMAIL_REQUIRED", "Add the customer email first", {
        reason: "SIM_PG_CUSTOMER_PAYMENT_OTP_EMAIL_MISSING",
      });

    const now = new Date();
    const recent = await tx`select created_at from pg_customer_otps where customer_id=${id}
      and purpose=${body.purpose} and created_at > ${new Date(now.getTime() - otpWindowMs)}
      order by created_at desc limit 3`;
    if (recent.length >= 3)
      throw new ApplicationError(429, "PG_OTP_LIMIT", "OTP send limit reached", {
        reason: "SIM_PG_CUSTOMER_OTP_SEND_LIMIT_REACHED",
      });
    if (recent[0] && now.getTime() - recent[0].created_at.getTime() < otpCooldownMs)
      throw new ApplicationError(429, "PG_OTP_COOLDOWN", "Wait before requesting another OTP", {
        reason: "SIM_PG_CUSTOMER_OTP_RESEND_TOO_SOON",
      });

    const otpRef = randomUUID();
    const expiresAt = new Date(now.getTime() + otpTtlMs);
    await tx`update pg_customer_otps set closed_at=${now} where customer_id=${id}
      and purpose=${body.purpose} and closed_at is null`;
    await tx`insert into pg_customer_otps (id,customer_id,purpose,intent_hash,created_at,expires_at)
      values (${otpRef},${id},${body.purpose},${body.purpose === "payment" ? intentHash(body.intent) : null},
      ${now},${expiresAt})`;
    return {
      otpRef,
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: new Date(now.getTime() + otpCooldownMs).toISOString(),
    };
  });
}

export async function verifyPgCustomerOtp(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  { otp, otpRef }: z.infer<typeof pgOtpVerifySchema>,
) {
  const result = await sql.begin(async (tx) => {
    const row = await customer(tx, agentId, id, true);
    const [challenge] =
      await tx`select * from pg_customer_otps where id=${otpRef} and customer_id=${id}`;
    const now = new Date();
    if (!challenge || challenge.closed_at || challenge.expires_at <= now)
      throw new ApplicationError(409, "PG_OTP_EXPIRED", "Request a new OTP", {
        reason: "SIM_PG_CUSTOMER_OTP_CHALLENGE_UNUSABLE",
      });
    if (challenge.attempts >= 3)
      throw new ApplicationError(429, "PG_OTP_LIMIT", "OTP attempt limit reached", {
        reason: "SIM_PG_CUSTOMER_OTP_ATTEMPTS_EXHAUSTED",
      });
    if (otp !== "123456") {
      if (!challenge.verified_at)
        await tx`update pg_customer_otps set attempts=attempts+1 where id=${otpRef}`;
      return null;
    }
    if (!challenge.verified_at) {
      await tx`update pg_customer_otps set verified_at=${now} where id=${otpRef}`;
      if (challenge.purpose === "onboarding") {
        await tx`update pg_customers set mobile_verified_at=${now} where id=${id}`;
        row.mobile_verified_at = now;
      }
    }
    return { customer: customerView(row), otpRef };
  });
  if (!result)
    throw new ApplicationError(422, "OTP_INVALID", "Incorrect customer OTP", {
      reason: "SIM_PG_CUSTOMER_OTP_VALUE_MISMATCH",
    });
  return result;
}

// The caller holds the customer lock, and consumption commits with session creation.
export async function consumePgPaymentOtp(
  tx: postgres.TransactionSql,
  customerId: string,
  otpRef: string,
  intent: PaymentIntent,
  now: Date,
) {
  const [used] = await tx`update pg_customer_otps set closed_at=${now}
    where id=${otpRef} and customer_id=${customerId} and purpose='payment'
    and closed_at is null and verified_at is not null and expires_at > ${now}
    and intent_hash=${intentHash(intent)} returning id`;
  if (!used)
    throw new ApplicationError(409, "PG_OTP_REQUIRED", "Verify an OTP for this payment", {
      reason: "SIM_PG_CUSTOMER_PAYMENT_INTENT_NOT_VERIFIED",
    });
}

export async function getPgCustomerKyc(sql: postgres.Sql, agentId: string, id: string) {
  return customerView(await customer(sql, agentId, id));
}

export async function startPgCustomerKyc(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  returnUrl: string,
  hostedOrigin: string,
) {
  return sql.begin(async (tx) => {
    const row = await customer(tx, agentId, id, true);
    if (!row.mobile_verified_at || row.kyc_verified_at)
      invalidCustomerState("SIM_PG_CUSTOMER_DIGILOCKER_STATE_INVALID");
    const now = new Date();
    const [open] = await tx`select * from pg_kyc_sessions where customer_id=${id}
      and completed_at is null and expires_at > ${now} limit 1`;
    const sessionId = open?.id ?? randomUUID();
    const expiresAt = open?.expires_at ?? new Date(now.getTime() + kycTtlMs);
    if (!open)
      await tx`insert into pg_kyc_sessions (id,customer_id,return_url,expires_at)
        values (${sessionId},${id},${returnUrl},${expiresAt})`;
    return {
      redirectUrl: new URL(`/_sim/pg/digilocker/${sessionId}`, hostedOrigin).href,
      expiresAt: expiresAt.toISOString(),
    };
  });
}

export async function hostedPgKyc(sql: postgres.Sql, id: string, confirm: boolean) {
  return sql.begin(async (tx) => {
    const [row] = await tx`select s.*,c.kyc_verified_at from pg_kyc_sessions s
      join pg_customers c on c.id=s.customer_id where s.id=${id} for update of c`;
    if (!row)
      throw new ApplicationError(404, "PG_CUSTOMER_NOT_FOUND", "KYC session not found", {
        reason: "SIM_PG_CUSTOMER_KYC_SESSION_UNKNOWN",
      });
    const now = new Date();
    if (confirm && !row.kyc_verified_at && row.expires_at > now) {
      await tx`update pg_customers set kyc_verified_at=${now},name='Ravi Fictional'
        where id=${row.customer_id}`;
      await tx`update pg_kyc_sessions set completed_at=${now} where id=${id}`;
    }
    const url = new URL(row.return_url);
    url.searchParams.set("customerId", row.customer_id);
    return url.href;
  });
}

export async function updatePgCustomerProfile(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  email: string,
) {
  return sql.begin(async (tx) => {
    await pgVerifiedCustomer(tx, agentId, id, true);
    const [row] = await tx`update pg_customers set email=${email} where id=${id} returning *`;
    return customerView(row!);
  });
}
