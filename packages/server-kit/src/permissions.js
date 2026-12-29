import { z } from "zod";

export const PORTALS = ["admin", "kyc", "support", "sales"];
export const portalSchema = z.enum(PORTALS);

export const PERMISSION_CATALOGUE = [
  {
    code: "admin.auth-settings.read",
    portal: "admin",
    labelKey: "perm.admin.auth-settings.read",
    label: "View auth settings",
    description: "View password reset cooling-off period settings.",
    scopeType: null,
  },
  {
    code: "admin.auth-settings.edit",
    portal: "admin",
    labelKey: "perm.admin.auth-settings.edit",
    label: "Edit auth settings",
    description: "Update password reset cooling-off period settings.",
    scopeType: null,
  },
  {
    code: "admin.security-settings.read",
    portal: "admin",
    labelKey: "perm.admin.security-settings.read",
    label: "View security settings",
    description: "View Play Integrity and money-write location settings.",
    scopeType: null,
  },
  {
    code: "admin.security-settings.edit",
    portal: "admin",
    labelKey: "perm.admin.security-settings.edit",
    label: "Edit security settings",
    description: "Update Play Integrity and money-write location settings.",
    scopeType: null,
  },
  {
    code: "admin.default-services.read",
    portal: "admin",
    labelKey: "perm.admin.default-services.read",
    label: "View default services",
    description: "View default service entitlements per agent type.",
    scopeType: null,
  },
  {
    code: "admin.default-services.edit",
    portal: "admin",
    labelKey: "perm.admin.default-services.edit",
    label: "Edit default services",
    description: "Update default service entitlements per agent type.",
    scopeType: null,
  },
  {
    code: "admin.users.read",
    portal: "admin",
    labelKey: "perm.admin.users.read",
    label: "View staff users",
    description: "List back-office staff accounts.",
    scopeType: null,
  },
  {
    code: "admin.users.manage",
    portal: "admin",
    labelKey: "perm.admin.users.manage",
    label: "Manage staff users",
    description: "Create, edit, and disable back-office staff accounts.",
    scopeType: null,
  },
  {
    code: "admin.credit-accounts.manage",
    portal: "admin",
    labelKey: "perm.admin.credit-accounts.manage",
    label: "Manage funding bank accounts",
    description: "Create and update company funding bank accounts.",
    scopeType: null,
  },
  {
    code: "admin.credit-requests.read",
    portal: "admin",
    labelKey: "perm.admin.credit-requests.read",
    label: "View credit requests",
    description: "View agent credit requests and deposit slips.",
    scopeType: null,
  },
  {
    code: "admin.credit-requests.decide",
    portal: "admin",
    labelKey: "perm.admin.credit-requests.decide",
    label: "Decide credit requests",
    description: "Approve or reject agent credit requests.",
    scopeType: null,
  },
  {
    code: "admin.agents.read",
    portal: "admin",
    labelKey: "perm.admin.agents.read",
    label: "View agents",
    description: "Search agents, view profiles, and inspect money submissions.",
    scopeType: null,
  },
  {
    code: "admin.agents.manage",
    portal: "admin",
    labelKey: "perm.admin.agents.manage",
    label: "Manage agents",
    description: "Create agents, activate agents, and update entitlements.",
    scopeType: null,
  },
  {
    code: "admin.agents.proofs.edit",
    portal: "admin",
    labelKey: "perm.admin.agents.proofs.edit",
    label: "Edit agent identity proofs",
    description: "Update agent PAN and Aadhaar identity proofs.",
    scopeType: null,
  },
  {
    code: "admin.agents.kyc.read",
    portal: "admin",
    labelKey: "perm.admin.agents.kyc.read",
    label: "View agent KYC",
    description: "Read agent KYC summary and review details.",
    scopeType: null,
  },
  {
    code: "admin.agents.credentials.reset",
    portal: "admin",
    labelKey: "perm.admin.agents.credentials.reset",
    label: "Reset agent credentials",
    description: "Reset agent PIN, TPIN, password, money cooldown, and bound devices.",
    scopeType: null,
  },
  {
    code: "admin.agents.integrity-exemption.manage",
    portal: "admin",
    labelKey: "perm.admin.agents.integrity-exemption.manage",
    label: "Manage agent integrity exemptions",
    description: "Grant or revoke temporary Play Integrity exemptions for an agent.",
    scopeType: null,
  },
  {
    code: "admin.agents.status.manage",
    portal: "admin",
    labelKey: "perm.admin.agents.status.manage",
    label: "Suspend and restore agents",
    description: "Suspend active agents and restore suspended agents.",
    scopeType: null,
  },
  {
    code: "admin.services.read",
    portal: "admin",
    labelKey: "perm.admin.services.read",
    label: "View service switches",
    description: "View global service catalogue availability.",
    scopeType: null,
  },
  {
    code: "admin.services.manage",
    portal: "admin",
    labelKey: "perm.admin.services.manage",
    label: "Manage service switches",
    description: "Enable or disable services for all agents or selected agents.",
    scopeType: null,
  },
  {
    code: "admin.iibf.read",
    portal: "admin",
    labelKey: "perm.admin.iibf.read",
    label: "View IIBF certificates",
    description: "List and inspect agent IIBF certificate submissions.",
    scopeType: null,
  },
  {
    code: "admin.iibf.review",
    portal: "admin",
    labelKey: "perm.admin.iibf.review",
    label: "Review IIBF certificates",
    description: "Approve or reject agent IIBF certificate submissions.",
    scopeType: null,
  },
  {
    code: "admin.content.manage",
    portal: "admin",
    labelKey: "perm.admin.content.manage",
    label: "Manage banners and notices",
    description: "Create, edit, and retire portal banners and notices.",
    scopeType: null,
  },
  {
    code: "admin.incidents.manage",
    portal: "admin",
    labelKey: "perm.admin.incidents.manage",
    label: "Manage service incidents",
    description: "Create and update service incident banners and statuses.",
    scopeType: null,
  },
  {
    code: "admin.downloads.manage",
    portal: "admin",
    labelKey: "perm.admin.downloads.manage",
    label: "Manage downloads",
    description: "Upload and manage downloadable files for agents.",
    scopeType: null,
  },
  {
    code: "admin.onboarding-config.read",
    portal: "admin",
    labelKey: "perm.admin.onboarding-config.read",
    label: "View onboarding config",
    description: "View onboarding configuration drafts and published versions.",
    scopeType: null,
  },
  {
    code: "admin.onboarding-config.edit",
    portal: "admin",
    labelKey: "perm.admin.onboarding-config.edit",
    label: "Edit onboarding config",
    description: "Create and edit onboarding configuration drafts.",
    scopeType: null,
  },
  {
    code: "admin.onboarding-config.publish",
    portal: "admin",
    labelKey: "perm.admin.onboarding-config.publish",
    label: "Publish onboarding config",
    description: "Publish or retire onboarding configuration versions.",
    scopeType: null,
  },
  {
    code: "admin.sdk-config.read",
    portal: "admin",
    labelKey: "perm.admin.sdk-config.read",
    label: "View SDK config",
    description: "View Field SDK brand and journey configurations.",
    scopeType: "journey",
  },
  {
    code: "admin.sdk-config.edit",
    portal: "admin",
    labelKey: "perm.admin.sdk-config.edit",
    label: "Edit SDK config",
    description: "Create and edit Field SDK brand and journey drafts.",
    scopeType: "journey",
  },
  {
    code: "admin.sdk-config.publish",
    portal: "admin",
    labelKey: "perm.admin.sdk-config.publish",
    label: "Publish SDK config",
    description: "Publish or retire Field SDK brand and journey configurations.",
    scopeType: "journey",
  },
  {
    code: "admin.sdk-options.edit",
    portal: "admin",
    labelKey: "perm.admin.sdk-options.edit",
    label: "Edit SDK option lists",
    description: "Edit Field SDK dropdown option lists and items.",
    scopeType: "option_list",
  },
  {
    code: "admin.i18n.read",
    portal: "admin",
    labelKey: "perm.admin.i18n.read",
    label: "View language packs",
    description: "View configured locales and translation packs.",
    scopeType: "locale",
  },
  {
    code: "admin.i18n.translate",
    portal: "admin",
    labelKey: "perm.admin.i18n.translate",
    label: "Translate language packs",
    description: "Edit draft translation entries for configured locales.",
    scopeType: "locale",
  },
  {
    code: "admin.i18n.publish",
    portal: "admin",
    labelKey: "perm.admin.i18n.publish",
    label: "Publish language packs",
    description: "Enable locales and publish translation packs.",
    scopeType: "locale",
  },
  {
    code: "admin.attendance.read",
    portal: "admin",
    labelKey: "perm.admin.attendance.read",
    label: "View attendance records",
    description: "List and inspect daily field attendance events and geofence configuration.",
    scopeType: null,
  },
  {
    code: "admin.attendance.correct",
    portal: "admin",
    labelKey: "perm.admin.attendance.correct",
    label: "Correct attendance records",
    description: "Apply audited status corrections to field attendance events.",
    scopeType: null,
  },
  {
    code: "admin.attendance.settings",
    portal: "admin",
    labelKey: "perm.admin.attendance.settings",
    label: "Manage attendance geofence settings",
    description: "Configure attendance geofence enforcement and office/beat points.",
    scopeType: null,
  },
  {
    code: "admin.roles.manage",
    portal: "admin",
    labelKey: "perm.admin.roles.manage",
    label: "Manage roles and responsibilities",
    description: "Create and update roles, responsibilities, and user role assignments.",
    scopeType: null,
  },
  {
    code: "admin.employees.read",
    portal: "admin",
    labelKey: "perm.admin.employees.read",
    label: "View sales employees",
    description: "List and inspect sales employee profiles and history.",
    scopeType: null,
  },
  {
    code: "admin.employees.manage",
    portal: "admin",
    labelKey: "perm.admin.employees.manage",
    label: "Manage sales employees",
    description: "Create, edit, import, and deactivate sales employees.",
    scopeType: null,
  },
  {
    code: "admin.hierarchy.read",
    portal: "admin",
    labelKey: "perm.admin.hierarchy.read",
    label: "View sales hierarchy",
    description: "View sales hierarchy levels, reporting tree, and tail mappings.",
    scopeType: null,
  },
  {
    code: "admin.hierarchy.manage",
    portal: "admin",
    labelKey: "perm.admin.hierarchy.manage",
    label: "Manage sales hierarchy",
    description:
      "Create, reorder, and retire hierarchy levels, move reporting lines, and manage tail mappings.",
    scopeType: null,
  },
  {
    code: "admin.overdue.read",
    portal: "admin",
    labelKey: "perm.admin.overdue.read",
    label: "View overdue upload batches",
    description: "View overdue loan upload batches and counts.",
    scopeType: null,
  },
  {
    code: "admin.overdue.manage",
    portal: "admin",
    labelKey: "perm.admin.overdue.manage",
    label: "Manage overdue loan uploads",
    description: "Download overdue CSV templates, preview, and commit overdue loan uploads.",
    scopeType: null,
  },
  {
    code: "admin.report-config.read",
    portal: "admin",
    labelKey: "perm.admin.report-config.read",
    label: "View sales report setup",
    description: "View sales reports, their versions and which roles can open them.",
    scopeType: null,
  },
  {
    code: "admin.report-config.manage",
    portal: "admin",
    labelKey: "perm.admin.report-config.manage",
    label: "Manage sales reports",
    description:
      "Create, edit, preview as an employee, publish, roll back and archive sales reports.",
    scopeType: null,
  },
  {
    code: "kyc.cases.read",
    portal: "kyc",
    labelKey: "perm.kyc.cases.read",
    label: "View KYC cases",
    description: "View KYC review details and case history.",
    scopeType: null,
  },
  {
    code: "kyc.cases.mine",
    portal: "kyc",
    labelKey: "perm.kyc.cases.mine",
    label: "Work own KYC queue",
    description: "Claim, release, and save drafts on assigned KYC cases.",
    scopeType: null,
  },
  {
    code: "kyc.cases.decide",
    portal: "kyc",
    labelKey: "perm.kyc.cases.decide",
    label: "Decide KYC cases",
    description: "Approve, reject, or request resubmission on KYC cases.",
    scopeType: null,
  },
  {
    code: "kyc.cases.manage",
    portal: "kyc",
    labelKey: "perm.kyc.cases.manage",
    label: "Manage KYC operations",
    description: "Assign KYC cases, view dashboards, and export reports.",
    scopeType: null,
  },
  {
    code: "kyc.documents.verify",
    portal: "kyc",
    labelKey: "perm.kyc.documents.verify",
    label: "Verify KYC documents",
    description: "Inspect and verify uploaded KYC document bytes.",
    scopeType: null,
  },
  {
    code: "kyc.crm.read",
    portal: "kyc",
    labelKey: "perm.kyc.crm.read",
    label: "View KYC CRM",
    description: "Look up agent KYC profiles in the CRM view.",
    scopeType: null,
  },
  {
    code: "kyc.profile.edit",
    portal: "kyc",
    labelKey: "perm.kyc.profile.edit",
    label: "Edit KYC profiles",
    description: "Edit agent profile fields during KYC review.",
    scopeType: null,
  },
  {
    code: "kyc.reasons.manage",
    portal: "kyc",
    labelKey: "perm.kyc.reasons.manage",
    label: "Manage KYC rejection reasons",
    description: "Add, edit, retire, and restore KYC review rejection reasons.",
    scopeType: null,
  },
  {
    code: "support.tickets.read",
    portal: "support",
    labelKey: "perm.support.tickets.read",
    label: "View support tickets",
    description: "List and read agent support tickets.",
    scopeType: null,
  },
  {
    code: "support.tickets.reply",
    portal: "support",
    labelKey: "perm.support.tickets.reply",
    label: "Reply to support tickets",
    description: "Post replies and internal remarks on support tickets.",
    scopeType: null,
  },
  {
    code: "sales.team.read",
    portal: "sales",
    labelKey: "perm.sales.team.read",
    label: "View sales team",
    description: "View subordinates and tail-mapped employees and their activity.",
    scopeType: null,
  },
  {
    code: "sales.leads.read",
    portal: "sales",
    labelKey: "perm.sales.leads.read",
    label: "View sales leads",
    description: "View and search leads within permitted visibility scope.",
    scopeType: null,
  },
  {
    code: "sales.leads.create",
    portal: "sales",
    labelKey: "perm.sales.leads.create",
    label: "Create sales leads",
    description: "Create new leads and record shop visits.",
    scopeType: null,
  },
  {
    code: "sales.leads.remap",
    portal: "sales",
    labelKey: "perm.sales.leads.remap",
    label: "Remap sales leads",
    description: "Reassign leads between employees within permitted visibility scope.",
    scopeType: null,
  },
  {
    code: "sales.attendance.self",
    portal: "sales",
    labelKey: "perm.sales.attendance.self",
    label: "Record own attendance",
    description: "Punch in and punch out for daily field attendance.",
    scopeType: null,
  },
  {
    code: "sales.attendance.team",
    portal: "sales",
    labelKey: "perm.sales.attendance.team",
    label: "View team attendance",
    description: "View attendance and location trail for subordinate and tail-mapped employees.",
    scopeType: null,
  },
  {
    code: "sales.joiners.read",
    portal: "sales",
    labelKey: "perm.sales.joiners.read",
    label: "View joiners",
    description: "View onboarded agents within permitted visibility scope.",
    scopeType: null,
  },
  {
    code: "sales.visits.read",
    portal: "sales",
    labelKey: "perm.sales.visits.read",
    label: "View visits",
    description: "View visit history on leads and joiners within permitted visibility scope.",
    scopeType: null,
  },
  {
    code: "sales.visits.create",
    portal: "sales",
    labelKey: "perm.sales.visits.create",
    label: "Record visits",
    description: "Record field visits on open leads and joiners.",
    scopeType: null,
  },
  {
    code: "sales.dsr.read",
    portal: "sales",
    labelKey: "perm.sales.dsr.read",
    label: "View daily sales activity",
    description: "View daily activity reports for yourself and employees visible to you.",
    scopeType: null,
  },
  {
    code: "sales.reports.read",
    portal: "sales",
    labelKey: "perm.sales.reports.read",
    label: "View reports",
    description: "Open the published reports that are shared with your role.",
    scopeType: null,
  },
  {
    code: "sales.overdue.read",
    portal: "sales",
    labelKey: "perm.sales.overdue.read",
    label: "View overdue loans",
    description:
      "View overdue loans, call/visit history, and proof photos within permitted visibility scope.",
    scopeType: null,
  },
  {
    code: "sales.overdue.capture",
    portal: "sales",
    labelKey: "perm.sales.overdue.capture",
    label: "Capture overdue calls and visits",
    description: "Record calls and visits on listed overdue loans in own reporting line.",
    scopeType: null,
  },
];

export const PERMISSION_CODES = PERMISSION_CATALOGUE.map((p) => p.code);

export const permissionCodeSchema = z.enum(/** @type {[string, ...string[]]} */ (PERMISSION_CODES));

export const permissionByCode = new Map(PERMISSION_CATALOGUE.map((entry) => [entry.code, entry]));

export const DEFAULT_PORTAL_FOR_ROLE = {
  admin: "admin",
  manager: "admin",
  officer: "admin",
  support: "support",
  kyc_officer: "kyc",
  kyc_manager: "kyc",
  sales_executive: "sales",
  sales_manager: "sales",
};

export const SYSTEM_ROLE_PERMISSIONS = {
  admin: [
    "admin.auth-settings.read",
    "admin.auth-settings.edit",
    "admin.security-settings.read",
    "admin.security-settings.edit",
    "admin.default-services.read",
    "admin.default-services.edit",
    "admin.users.read",
    "admin.users.manage",
    "admin.credit-accounts.manage",
    "admin.agents.read",
    "admin.agents.integrity-exemption.manage",
    "admin.agents.status.manage",
    "admin.services.read",
    "admin.services.manage",
    "admin.downloads.manage",
    "admin.onboarding-config.read",
    "admin.onboarding-config.edit",
    "admin.onboarding-config.publish",
    "admin.sdk-config.read",
    "admin.sdk-config.edit",
    "admin.sdk-config.publish",
    "admin.sdk-options.edit",
    "admin.i18n.read",
    "admin.i18n.translate",
    "admin.i18n.publish",
    "admin.attendance.read",
    "admin.attendance.correct",
    "admin.attendance.settings",
    "admin.roles.manage",
    "admin.employees.read",
    "admin.employees.manage",
    "admin.hierarchy.read",
    "admin.hierarchy.manage",
    "admin.overdue.read",
    "admin.overdue.manage",
    "admin.report-config.read",
    "admin.report-config.manage",
    "kyc.reasons.manage",
  ],
  manager: [
    "admin.credit-requests.read",
    "admin.credit-requests.decide",
    "admin.agents.read",
    "admin.agents.manage",
    "admin.agents.proofs.edit",
    "admin.agents.kyc.read",
    "admin.agents.credentials.reset",
    "admin.iibf.read",
    "admin.iibf.review",
    "admin.content.manage",
    "admin.incidents.manage",
    "admin.downloads.manage",
    "admin.onboarding-config.read",
    "admin.sdk-config.read",
    "admin.i18n.read",
    "admin.attendance.read",
    "support.tickets.read",
    "support.tickets.reply",
  ],
  officer: [
    "admin.credit-requests.read",
    "admin.agents.read",
    "admin.agents.proofs.edit",
    "admin.agents.kyc.read",
    "admin.iibf.read",
    "admin.iibf.review",
    "support.tickets.read",
  ],
  support: [
    "admin.credit-requests.read",
    "admin.agents.read",
    "admin.agents.credentials.reset",
    "admin.incidents.manage",
    "support.tickets.read",
    "support.tickets.reply",
  ],
  kyc_officer: ["kyc.cases.read", "kyc.cases.mine", "kyc.cases.decide"],
  kyc_manager: [
    "admin.onboarding-config.read",
    "admin.sdk-config.read",
    "admin.i18n.read",
    "kyc.cases.read",
    "kyc.cases.manage",
  ],
  sales_executive: [
    "sales.leads.read",
    "sales.leads.create",
    "sales.attendance.self",
    "sales.joiners.read",
    "sales.visits.read",
    "sales.visits.create",
    "sales.dsr.read",
    "sales.reports.read",
    "sales.overdue.read",
    "sales.overdue.capture",
  ],
  sales_manager: [
    "sales.team.read",
    "sales.leads.read",
    "sales.leads.create",
    "sales.leads.remap",
    "sales.attendance.self",
    "sales.attendance.team",
    "sales.joiners.read",
    "sales.visits.read",
    "sales.visits.create",
    "sales.dsr.read",
    "sales.reports.read",
    "sales.overdue.read",
    "sales.overdue.capture",
  ],
};

/**
 * @param {string} role
 * @returns {Array<{ permission: string, scopes: string[] | null }>}
 */
export function permissionsForRole(role) {
  const list =
    SYSTEM_ROLE_PERMISSIONS[/** @type {keyof typeof SYSTEM_ROLE_PERMISSIONS} */ (role)] ?? [];
  return list.map((permission) => ({ permission, scopes: null }));
}

/**
 * Permissions that legacy staff grants add. `kyc_document_verification` only counts for KYC
 * officers and managers (same rule as the former requireGrant guard).
 * @param {readonly string[] | undefined} grants
 * @param {string} role
 * @returns {Array<{ permission: string, scopes: null }>}
 */
export function permissionsForGrants(grants, role) {
  const out = [];
  for (const grant of grants ?? []) {
    if (grant === "kyc_crm_agent") out.push("kyc.crm.read");
    else if (grant === "kyc_profile_edit") out.push("kyc.profile.edit");
    else if (
      grant === "kyc_document_verification" &&
      (role === "kyc_officer" || role === "kyc_manager")
    )
      out.push("kyc.documents.verify");
  }
  return out.map((permission) => ({ permission, scopes: null }));
}

/**
 * Merge a list of permission grants (with optional scopes) into effective grants.
 * `scopes: null` means unscoped (all resources).
 * @param {Array<{ permission: string, scopes: string[] | null }>} entries
 * @returns {Array<{ permission: string, scopes: string[] | null }>}
 */
export function mergePermissionGrants(entries) {
  /** @type {Map<string, Set<string> | null>} */
  const map = new Map();
  for (const { permission, scopes } of entries) {
    if (!permissionByCode.has(permission)) continue;
    const existing = map.get(permission);
    if (existing === null) continue; // already unscoped
    if (!scopes || scopes.length === 0) {
      map.set(permission, null);
    } else {
      const set = existing ?? new Set();
      for (const s of scopes) set.add(s);
      map.set(permission, set);
    }
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([permission, set]) => ({
      permission,
      scopes: set === null ? null : [...set].sort(),
    }));
}

/**
 * Check if an effective permissions list allows `permission` (and optional `targetScope`).
 * @param {Array<{ permission: string, scopes: string[] | null }> | undefined} effective
 * @param {string} permission
 * @param {string | undefined} [targetScope]
 * @returns {boolean}
 */
export function hasPermission(effective, permission, targetScope) {
  if (!effective?.length) return false;
  const grant = effective.find((entry) => entry.permission === permission);
  if (!grant) return false;
  if (grant.scopes === null) return true;
  if (targetScope === undefined) return false;
  return grant.scopes.includes(targetScope);
}

/**
 * Check whether an actor holding `actorPermissions` may grant `permission` with `targetScopes`.
 * Prevents privilege escalation: actor must hold the permission, and if actor is scoped,
 * actor cannot grant unscoped (null) or any scope they do not hold.
 * @param {Array<{ permission: string, scopes: string[] | null }> | undefined} actorPermissions
 * @param {string} permission
 * @param {string[] | null | undefined} targetScopes
 * @returns {boolean}
 */
export function canGrantPermission(actorPermissions, permission, targetScopes) {
  if (!actorPermissions?.length) return false;
  const grant = actorPermissions.find((entry) => entry.permission === permission);
  if (!grant) return false;
  if (grant.scopes === null) return true;
  if (!targetScopes || targetScopes.length === 0) return false;
  return targetScopes.every((scope) => grant.scopes.includes(scope));
}
