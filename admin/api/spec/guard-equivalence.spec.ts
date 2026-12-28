import { randomUUID } from "node:crypto";
import {
  hasPermission,
  mergePermissionGrants,
  permissionsForGrants,
  permissionsForRole,
  type EffectivePermission,
} from "@rd/server-kit/permissions";
import type { InjectOptions } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { Role } from "../src/platform/audit.js";
import { createDatabase } from "../src/platform/db.js";
import type { backofficeUsers } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

type Grants = typeof backofficeUsers.$inferSelect.grants;

function effectiveFor(role: Role, grants: Grants = []): EffectivePermission[] {
  const grantEntries: EffectivePermission[] = permissionsForGrants(grants, role);
  return mergePermissionGrants([...permissionsForRole(role), ...grantEntries]);
}

const config = { ...testConfig(), LOG_LEVEL: "silent" as const };
const database = createDatabase(config);
const redis = createRedis(config);
let app: Awaited<ReturnType<typeof buildApp>>;

const staff = {
  id: randomUUID(),
  email: "equiv@backoffice.example",
  name: "Equivalence Staff",
  role: "admin" as Role,
  grants: [] as Grants,
  permissions: [] as EffectivePermission[],
  mustChange: false,
  disabledAt: null,
  generation: 1,
};

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));

beforeAll(async () => {
  Object.assign(redis, {
    eval: async () =>
      JSON.stringify({ userId: staff.id, generation: 1, expiresAt: Date.now() + 60_000 }),
  });
  app = await buildApp(config, { database, redis });
});

afterAll(async () => {
  await app?.close();
  redis.disconnect();
  await database.close();
});

const SYSTEM_ROLES: readonly Role[] = [
  "admin",
  "manager",
  "officer",
  "support",
  "kyc_officer",
  "kyc_manager",
];

type Subject = {
  label: string;
  role: Role;
  grants: Grants;
};

const SUBJECTS: readonly Subject[] = [
  ...SYSTEM_ROLES.map((role) => ({ label: `role:${role}`, role, grants: [] as Grants })),
  { label: "support+kyc_crm_agent", role: "support", grants: ["kyc_crm_agent"] },
  { label: "support+kyc_profile_edit", role: "support", grants: ["kyc_profile_edit"] },
  {
    label: "kyc_officer+kyc_document_verification",
    role: "kyc_officer",
    grants: ["kyc_document_verification"],
  },
  {
    label: "kyc_manager+kyc_document_verification",
    role: "kyc_manager",
    grants: ["kyc_document_verification"],
  },
];

type RouteCase = {
  method: NonNullable<InjectOptions["method"]>;
  url: string;
  permission: string;
  scope?: string;
  oldAllowed: (s: Subject) => boolean;
  kycOrigin?: boolean;
};

const id = "58b0f132-2a16-4d1f-9a4c-cd8007cd2623";
const oneOf =
  (...roles: Role[]) =>
  (s: Subject) =>
    roles.includes(s.role);
const hasGrant =
  (grant: Grants[number], ...roles: Role[]) =>
  (s: Subject) =>
    s.grants.includes(grant) && (!roles.length || roles.includes(s.role));

const ROUTE_CASES: readonly RouteCase[] = [
  // auth/settings & security-settings
  {
    method: "GET",
    url: "/admin/settings/v1/auth",
    permission: "admin.auth-settings.read",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PUT",
    url: "/admin/settings/v1/auth",
    permission: "admin.auth-settings.edit",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "GET",
    url: "/admin/settings/v1/security",
    permission: "admin.security-settings.read",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PUT",
    url: "/admin/settings/v1/security",
    permission: "admin.security-settings.edit",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "GET",
    url: "/admin/settings/v1/default-services",
    permission: "admin.default-services.read",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PUT",
    url: "/admin/settings/v1/default-services/agent",
    permission: "admin.default-services.edit",
    oldAllowed: oneOf("admin"),
  },

  // users
  {
    method: "GET",
    url: "/admin/users/v1",
    permission: "admin.users.read",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: "/admin/users/v1",
    permission: "admin.users.manage",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PATCH",
    url: `/admin/users/v1/${id}`,
    permission: "admin.users.manage",
    oldAllowed: oneOf("admin"),
  },

  // credit
  {
    method: "GET",
    url: "/admin/credit/v1/accounts",
    permission: "admin.credit-accounts.manage",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: "/admin/credit/v1/accounts",
    permission: "admin.credit-accounts.manage",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PATCH",
    url: `/admin/credit/v1/accounts/${id}`,
    permission: "admin.credit-accounts.manage",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "GET",
    url: "/admin/credit/v1/requests",
    permission: "admin.credit-requests.read",
    oldAllowed: oneOf("manager", "officer", "support"),
  },
  {
    method: "GET",
    url: `/admin/credit/v1/requests/${id}`,
    permission: "admin.credit-requests.read",
    oldAllowed: oneOf("manager", "officer", "support"),
  },
  {
    method: "POST",
    url: `/admin/credit/v1/requests/${id}/decision`,
    permission: "admin.credit-requests.decide",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "POST",
    url: `/admin/credit/v1/requests/${id}/slip-url`,
    permission: "admin.credit-requests.read",
    oldAllowed: oneOf("manager", "officer", "support"),
  },
  {
    method: "POST",
    url: "/admin/credit/v1/slips/view",
    permission: "admin.credit-requests.read",
    oldAllowed: oneOf("manager", "officer", "support"),
  },

  // agents
  {
    method: "GET",
    url: "/admin/agents/v1",
    permission: "admin.agents.read",
    oldAllowed: oneOf("admin", "manager", "officer", "support"),
  },
  {
    method: "GET",
    url: "/admin/agents/v1/lookup",
    permission: "admin.agents.read",
    oldAllowed: oneOf("admin", "manager", "officer", "support"),
  },
  {
    method: "GET",
    url: `/admin/agents/v1/${id}`,
    permission: "admin.agents.read",
    oldAllowed: oneOf("admin", "manager", "officer", "support"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/factors/pin/reset`,
    permission: "admin.agents.credentials.reset",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/factors/tpin/reset`,
    permission: "admin.agents.credentials.reset",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "POST",
    url: "/admin/agents/v1",
    permission: "admin.agents.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/activate`,
    permission: "admin.agents.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "PUT",
    url: `/admin/agents/v1/${id}/entitlements`,
    permission: "admin.agents.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "PUT",
    url: `/admin/agents/v1/${id}/proofs`,
    permission: "admin.agents.proofs.edit",
    oldAllowed: oneOf("manager", "officer"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/app-device/revoke`,
    permission: "admin.agents.credentials.reset",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/money-cooldown/clear`,
    permission: "admin.agents.credentials.reset",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/password/reset`,
    permission: "admin.agents.credentials.reset",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/integrity-exemption`,
    permission: "admin.agents.integrity-exemption.manage",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: `/admin/agents/v1/${id}/integrity-exemption/revoke`,
    permission: "admin.agents.integrity-exemption.manage",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "GET",
    url: `/admin/agents/v1/${id}/money-submissions`,
    permission: "admin.agents.read",
    oldAllowed: oneOf("admin", "manager", "officer", "support"),
  },
  {
    method: "GET",
    url: `/admin/money-submissions/v1/${id}`,
    permission: "admin.agents.read",
    oldAllowed: oneOf("admin", "manager", "officer", "support"),
  },

  // agents/kyc
  {
    method: "GET",
    url: `/admin/agents/v1/${id}/kyc`,
    permission: "admin.agents.kyc.read",
    oldAllowed: oneOf("manager", "officer"),
  },
  {
    method: "GET",
    url: `/admin/agents/v1/${id}/kyc/documents/${id}`,
    permission: "admin.agents.kyc.read",
    oldAllowed: oneOf("manager", "officer"),
  },

  // iibf
  {
    method: "GET",
    url: "/admin/iibf/v1/certificates",
    permission: "admin.iibf.read",
    oldAllowed: oneOf("manager", "officer"),
  },
  {
    method: "GET",
    url: `/admin/iibf/v1/certificates/${id}`,
    permission: "admin.iibf.read",
    oldAllowed: oneOf("manager", "officer"),
  },
  {
    method: "POST",
    url: `/admin/iibf/v1/certificates/${id}/decision`,
    permission: "admin.iibf.review",
    oldAllowed: oneOf("manager", "officer"),
  },

  // content
  {
    method: "GET",
    url: "/admin/banners/v1",
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "POST",
    url: "/admin/banners/v1",
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "PATCH",
    url: `/admin/banners/v1/${id}`,
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "DELETE",
    url: `/admin/banners/v1/${id}`,
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "GET",
    url: "/admin/notices/v1",
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "POST",
    url: "/admin/notices/v1",
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "PATCH",
    url: `/admin/notices/v1/${id}`,
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },
  {
    method: "DELETE",
    url: `/admin/notices/v1/${id}`,
    permission: "admin.content.manage",
    oldAllowed: oneOf("manager"),
  },

  // incidents
  {
    method: "GET",
    url: "/admin/incidents/v1",
    permission: "admin.incidents.manage",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "PUT",
    url: "/admin/incidents/v1/dmt",
    permission: "admin.incidents.manage",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "DELETE",
    url: "/admin/incidents/v1/dmt",
    permission: "admin.incidents.manage",
    oldAllowed: oneOf("manager", "support"),
  },

  // downloads
  {
    method: "GET",
    url: "/admin/downloads/v1",
    permission: "admin.downloads.manage",
    oldAllowed: oneOf("admin", "manager"),
  },
  {
    method: "POST",
    url: "/admin/downloads/v1",
    permission: "admin.downloads.manage",
    oldAllowed: oneOf("admin", "manager"),
  },
  {
    method: "PATCH",
    url: `/admin/downloads/v1/${id}`,
    permission: "admin.downloads.manage",
    oldAllowed: oneOf("admin", "manager"),
  },
  {
    method: "DELETE",
    url: `/admin/downloads/v1/${id}`,
    permission: "admin.downloads.manage",
    oldAllowed: oneOf("admin", "manager"),
  },

  // support
  {
    method: "GET",
    url: "/admin/support/v1/tickets",
    permission: "support.tickets.read",
    oldAllowed: oneOf("manager", "officer", "support"),
  },
  {
    method: "GET",
    url: `/admin/support/v1/tickets/${id}`,
    permission: "support.tickets.read",
    oldAllowed: oneOf("manager", "officer", "support"),
  },
  {
    method: "GET",
    url: "/admin/support/v1/requests/req-1",
    permission: "support.tickets.read",
    oldAllowed: oneOf("manager", "officer", "support"),
  },
  {
    method: "POST",
    url: `/admin/support/v1/tickets/${id}/status`,
    permission: "support.tickets.reply",
    oldAllowed: oneOf("manager", "support"),
  },
  {
    method: "POST",
    url: `/admin/support/v1/tickets/${id}/remarks`,
    permission: "support.tickets.reply",
    oldAllowed: oneOf("manager", "support"),
  },

  // onboarding-config
  {
    method: "GET",
    url: "/admin/onboarding-config/v1",
    permission: "admin.onboarding-config.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: `/admin/onboarding-config/v1/${id}`,
    permission: "admin.onboarding-config.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: "/admin/onboarding-config/v1/diff",
    permission: "admin.onboarding-config.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "POST",
    url: "/admin/onboarding-config/v1",
    permission: "admin.onboarding-config.edit",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PATCH",
    url: `/admin/onboarding-config/v1/${id}`,
    permission: "admin.onboarding-config.edit",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: `/admin/onboarding-config/v1/${id}/publish`,
    permission: "admin.onboarding-config.publish",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: `/admin/onboarding-config/v1/${id}/rollback`,
    permission: "admin.onboarding-config.publish",
    oldAllowed: oneOf("admin"),
  },

  // sdk-config
  {
    method: "GET",
    url: "/admin/sdk-config/v1/configs",
    permission: "admin.sdk-config.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: "/admin/sdk-config/v1/configs/diff",
    permission: "admin.sdk-config.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: `/admin/sdk-config/v1/configs/${id}`,
    permission: "admin.sdk-config.read",
    scope: id,
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "POST",
    url: "/admin/sdk-config/v1/configs",
    permission: "admin.sdk-config.edit",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PATCH",
    url: `/admin/sdk-config/v1/configs/${id}`,
    permission: "admin.sdk-config.edit",
    scope: id,
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: `/admin/sdk-config/v1/configs/${id}/publish`,
    permission: "admin.sdk-config.publish",
    scope: id,
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: `/admin/sdk-config/v1/configs/${id}/rollback`,
    permission: "admin.sdk-config.publish",
    scope: id,
    oldAllowed: oneOf("admin"),
  },

  // i18n
  {
    method: "GET",
    url: "/admin/i18n/v1/locales",
    permission: "admin.i18n.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: "/admin/i18n/v1/locales/hi",
    permission: "admin.i18n.read",
    scope: "hi",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "POST",
    url: "/admin/i18n/v1/locales",
    permission: "admin.i18n.publish",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PATCH",
    url: "/admin/i18n/v1/locales/hi",
    permission: "admin.i18n.publish",
    scope: "hi",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "GET",
    url: "/admin/i18n/v1/locales/hi/completeness",
    permission: "admin.i18n.read",
    scope: "hi",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: "/admin/i18n/v1/locales/hi/export",
    permission: "admin.i18n.read",
    scope: "hi",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: "/admin/i18n/v1/packs",
    permission: "admin.i18n.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: "/admin/i18n/v1/packs/diff",
    permission: "admin.i18n.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "GET",
    url: `/admin/i18n/v1/packs/${id}`,
    permission: "admin.i18n.read",
    scope: id,
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "POST",
    url: "/admin/i18n/v1/packs",
    permission: "admin.i18n.translate",
    oldAllowed: oneOf("admin"),
  },
  {
    method: "PATCH",
    url: `/admin/i18n/v1/packs/${id}`,
    permission: "admin.i18n.translate",
    scope: id,
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: `/admin/i18n/v1/packs/${id}/validate`,
    permission: "admin.i18n.read",
    scope: id,
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "POST",
    url: "/admin/i18n/v1/packs/validate-preview",
    permission: "admin.i18n.read",
    oldAllowed: oneOf("admin", "manager", "kyc_manager"),
  },
  {
    method: "POST",
    url: `/admin/i18n/v1/packs/${id}/publish`,
    permission: "admin.i18n.publish",
    scope: id,
    oldAllowed: oneOf("admin"),
  },
  {
    method: "POST",
    url: `/admin/i18n/v1/packs/${id}/retire`,
    permission: "admin.i18n.publish",
    scope: id,
    oldAllowed: oneOf("admin"),
  },

  // kyc
  {
    method: "GET",
    url: "/kyc/cases/v1/queue",
    permission: "kyc.cases.mine",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_officer"),
  },
  {
    method: "GET",
    url: "/kyc/cases/v1/queue/counts",
    permission: "kyc.cases.mine",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_officer"),
  },
  {
    method: "GET",
    url: "/kyc/cases/v1/open",
    permission: "kyc.cases.manage",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_manager"),
  },
  {
    method: "GET",
    url: "/kyc/cases/v1/dashboard",
    permission: "kyc.cases.manage",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_manager"),
  },
  {
    method: "GET",
    url: "/kyc/cases/v1/officers",
    permission: "kyc.cases.manage",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_manager"),
  },
  {
    method: "GET",
    url: "/kyc/cases/v1/reasons",
    permission: "kyc.cases.read",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_officer", "kyc_manager"),
  },
  {
    method: "GET",
    url: `/kyc/cases/v1/reviews/${id}`,
    permission: "kyc.cases.read",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_officer", "kyc_manager"),
  },
  {
    method: "GET",
    url: `/kyc/cases/v1/reviews/${id}/documents/${id}`,
    permission: "kyc.cases.read",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_officer", "kyc_manager"),
  },
  {
    method: "PUT",
    url: `/kyc/cases/v1/reviews/${id}/documents/${id}/type`,
    permission: "kyc.documents.verify",
    kycOrigin: true,
    oldAllowed: hasGrant("kyc_document_verification", "kyc_officer", "kyc_manager"),
  },
  {
    method: "POST",
    url: `/kyc/cases/v1/reviews/${id}/decision`,
    permission: "kyc.cases.decide",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_officer"),
  },
  {
    method: "POST",
    url: `/kyc/cases/v1/reviews/${id}/reassign`,
    permission: "kyc.cases.manage",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_manager"),
  },
  {
    method: "POST",
    url: "/kyc/cases/v1/reports",
    permission: "kyc.cases.read",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_officer", "kyc_manager"),
  },
  {
    method: "POST",
    url: "/kyc/cases/v1/reports/export",
    permission: "kyc.cases.manage",
    kycOrigin: true,
    oldAllowed: oneOf("kyc_manager"),
  },
  {
    method: "GET",
    url: "/kyc/cases/v1/profile/reviews/r1/documents/d1",
    permission: "kyc.profile.edit",
    kycOrigin: true,
    oldAllowed: hasGrant("kyc_profile_edit"),
  },
  {
    method: "POST",
    url: "/kyc/cases/v1/crm/agents",
    permission: "kyc.crm.read",
    kycOrigin: true,
    oldAllowed: hasGrant("kyc_crm_agent"),
  },
  {
    method: "POST",
    url: "/kyc/cases/v1/profile/lookup",
    permission: "kyc.profile.edit",
    kycOrigin: true,
    oldAllowed: hasGrant("kyc_profile_edit"),
  },
  {
    method: "PATCH",
    url: "/kyc/cases/v1/profile",
    permission: "kyc.profile.edit",
    kycOrigin: true,
    oldAllowed: hasGrant("kyc_profile_edit"),
  },
  {
    method: "POST",
    url: "/kyc/cases/v1/profile/quick-upload",
    permission: "kyc.profile.edit",
    kycOrigin: true,
    oldAllowed: hasGrant("kyc_profile_edit"),
  },
];

describe("guard equivalence: system roles and grants", () => {
  it("matches old guard vs new permission for every route x role/grant", async () => {
    const cookie = `${sessionCookie}=${"x".repeat(43)}`;
    for (const route of ROUTE_CASES) {
      for (const subject of SUBJECTS) {
        const permissions = effectiveFor(subject.role, subject.grants);
        Object.assign(staff, { role: subject.role, grants: subject.grants, permissions });

        const res = await app.inject({
          method: route.method,
          url: route.url,
          headers: {
            origin: route.kycOrigin ? config.KYC_WEB_ORIGIN! : config.ADMIN_WEB_ORIGIN!,
            ...(route.method !== "GET" && { "x-requested-with": "admin" }),
            cookie,
          },
          ...(route.method !== "GET" && { payload: {} }),
        });

        if (res.statusCode === 404) {
          expect(res.json().reason, `route exists ${route.method} ${route.url}`).not.toBe(
            "ROUTE_NOT_FOUND",
          );
        }
        const actualAllowed = res.statusCode !== 401 && res.statusCode !== 403;
        const permAllowed = hasPermission(permissions, route.permission, route.scope);

        expect(permAllowed, `catalogue match ${route.method} ${route.url} ${subject.label}`).toBe(
          route.oldAllowed(subject),
        );
        expect(actualAllowed, `runtime match ${route.method} ${route.url} ${subject.label}`).toBe(
          permAllowed,
        );
      }
    }
  });

  it("enforces scoped permissions and rejects scoped grants on routes lacking scopeFrom", async () => {
    const cookie = `${sessionCookie}=${"x".repeat(43)}`;
    const cases: Array<{
      method: NonNullable<InjectOptions["method"]>;
      url: string;
      payload?: Record<string, unknown>;
      permissions: EffectivePermission[];
      expectedAllowed: boolean;
    }> = [
      {
        method: "GET",
        url: "/admin/sdk-config/v1/configs?key=shop_visit",
        permissions: [{ permission: "admin.sdk-config.read", scopes: ["shop_visit"] }],
        expectedAllowed: true,
      },
      {
        method: "GET",
        url: "/admin/sdk-config/v1/configs?key=other_journey",
        permissions: [{ permission: "admin.sdk-config.read", scopes: ["shop_visit"] }],
        expectedAllowed: false,
      },
      {
        method: "GET",
        url: "/admin/sdk-config/v1/configs",
        permissions: [{ permission: "admin.sdk-config.read", scopes: ["shop_visit"] }],
        expectedAllowed: false,
      },
      {
        method: "GET",
        url: "/admin/sdk-config/v1/configs/diff",
        permissions: [{ permission: "admin.sdk-config.read", scopes: ["shop_visit"] }],
        expectedAllowed: false,
      },
      {
        method: "POST",
        url: "/admin/i18n/v1/packs",
        payload: { locale: "mr" },
        permissions: [{ permission: "admin.i18n.translate", scopes: ["mr"] }],
        expectedAllowed: true,
      },
      {
        method: "POST",
        url: "/admin/i18n/v1/packs",
        payload: { locale: "hi" },
        permissions: [{ permission: "admin.i18n.translate", scopes: ["mr"] }],
        expectedAllowed: false,
      },
      {
        method: "POST",
        url: "/admin/i18n/v1/packs",
        payload: {},
        permissions: [{ permission: "admin.i18n.translate", scopes: ["mr"] }],
        expectedAllowed: false,
      },
      {
        method: "PATCH",
        url: "/admin/i18n/v1/locales/mr",
        payload: {},
        permissions: [{ permission: "admin.i18n.publish", scopes: ["mr"] }],
        expectedAllowed: true,
      },
      {
        method: "PATCH",
        url: "/admin/i18n/v1/locales/hi",
        payload: {},
        permissions: [{ permission: "admin.i18n.publish", scopes: ["mr"] }],
        expectedAllowed: false,
      },
    ];

    for (const c of cases) {
      Object.assign(staff, { role: "officer" as Role, grants: [], permissions: c.permissions });
      const res = await app.inject({
        method: c.method,
        url: c.url,
        headers: {
          origin: config.ADMIN_WEB_ORIGIN!,
          ...(c.method !== "GET" && { "x-requested-with": "admin" }),
          cookie,
        },
        ...(c.payload !== undefined && { payload: c.payload }),
      });
      const actualAllowed = res.statusCode !== 401 && res.statusCode !== 403;
      expect(actualAllowed, `${c.method} ${c.url}`).toBe(c.expectedAllowed);
    }
  });
});
