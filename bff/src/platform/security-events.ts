import { Counter, type Registry } from "prom-client";

const outcomes = {
  auth_denied: "denied",
  lockout: "denied",
  otp_limit: "denied",
  step_up_failed: "denied",
  session_revoked_all: "success",
  credential_reset: "success",
  integrity_failure: "failure",
  temporary_expired: "denied",
  weak_password: "denied",
  audit_write_failed: "failure",
} as const;

type Category = keyof typeof outcomes;
type ClassifiedCategory = Exclude<Category, "audit_write_failed">;
type Meta = Record<string, unknown>;

export const securityActions = new Map<string, (meta: Meta) => ClassifiedCategory | undefined>([
  [
    "auth.login.denied",
    ({ reason, justLocked }) => {
      if (reason === "ACCOUNT_LOCKED" || justLocked === true) return "lockout";
      if (reason === "temporary_expired") return "temporary_expired";
      return "auth_denied";
    },
  ],
  [
    "auth.factor.denied",
    ({ reason }) => {
      if (reason === "PIN_LOCKED") return "lockout";
      if (reason === "OTP_LIMIT_REACHED") return "otp_limit";
      if (reason === "PIN_INVALID" || reason === "OTP_INVALID" || reason === "OTP_EXPIRED")
        return "auth_denied";
    },
  ],
  [
    "auth.request.denied",
    ({ code }) => {
      if (code === "WEAK_PASSWORD") return "weak_password";
      if (code === "ACCOUNT_LOCKED") return "lockout";
      if (code === "CAPTCHA_INVALID" || code === "INVALID_CREDENTIALS") return "auth_denied";
    },
  ],
  ["auth.otp.limit", () => "otp_limit"],
  [
    "transaction.tpin.rejected",
    ({ reason }) => (reason === "locked" ? "lockout" : "step_up_failed"),
  ],
  [
    "auth.sessions.revoke.denied",
    ({ reason }) => {
      if (reason === "TPIN_LOCKED") return "lockout";
      if (reason === "TPIN_INVALID") return "step_up_failed";
    },
  ],
  ["auth.sessions.revoked", ({ scope }) => (scope === "all" ? "session_revoked_all" : undefined)],
  ["auth.recovery.reset", () => "credential_reset"],
  ["data.unseal_failed", () => "integrity_failure"],
]);

export function classifySecurityEvent(action: string, meta: Meta = {}) {
  return securityActions.get(action)?.(meta);
}

export function createSecurityEventCounter(registry: Registry) {
  const counter = new Counter({
    name: "bff_security_events_total",
    help: "Security events and audit insert failures",
    labelNames: ["category", "outcome"] as const,
    registers: [registry],
  });
  const labels = (category: Category) => ({ category, outcome: outcomes[category] });
  for (const category of Object.keys(outcomes) as Category[]) counter.inc(labels(category), 0);
  return (category: Category) => counter.inc(labels(category));
}

export const securityWarnings = new Set<ClassifiedCategory>([
  "lockout",
  "integrity_failure",
  "credential_reset",
]);
