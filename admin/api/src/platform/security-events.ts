const outcomes = {
  auth_denied: "denied",
  lockout: "denied",
  credential_reset: "success",
  privileged_change: "success",
  integrity_failure: "failure",
  temporary_expired: "denied",
  weak_password: "denied",
  audit_write_failed: "failure",
} as const;

type Category = keyof typeof outcomes;
type ClassifiedCategory = Exclude<Category, "audit_write_failed">;

function classifyCredentialDenial(reason?: string): ClassifiedCategory | undefined {
  if (reason === "INVALID_CREDENTIALS") return "auth_denied";
  if (reason === "ACCOUNT_LOCKED") return "lockout";
}

// Keys use the action before appendAudit adds the admin namespace.
export const securityActions = new Map<string, (reason?: string) => ClassifiedCategory | undefined>(
  [
    [
      "auth.login",
      (reason) =>
        reason === "temporary_expired" ? "temporary_expired" : classifyCredentialDenial(reason),
    ],
    [
      "auth.password_change",
      (reason) => (reason === "WEAK_PASSWORD" ? "weak_password" : classifyCredentialDenial(reason)),
    ],
    ["agent.password_reset", () => "credential_reset"],
    ["agent.pin_reset", () => "credential_reset"],
    ["agent.tpin_reset", () => "credential_reset"],
    ["agent.create", () => "privileged_change"],
    ["agent.activate", () => "privileged_change"],
    ["agent.suspend", () => "privileged_change"],
    ["agent.restore", () => "privileged_change"],
    ["agent.entitlements_replace", () => "privileged_change"],
    ["service.agent_switch", () => "privileged_change"],
    ["agent.proofs_write", () => "privileged_change"],
    ["agent.money_cooldown_clear", () => "privileged_change"],
    ["agent.integrity_exemption_grant", () => "privileged_change"],
    ["agent.integrity_exemption_revoke", () => "privileged_change"],
    ["security_settings.update", () => "privileged_change"],
    ["default_services.update", () => "privileged_change"],
    ["service.catalogue_update", () => "privileged_change"],
    ["kyc.reason.create", () => "privileged_change"],
    ["kyc.reason.update", () => "privileged_change"],
    ["kyc.reason.retire", () => "privileged_change"],
    ["kyc.reason.restore", () => "privileged_change"],
    ["bootstrap.created", () => "privileged_change"],
    ["employee.create", () => "privileged_change"],
    ["employee.import", () => "privileged_change"],
    ["employee.update", () => "privileged_change"],
    ["employee.move", () => "privileged_change"],
    ["employee.deactivate", () => "privileged_change"],
    ["employee.reactivate", () => "privileged_change"],
    ["hierarchy.level.create", () => "privileged_change"],
    ["hierarchy.level.update", () => "privileged_change"],
    ["hierarchy.level.reorder", () => "privileged_change"],
    ["hierarchy.level.retire", () => "privileged_change"],
    ["hierarchy.tail_mapping.add", () => "privileged_change"],
    ["hierarchy.tail_mapping.remove", () => "privileged_change"],
    ["user.create", () => "privileged_change"],
    [
      "user.update",
      (reason) => (reason === "privileges_changed" ? "privileged_change" : undefined),
    ],
    ["credit.slip_view_failed", () => "integrity_failure"],
    ["data.unseal_failed", () => "integrity_failure"],
  ],
);

export function classifySecurityEvent(action: string, reason?: string) {
  return securityActions.get(action)?.(reason);
}

const counts = new Map((Object.keys(outcomes) as Category[]).map((category) => [category, 0]));

export function countSecurityEvent(category: Category) {
  counts.set(category, counts.get(category)! + 1);
}

// Reuse the admin API's dependency-free Prometheus exporter.
export function securityEventSamples() {
  return [
    "# HELP admin_security_events_total Security events and audit insert failures",
    "# TYPE admin_security_events_total counter",
    ...Array.from(
      counts,
      ([category, count]) =>
        `admin_security_events_total{category="${category}",outcome="${outcomes[category]}"} ${count}`,
    ),
  ];
}

export const securityWarnings = new Set<ClassifiedCategory>([
  "lockout",
  "integrity_failure",
  "privileged_change",
  "credential_reset",
]);
