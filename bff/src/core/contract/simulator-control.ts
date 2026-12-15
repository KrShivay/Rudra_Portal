// Simulator-only control API (not part of the Core contract; Java never implements it).
// Served by the simulator under /_sim on loopback, refused when DEPLOY_ENV=production.
import { z } from "zod";
import { serviceCodeSchema } from "./schemas.js";

const scenarios = [
  "success", // immediate success
  "pending_success", // pending, then success after pendingMs
  "pending_failure", // pending, then failed (PARTNER_DECLINED) after pendingMs
  "failure", // immediate failed (PARTNER_DECLINED)
  "reversal", // success, then reversed (PARTNER_REVERSED) after pendingMs
  "slow", // success after latencyMs response delay
  "timeout", // transaction is created, but the HTTP response is delayed past latencyMs
  "unavailable", // 503 SERVICE_UNAVAILABLE with Retry-After, nothing created
] as const;
const scenarioSchema = z.enum(scenarios);
export type Scenario = z.infer<typeof scenarioSchema>;

// Rules match createTransaction calls; the newest matching rule wins, then amount triggers,
// then "success". A rule with `remaining` is consumed per match and deleted at zero.
export const scenarioRuleSchema = z.object({
  agentId: z.uuid().optional(),
  service: serviceCodeSchema.optional(),
  scenario: scenarioSchema,
  remaining: z.number().int().positive().max(1000).optional(),
  pendingMs: z.number().int().min(0).max(600_000).default(3000),
  latencyMs: z.number().int().min(0).max(120_000).default(0),
});
export type ScenarioRule = z.infer<typeof scenarioRuleSchema>;

// Manual-testing triggers by the paise part of the amount (amount % 100), used when no rule
// matches. Example: Rs 100.11 = 10011 paise -> pending_success.
export const amountTriggers: Record<number, Scenario> = {
  11: "pending_success",
  12: "pending_failure",
  13: "failure",
  14: "reversal",
  15: "slow",
  16: "timeout",
  17: "unavailable",
};

export const walletSeedSchema = z.object({
  agentId: z.uuid(),
  // Sets the balance by posting a credit or debit adjustment ledger entry.
  balance: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});

export const aepsAgentAuthResetSchema = z.object({
  agentIds: z.array(z.uuid()).min(1),
});
export const dmtVerificationResetSchema = aepsAgentAuthResetSchema;
export const settlementAccountControlSchema = aepsAgentAuthResetSchema;

// Control routes (all JSON):
//   POST   /_sim/scenarios      body scenarioRuleSchema -> 201 { id }
//   DELETE /_sim/scenarios      -> 204 (clears all rules)
//   POST   /_sim/wallets        body walletSeedSchema -> 200 Wallet
//   POST   /_sim/aeps/agent-auth/reset  body aepsAgentAuthResetSchema -> 204 (clears auth for the given agents)
//   POST   /_sim/dmt/verifications/reset  body dmtVerificationResetSchema -> 204 (invalidates refs for fixture senders)
//   POST   /_sim/settlement/accounts/backdate  body settlementAccountControlSchema -> 204
//   POST   /_sim/settlement/accounts/reset     body settlementAccountControlSchema -> 204
//   POST   /_sim/kyc/state     body { agentIds, state: reset|verified|rekyc_due|rejected|expire_otp } -> 204
//   POST   /_sim/kyc/reviews/seed body { agents: [{ agentId, mobile }] } -> 204 (seeds fictional reviews)
//   POST   /_sim/kyc/partners   body { agentId } -> 204 (seeds four managed-partner KYC items)
//   POST   /_sim/subagents/seed body { agentId, limit?, services? } -> 204 (makes the agent a manager with four sub-agents)
//   POST   /_sim/upi/scenario  body upiScenarioControlSchema -> 204 (sets the outcome of the agent's next UPI QR collections; scenario "default" clears it)
//   POST   /_sim/upi/pay       body { agentId, id } -> 204 (the customer pays the pending QR now)
//   POST   /_sim/dashboard/seed body { agentId } -> 204 (seeds agent refund and commission activity)
//   POST   /_sim/fixtures/reset body fixturesResetSchema -> 204 (clears service and KYC review simulator rows of the given agents; local/test only)
//   POST   /_sim/reset          -> 204 (truncates simulator data; DEPLOY_ENV local/test only)
//   GET    /healthz, /readyz    -> { status: "ok" }
export const simulatorControlPaths = {
  scenarios: "/_sim/scenarios",
  wallets: "/_sim/wallets",
  deviceDispatch: "/_sim/devices/dispatch",
  aepsAgentAuthReset: "/_sim/aeps/agent-auth/reset",
  dmtVerificationReset: "/_sim/dmt/verifications/reset",
  settlementAccountsBackdate: "/_sim/settlement/accounts/backdate",
  settlementAccountDecision: "/_sim/settlement/accounts/:id/decision",
  settlementAccountsReset: "/_sim/settlement/accounts/reset",
  kycState: "/_sim/kyc/state",
  kycReviewSeed: "/_sim/kyc/reviews/seed",
  kycPartners: "/_sim/kyc/partners",
  subAgentsSeed: "/_sim/subagents/seed",
  upiScenario: "/_sim/upi/scenario",
  upiPay: "/_sim/upi/pay",
  agentReportsSeed: "/_sim/dashboard/seed",
  onboardingHostedMode: "/_sim/onboarding/hosted-mode",
  fixturesReset: "/_sim/fixtures/reset",
  reset: "/_sim/reset",
} as const;
export const onboardingHostedControlSchema = z.object({
  kind: z.enum(["wallet", "esign"]).optional(),
  openInBrowser: z.boolean(),
  remaining: z.number().int().positive().max(100).optional(),
});
export const fixturesResetSchema = z.object({ agentIds: z.array(z.uuid()).min(1).max(20) });

// UPI QR collections: the outcome of the agent's next collections. Without a rule the
// customer's mobile decides: ending 00 expires, 01 fails, 02 pays late, otherwise success.
export const upiScenarios = [
  "default",
  "success",
  "expire",
  "fail",
  "late_payment",
  "late_credit",
  "disabled",
] as const;
export const upiScenarioControlSchema = z.object({
  agentId: z.uuid(),
  scenario: z.enum(upiScenarios),
  // Seconds until the customer pays (success, fail and late payment follow it).
  paySeconds: z.number().int().min(0).max(3600).default(8),
  // Qr validity override in seconds, for fast expiry checks.
  validitySeconds: z.number().int().min(1).max(3600).optional(),
});
export const upiPayControlSchema = z.object({ agentId: z.uuid(), id: z.uuid() });
