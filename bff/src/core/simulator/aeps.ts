import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import { maskAadhaar } from "../contract/bc.js";
import type {
  AepsDetails,
  AepsResult,
  aepsAuthenticateSchema,
  aepsAuthenticationSchema,
  aepsBanksSchema,
  aepsIntentInputSchema,
  aepsProofInputSchema,
  CreateTransaction,
} from "../contract/schemas.js";
import type { AepsConfig } from "./config.js";
import { pidQualityAccepted } from "./helpers.js";

export const aepsBanks = {
  items: [
    { iin: "900001", name: "Acorn Bank" },
    { iin: "900002", name: "Bluebell Bank" },
    { iin: "900003", name: "Cedar Bank" },
    { iin: "900004", name: "Dawn Bank" },
    { iin: "900005", name: "Elm Bank" },
    { iin: "900006", name: "Fern Bank" },
    { iin: "900007", name: "Grove Bank" },
    { iin: "900008", name: "Horizon Bank" },
  ],
} satisfies z.infer<typeof aepsBanksSchema>;

const istOffsetMs = 330 * 60_000;
const dayMs = 86_400_000;

export async function getAepsAuthentication(
  sql: postgres.Sql | postgres.TransactionSql,
  agentId: string,
): Promise<z.infer<typeof aepsAuthenticationSchema>> {
  const [row] =
    await sql`select valid_until from aeps_agent_auth where agent_id=${agentId} and valid_until > clock_timestamp()`;
  return row
    ? { authenticated: true, validUntil: (row.valid_until as Date).toISOString() }
    : { authenticated: false, validUntil: null };
}

export async function authenticateAepsAgent(
  sql: postgres.Sql,
  agentId: string,
  body: z.infer<typeof aepsAuthenticateSchema>,
) {
  if (!pidQualityAccepted(body.pidData))
    throw new ApplicationError(422, "AGENT_AUTH_FAILED", "Agent biometric authentication failed", {
      reason: "SIM_AEPS_AUTH_PID_QUALITY_REJECTED",
    });
  const [row] = await sql`
    insert into aeps_agent_auth (agent_id, valid_until)
    values (${agentId}, (date_trunc('day', clock_timestamp() at time zone 'Asia/Kolkata') + interval '1 day')
      at time zone 'Asia/Kolkata')
    on conflict (agent_id) do update set valid_until=greatest(aeps_agent_auth.valid_until, excluded.valid_until)
    returning valid_until`;
  return { validUntil: (row!.valid_until as Date).toISOString() };
}

export const defaultAepsConfig: AepsConfig = {
  limits: { minAmount: 10_000, maxAmount: 1_000_000, step: 5_000, bankSteps: { "900002": 10_000 } },
  otpBanks: ["900002", "900004"],
  agentCaptureBanks: ["900003", "900004"],
  ekycBanks: ["900004"],
};

type Sql = postgres.Sql | postgres.TransactionSql;
type Intent = z.infer<typeof aepsIntentInputSchema>;
const fixtureOtp = "123456";
const intentValiditySeconds = 600;
const otpMaxAttempts = 5;

async function requirements(
  sql: Sql,
  agentId: string,
  kind: string,
  iin: string,
  config: AepsConfig,
) {
  const otpEligible = kind === "withdrawal" || kind === "aadhaar_pay";
  const ekycBank = config.ekycBanks.includes(iin);
  const [kyc] = ekycBank
    ? await sql`select verified_at from aeps_agent_ekyc where agent_id=${agentId}`
    : [];
  return {
    customerOtpRequired: otpEligible && config.otpBanks.includes(iin),
    perTxn2faRequired: config.agentCaptureBanks.includes(iin),
    ekycRequired: ekycBank && !kyc,
  };
}

function validateAmount(amount: number, iin: string, limits: AepsConfig["limits"]) {
  if (
    amount < limits.minAmount ||
    amount > limits.maxAmount ||
    amount % (limits.bankSteps[iin] ?? limits.step) !== 0
  )
    throw new ApplicationError(422, "AMOUNT_OUT_OF_RANGE", "Amount is outside AePS bank limits", {
      reason: "SIM_AEPS_AMOUNT_OUTSIDE_BANK_LIMITS",
    });
}

function bankFor(iin: string) {
  const bank = aepsBanks.items.find((item) => item.iin === iin);
  if (!bank)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Unknown AePS bank", {
      reason: "SIM_AEPS_BANK_IIN_UNKNOWN",
    });
  return bank;
}

export async function startAepsIntent(
  sql: postgres.Sql,
  agentId: string,
  input: Intent,
  config = defaultAepsConfig,
) {
  bankFor(input.iin);
  validateAmount(input.amount, input.iin, config.limits);
  const flags = await requirements(sql, agentId, input.kind, input.iin, config);
  const intentId = randomUUID();
  const expiresAt = new Date(Date.now() + intentValiditySeconds * 1000);
  await sql`insert into aeps_intents (id,agent_id,kind,iin,customer_mobile,amount,expires_at)
    values (${intentId},${agentId},${input.kind},${input.iin},${input.customerMobile},${input.amount},${expiresAt})`;
  return { intentId, ...flags, expiresAt: expiresAt.toISOString() };
}

async function findIntent(tx: postgres.TransactionSql, agentId: string, id: string) {
  const [row] = await tx`select * from aeps_intents
    where id=${id} and agent_id=${agentId} and expires_at > clock_timestamp() and used_by is null for update`;
  if (!row)
    throw new ApplicationError(422, "AEPS_INTENT_REQUIRED", "Start a new AePS intent", {
      reason: "SIM_AEPS_PROOF_INTENT_UNAVAILABLE",
    });
  return row;
}

export async function proveAepsIntent(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  input: z.infer<typeof aepsProofInputSchema>,
  config = defaultAepsConfig,
) {
  const accepted = await sql.begin(async (tx) => {
    const row = await findIntent(tx, agentId, id);
    const flags = await requirements(tx, agentId, row.kind, row.iin, config);
    if (input.action === "ekyc") {
      if (!config.ekycBanks.includes(row.iin))
        throw new ApplicationError(422, "VALIDATION_ERROR", "eKYC is unavailable for this intent", {
          reason: "SIM_AEPS_EKYC_BANK_UNSUPPORTED",
        });
      if (!pidQualityAccepted(input.pidData))
        throw new ApplicationError(422, "KYC_FAILED", "Agent eKYC failed", {
          reason: "SIM_AEPS_EKYC_PID_QUALITY_REJECTED",
        });
      await tx`insert into aeps_agent_ekyc (agent_id,verified_at)
        values (${agentId},clock_timestamp()) on conflict (agent_id) do nothing`;
      return true;
    }
    if (!flags.customerOtpRequired)
      throw new ApplicationError(422, "VALIDATION_ERROR", "OTP is not required for this intent", {
        reason: "SIM_AEPS_INTENT_OTP_NOT_NEEDED",
      });
    if (input.action === "send_otp") {
      // The timestamp represents SMS dispatch in the simulator. Repeated sends reuse the challenge.
      if (!row.otp_sent_at)
        await tx`update aeps_intents set otp_sent_at=clock_timestamp() where id=${id}`;
      return true;
    }
    if (!row.otp_sent_at || row.otp_attempts >= otpMaxAttempts) return false;
    if (input.otp !== fixtureOtp) {
      await tx`update aeps_intents set otp_attempts=otp_attempts+1 where id=${id}`;
      return false;
    }
    await tx`update aeps_intents set otp_verified_at=coalesce(otp_verified_at,clock_timestamp()) where id=${id}`;
    return true;
  });
  if (!accepted)
    throw new ApplicationError(422, "OTP_INVALID", "Customer OTP is invalid", {
      reason: "SIM_AEPS_CUSTOMER_OTP_NOT_ACCEPTED",
    });
  return { accepted: true as const };
}

export async function prepareAeps(
  tx: postgres.TransactionSql,
  input: Extract<CreateTransaction, { service: "aeps" }>,
  config = defaultAepsConfig,
) {
  const { agentId, details, amount, clientRef } = input;
  if (!(await getAepsAuthentication(tx, agentId)).authenticated)
    throw new ApplicationError(409, "AGENT_AUTH_REQUIRED", "Authenticate the agent for AePS", {
      reason: "SIM_AEPS_SUBMISSION_AGENT_UNAUTHENTICATED",
    });
  const bank = bankFor(details.iin);
  if (!amount) return bank.name;
  validateAmount(amount, details.iin, config.limits);
  const flags = await requirements(tx, agentId, details.kind, details.iin, config);
  const intentId = "intentId" in details ? details.intentId : undefined;
  const row = intentId ? await findIntent(tx, agentId, intentId) : undefined;
  if (
    row &&
    (row.kind !== details.kind ||
      row.iin !== details.iin ||
      row.customer_mobile !== details.customerMobile ||
      Number(row.amount) !== amount)
  )
    throw new ApplicationError(422, "AEPS_INTENT_REQUIRED", "Start a new AePS intent", {
      reason: "SIM_AEPS_SUBMISSION_INTENT_MISMATCH",
    });
  if (flags.ekycRequired)
    throw new ApplicationError(422, "AEPS_EKYC_REQUIRED", "Complete agent eKYC", {
      reason: "SIM_AEPS_SUBMISSION_AGENT_EKYC_INCOMPLETE",
    });
  if (flags.customerOtpRequired && !row?.otp_verified_at)
    throw new ApplicationError(422, "AEPS_OTP_REQUIRED", "Verify the customer's OTP", {
      reason: "SIM_AEPS_SUBMISSION_CUSTOMER_OTP_UNVERIFIED",
    });
  const capture = "agentCapture" in details ? details.agentCapture : undefined;
  if (flags.perTxn2faRequired && (!row || !capture || !pidQualityAccepted(capture.pidData)))
    throw new ApplicationError(
      422,
      "AEPS_AGENT_CAPTURE_REQUIRED",
      "Capture the agent's fingerprint",
      { reason: "SIM_AEPS_SUBMISSION_CAPTURE_UNACCEPTED" },
    );
  if (intentId) await tx`update aeps_intents set used_by=${clientRef} where id=${intentId}`;
  return bank.name;
}

export function simulateAepsResult(
  details: AepsDetails,
  bankName: string,
  amount: number,
  rrn: string,
  now: Date,
): AepsResult {
  const base = { rrn, bankName, aadhaarMasked: maskAadhaar(details.aadhaar) };
  const balance = 100_500_000;
  if (details.kind === "cash_deposit") return { ...base, balance: balance + amount };
  if (details.kind === "withdrawal" || details.kind === "balance")
    return { ...base, balance: balance - amount };
  if (details.kind === "mini_statement")
    return {
      ...base,
      miniStatement: [
        { narration: "ATM withdrawal", direction: "debit" as const, amount: 50_000 },
        { narration: "Bank deposit", direction: "credit" as const, amount: 180_000 },
      ].map((entry, index) => ({
        ...entry,
        date: new Date(now.getTime() + istOffsetMs - (index + 1) * dayMs)
          .toISOString()
          .slice(0, 10),
      })),
    };
  return base;
}
