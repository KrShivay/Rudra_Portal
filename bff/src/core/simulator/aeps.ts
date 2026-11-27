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
} from "../contract/schemas.js";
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
    throw new ApplicationError(422, "AGENT_AUTH_FAILED", "Agent biometric authentication failed");
  const [row] = await sql`
    insert into aeps_agent_auth (agent_id, valid_until)
    values (${agentId}, (date_trunc('day', clock_timestamp() at time zone 'Asia/Kolkata') + interval '1 day')
      at time zone 'Asia/Kolkata')
    on conflict (agent_id) do update set valid_until=greatest(aeps_agent_auth.valid_until, excluded.valid_until)
    returning valid_until`;
  return { validUntil: (row!.valid_until as Date).toISOString() };
}

export async function prepareAeps(tx: postgres.TransactionSql, agentId: string, iin: string) {
  if (!(await getAepsAuthentication(tx, agentId)).authenticated)
    throw new ApplicationError(409, "AGENT_AUTH_REQUIRED", "Authenticate the agent for AePS");
  const bank = aepsBanks.items.find((item) => item.iin === iin);
  if (!bank) throw new ApplicationError(422, "VALIDATION_ERROR", "Unknown AePS bank");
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
