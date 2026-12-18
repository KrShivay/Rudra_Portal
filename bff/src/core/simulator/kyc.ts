import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import { maskAadhaar } from "../contract/bc.js";
import {
  agentKycSchema,
  kycSessionSchema,
  partnerKycPageSchema,
  type AgentKyc,
  type KycBiometric,
  type KycSession,
  type PartnerKycPage,
  type PartnerKycQuery,
} from "../contract/kyc.js";
import { encodeCursor, pidQualityAccepted } from "./helpers.js";

type Sql = postgres.Sql;
type Row = postgres.Row;

// Deterministic fictional behaviour (see docs/CORE_CONTRACT.md, "Agent KYC").
const validOtp = "123456";
const otpTtlMs = 10 * 60_000;
const cooldownMs = 30_000;
const maxSends = 3;
const maxAttempts = 3;
const rekycYears = 1;
const partner = { code: "fictional-bank", name: "Fictional Bank" } as const;

// Test Aadhaar numbers (all pass the Verhoeff check) pick the outcome. Any other number succeeds.
export const kycTestAadhaar = {
  notFound: "234567890009",
  bankDownOtp: "234567890013",
  mismatch: "234567890021",
  rejected: "234567890032",
  unregistered: "234567890045",
  bankDownBiometric: "234567890050",
} as const;
const outcomes = new Map<string, string>([
  [kycTestAadhaar.mismatch, "mismatch"],
  [kycTestAadhaar.rejected, "rejected"],
  [kycTestAadhaar.unregistered, "unregistered"],
  [kycTestAadhaar.bankDownBiometric, "bank_down_biometric"],
]);

export class KycRetryError extends ApplicationError {
  constructor(
    status: number,
    code: string,
    message: string,
    public readonly retryAfter: number,
    reason: string,
  ) {
    super(status, code, message, { reason });
  }
}
const fail = (reason: string, status: number, code: string, message: string): never => {
  throw new ApplicationError(status, code, message, { reason });
};
const iso = (value: unknown) => (value as Date).toISOString();

function sessionView(row: Row, now: Date): KycSession {
  const sends = Number(row.sends);
  const resendAt = new Date((row.sent_at as Date).getTime() + cooldownMs);
  return kycSessionSchema.parse({
    sessionRef: row.ref,
    step: row.step,
    mode: row.mode,
    aadhaarMasked: row.aadhaar_masked,
    expiresAt: iso(row.expires_at),
    resendAvailableAt: row.step === "otp" && resendAt > now ? resendAt.toISOString() : null,
    sendsLeft: Math.max(0, maxSends - sends),
  });
}

export async function getAgentKyc(sql: Sql, agentId: string): Promise<AgentKyc> {
  const now = new Date();
  const [pendingCorrection] = await sql`select 1 from kyc_reviews
    where agent_id=${agentId} and status='pending' and correction is not null`;
  if (pendingCorrection)
    return {
      status: "in_progress",
      verifiedAt: null,
      rekycDueAt: null,
      reason: null,
      partners: [],
      session: null,
    };
  const [row] = await sql`select * from agent_kyc where agent_id=${agentId}`;
  // Sessions stay readable for 30 minutes after the OTP expires so the agent sees the expiry.
  const [open] = await sql`select * from agent_kyc_sessions where agent_id=${agentId}
    and expires_at > ${new Date(now.getTime() - 30 * 60_000)} order by created_at desc limit 1`;
  const verified = row?.status === "verified";
  const due = verified && row?.rekyc_due_at && (row.rekyc_due_at as Date) <= now;
  let status: AgentKyc["status"] = !row ? "not_started" : (row.status as AgentKyc["status"]);
  if (due) status = "rekyc_due";
  else if (open && !verified) status = "in_progress";
  const reason = row?.reason_code
    ? { code: row.reason_code as string, message: row.reason_message as string }
    : null;
  return agentKycSchema.parse({
    status,
    verifiedAt: row?.verified_at ? iso(row.verified_at) : null,
    rekycDueAt: row?.rekyc_due_at ? iso(row.rekyc_due_at) : null,
    reason: status === "rejected" ? reason : null,
    partners:
      status === "not_started" || status === "in_progress"
        ? []
        : [
            {
              ...partner,
              status,
              rekycDueAt: row?.rekyc_due_at ? iso(row.rekyc_due_at) : null,
              reason: status === "rejected" ? reason : null,
            },
          ],
    session: open ? sessionView(open, now) : null,
  });
}

async function findSession(sql: Sql, agentId: string, ref: string) {
  const [row] =
    await sql`select * from agent_kyc_sessions where ref=${ref} and agent_id=${agentId}`;
  return (
    row ??
    fail("SIM_KYC_SESSION_REF_NOT_OWNED", 404, "KYC_SESSION_NOT_FOUND", "eKYC session not found")
  );
}

export async function startAgentKyc(sql: Sql, agentId: string, body: { aadhaar: string }) {
  const current = await getAgentKyc(sql, agentId);
  if (current.status === "verified")
    return fail(
      "SIM_KYC_AADHAAR_ALREADY_ENROLLED",
      409,
      "KYC_ALREADY_VERIFIED",
      "KYC is already verified",
    );
  if (body.aadhaar === kycTestAadhaar.notFound)
    return fail(
      "SIM_KYC_AADHAAR_LOOKUP_EMPTY",
      422,
      "KYC_AADHAAR_INVALID",
      "Aadhaar number not found",
    );
  if (body.aadhaar === kycTestAadhaar.bankDownOtp)
    return fail(
      "SIM_KYC_AADHAAR_PROVIDER_UNAVAILABLE",
      503,
      "SERVICE_UNAVAILABLE",
      "Service unavailable",
    );
  const now = new Date();
  const ref = randomUUID();
  await sql.begin(async (tx) => {
    // One open session per agent: a new start replaces the old one.
    await tx`delete from agent_kyc_sessions where agent_id=${agentId}`;
    await tx`insert into agent_kyc_sessions (ref,agent_id,mode,aadhaar_masked,outcome,step,sent_at,expires_at)
      values (${ref},${agentId},${current.status === "rekyc_due" ? "rekyc" : "initial"},
      ${maskAadhaar(body.aadhaar)},${outcomes.get(body.aadhaar) ?? "success"},'otp',${now},
      ${new Date(now.getTime() + otpTtlMs)})`;
  });
  return sessionView(await findSession(sql, agentId, ref), now);
}

export async function resendAgentKyc(sql: Sql, agentId: string, body: { sessionRef: string }) {
  const row = await findSession(sql, agentId, body.sessionRef);
  if (row.step !== "otp")
    return fail(
      "SIM_KYC_OTP_RESEND_AFTER_VERIFICATION",
      409,
      "KYC_SESSION_STATE",
      "The OTP is already verified",
    );
  const now = new Date();
  const wait = (row.sent_at as Date).getTime() + cooldownMs - now.getTime();
  if (wait > 0)
    throw new KycRetryError(
      429,
      "KYC_OTP_COOLDOWN",
      "Wait before requesting another OTP",
      Math.ceil(wait / 1000),
      "SIM_KYC_OTP_RESEND_TOO_SOON",
    );
  if (Number(row.sends) >= maxSends)
    return fail(
      "SIM_KYC_OTP_RESEND_LIMIT_REACHED",
      429,
      "KYC_OTP_LIMIT",
      "OTP limit reached. Start again later",
    );
  await sql`update agent_kyc_sessions set sends=sends+1, attempts=0, sent_at=${now},
    expires_at=${new Date(now.getTime() + otpTtlMs)} where ref=${row.ref}`;
  return sessionView(await findSession(sql, agentId, body.sessionRef), now);
}

export async function verifyAgentKyc(
  sql: Sql,
  agentId: string,
  body: { sessionRef: string; otp: string },
) {
  const row = await findSession(sql, agentId, body.sessionRef);
  if (row.step !== "otp")
    return fail(
      "SIM_KYC_OTP_VERIFY_STEP_ALREADY_COMPLETE",
      409,
      "KYC_SESSION_STATE",
      "The OTP is already verified",
    );
  const now = new Date();
  if ((row.expires_at as Date) <= now)
    return fail(
      "SIM_KYC_OTP_CHALLENGE_TIMED_OUT",
      422,
      "KYC_OTP_EXPIRED",
      "The OTP has expired. Request a new one",
    );
  if (Number(row.attempts) >= maxAttempts)
    return fail(
      "SIM_KYC_OTP_ATTEMPTS_EXHAUSTED",
      429,
      "KYC_OTP_LIMIT",
      "Too many wrong OTPs. Request a new one",
    );
  if (body.otp !== validOtp) {
    await sql`update agent_kyc_sessions set attempts=attempts+1 where ref=${row.ref}`;
    return fail("SIM_KYC_OTP_VALUE_MISMATCH", 422, "KYC_OTP_INVALID", "Invalid OTP");
  }
  await sql`update agent_kyc_sessions set step='biometric', attempts=0 where ref=${row.ref}`;
  return sessionView(await findSession(sql, agentId, body.sessionRef), now);
}

// The PID block is read only for its quality score and is never stored or logged.
export async function submitAgentKyc(sql: Sql, agentId: string, body: KycBiometric) {
  const row = await findSession(sql, agentId, body.sessionRef);
  if (row.step !== "biometric")
    return fail(
      "SIM_KYC_BIOMETRIC_OTP_STEP_INCOMPLETE",
      409,
      "KYC_SESSION_STATE",
      "Verify the Aadhaar OTP first",
    );
  if (body.deviceInfo.dc.startsWith("UNREG") || row.outcome === "unregistered")
    return fail(
      "SIM_KYC_BIOMETRIC_DEVICE_UNKNOWN",
      422,
      "KYC_DEVICE_NOT_REGISTERED",
      "The biometric device is not registered",
    );
  if (row.outcome === "bank_down_biometric")
    return fail(
      "SIM_KYC_BIOMETRIC_PROVIDER_UNAVAILABLE",
      503,
      "SERVICE_UNAVAILABLE",
      "Service unavailable",
    );
  if (row.outcome === "mismatch" || !pidQualityAccepted(body.pidData))
    return fail(
      "SIM_KYC_BIOMETRIC_SAMPLE_REJECTED",
      422,
      "KYC_BIOMETRIC_MISMATCH",
      "The fingerprint did not match",
    );
  const now = new Date();
  const rejected = row.outcome === "rejected";
  const due = new Date(now);
  due.setUTCFullYear(due.getUTCFullYear() + rekycYears);
  await sql.begin(async (tx) => {
    await tx`delete from agent_kyc_sessions where agent_id=${agentId}`;
    await tx`insert into agent_kyc (agent_id,status,verified_at,rekyc_due_at,reason_code,reason_message,updated_at)
      values (${agentId},${rejected ? "rejected" : "verified"},${rejected ? null : now},${rejected ? null : due},
      ${rejected ? "KYC_DOCUMENT_MISMATCH" : null},${rejected ? "The name on the Aadhaar does not match the agent record" : null},${now})
      on conflict (agent_id) do update set status=excluded.status, verified_at=excluded.verified_at,
      rekyc_due_at=excluded.rekyc_due_at, reason_code=excluded.reason_code,
      reason_message=excluded.reason_message, updated_at=excluded.updated_at`;
  });
  return getAgentKyc(sql, agentId);
}

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
const pending = "('not_started','in_progress','rejected')";
export async function listPartnerKyc(
  sql: Sql,
  agentId: string,
  query: PartnerKycQuery,
): Promise<PartnerKycPage> {
  const [any] = await sql`select 1 from partner_kyc_items where agent_id=${agentId} limit 1`;
  if (!any)
    return fail(
      "SIM_KYC_PARTNER_MANAGER_RECORD_MISSING",
      403,
      "KYC_PARTNER_NOT_ALLOWED",
      "This agent does not manage partner KYC",
    );
  let after: z.infer<typeof cursorSchema> | undefined;
  if (query.cursor) {
    try {
      after = cursorSchema.parse(
        JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8")),
      );
    } catch {
      return fail(
        "SIM_KYC_PARTNER_CURSOR_DECODE_FAILED",
        422,
        "VALIDATION_ERROR",
        "Invalid partner cursor",
      );
    }
  }
  const rows = await sql`select * from partner_kyc_items where agent_id=${agentId}
    and status in ${sql.unsafe(pending)}
    ${after ? sql`and (updated_at,id) < (${after[0]}::timestamptz,${after[1]})` : sql``}
    order by updated_at desc,id desc limit ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return partnerKycPageSchema.parse({
    items: page.map((item) => ({
      id: item.id,
      name: item.name,
      mobileMasked: item.mobile_masked,
      status: item.status,
      reason: item.reason_code ? { code: item.reason_code, message: item.reason_message } : null,
      updatedAt: iso(item.updated_at),
    })),
    nextCursor:
      last && rows.length > query.limit ? encodeCursor(iso(last.updated_at), last.id) : null,
  });
}

export const kycControlSchema = z.object({
  agentIds: z.array(z.uuid()).min(1),
  state: z.enum(["reset", "verified", "rekyc_due", "rejected", "expire_otp"]),
});

// Test control: put agents in a KYC state without running the flow.
export async function setKycState(sql: Sql, { agentIds, state }: z.infer<typeof kycControlSchema>) {
  const ids = sql.array(agentIds);
  if (state === "reset") {
    await sql`delete from agent_kyc_sessions where agent_id = any(${ids}::uuid[])`;
    await sql`delete from agent_kyc where agent_id = any(${ids}::uuid[])`;
    return;
  }
  if (state === "expire_otp") {
    await sql`update agent_kyc_sessions set expires_at=now() - interval '1 minute',
      sent_at=now() - interval '1 hour' where agent_id = any(${ids}::uuid[])`;
    return;
  }
  const now = new Date();
  for (const agentId of agentIds) {
    const rejected = state === "rejected";
    const verifiedAt = rejected
      ? null
      : new Date(now.getTime() - (state === "rekyc_due" ? 366 * 86_400_000 : 0));
    const due = rejected
      ? null
      : state === "rekyc_due"
        ? new Date(now.getTime() - 86_400_000)
        : new Date(now.getTime() + 365 * 86_400_000);
    await sql`insert into agent_kyc (agent_id,status,verified_at,rekyc_due_at,reason_code,reason_message,updated_at)
      values (${agentId},${rejected ? "rejected" : "verified"},${verifiedAt},${due},
      ${rejected ? "KYC_DOCUMENT_MISMATCH" : null},${rejected ? "The name on the Aadhaar does not match the agent record" : null},${now})
      on conflict (agent_id) do update set status=excluded.status, verified_at=excluded.verified_at,
      rekyc_due_at=excluded.rekyc_due_at, reason_code=excluded.reason_code,
      reason_message=excluded.reason_message, updated_at=excluded.updated_at`;
    await sql`delete from agent_kyc_sessions where agent_id=${agentId}`;
  }
}

export const partnerKycSeedSchema = z.object({ agentId: z.uuid() });
const seedItems = [
  ["Asha Fictional", "XXXXXX1001", "not_started", null],
  ["Bharat Sample", "XXXXXX1002", "in_progress", null],
  ["Chitra Demo", "XXXXXX1003", "rejected", "The Aadhaar photo is unclear"],
  ["Dev Verified", "XXXXXX1004", "verified", null],
] as const;
export async function seedPartnerKyc(sql: Sql, agentId: string) {
  const now = Date.now();
  await sql.begin(async (tx) => {
    await tx`delete from partner_kyc_items where agent_id=${agentId}`;
    for (const [index, [name, mobile, status, reason]] of seedItems.entries())
      await tx`insert into partner_kyc_items (id,agent_id,name,mobile_masked,status,reason_code,reason_message,updated_at)
        values (${randomUUID()},${agentId},${name},${mobile},${status},${reason ? "KYC_REJECTED" : null},${reason},
        ${new Date(now - index * 60_000)})`;
  });
}
