import { readFileSync, writeFileSync } from "node:fs";
import type { RouteOptions } from "fastify";
import type { OpenAPIV3 } from "openapi-types";

interface ObservedOutcome {
  rejected: boolean;
  status: number;
  code: string | null;
}

export interface AdminRoutePolicy {
  operationId: string;
  method: string;
  noCredentials: ObservedOutcome;
  kycOrigin: {
    allowed: boolean;
    status: number;
    code: string | null;
  };
  csrf: {
    missingOriginAndHeader: ObservedOutcome;
    wrongOrigin: ObservedOutcome;
    missingHeader: ObservedOutcome;
  } | null;
  headers: {
    cacheControl: string | null;
    xContentTypeOptions: string | null;
    referrerPolicy: string | null;
    crossOriginResourcePolicy: string | null;
  };
  rateLimit: false | null | { max: number | null; timeWindow: number | string | null };
  bodyLimit: number | null;
  openapi: {
    security: string[][];
    requiredHeaders: string[];
    responses: { "401": boolean; "403": boolean; "428": boolean };
  } | null;
}

export interface SnapshotDocument<T> {
  count: number;
  operations: Record<string, T>;
}

const UNNAMED_OPERATIONS: Record<string, string> = {
  "OPTIONS *": "corsPreflight",
  "GET /healthz": "healthz",
  "GET /readyz": "readyz",
  "GET /metrics": "metrics",
  "POST /admin/auth/v1/login": "adminLogin",
  "GET /admin/auth/v1/me": "adminMe",
  "POST /admin/auth/v1/logout": "adminLogout",
  "POST /admin/auth/v1/password/change": "adminChangePassword",
  "GET /admin/settings/v1/auth": "getAuthSettings",
  "PUT /admin/settings/v1/auth": "updateAuthSettings",
  "GET /admin/users/v1": "listUsers",
  "POST /admin/users/v1": "createUser",
  "POST /admin/users/v1/:id/password/reset": "resetUserPassword",
  "PATCH /admin/users/v1/:id": "updateUser",
  "GET /admin/agents/v1": "listAgents",
  "POST /admin/agents/v1": "createAgent",
  "GET /admin/agents/v1/:id": "getAgent",
  "GET /admin/agents/v1/:id/app-device": "getAgentAppDevice",
  "POST /admin/agents/v1/:id/app-device/revoke": "revokeAgentAppDevice",
  "POST /admin/agents/v1/:id/activate": "activateAgent",
  "PUT /admin/agents/v1/:id/entitlements": "updateAgentEntitlements",
  "PUT /admin/agents/v1/:id/proofs": "updateAgentProofs",
  "POST /admin/agents/v1/:id/factors/pin/reset": "resetAgentPin",
  "POST /admin/agents/v1/:id/factors/tpin/reset": "resetAgentTpin",
  "POST /admin/agents/v1/:id/password/reset": "resetAgentPassword",
  "POST /admin/agents/v1/:id/money-cooldown/clear": "clearAgentMoneyCooldown",
  "POST /admin/agents/v1/:id/integrity-exemption": "grantAgentIntegrityExemption",
  "POST /admin/agents/v1/:id/integrity-exemption/revoke": "revokeAgentIntegrityExemption",
  "GET /admin/agents/v1/:id/money-submissions": "listAgentMoneySubmissions",
  "GET /admin/money-submissions/v1/:id": "getMoneySubmission",
  "GET /admin/agents/v1/:id/kyc": "getAgentKyc",
  "GET /admin/agents/v1/:id/kyc/documents/:documentId": "getAgentKycDocument",
  "GET /kyc/cases/v1/queue": "listKycQueue",
  "GET /kyc/cases/v1/open": "listOpenKycReviews",
  "GET /kyc/cases/v1/queue/counts": "getKycQueueCounts",
  "GET /kyc/cases/v1/reviews/:reviewId": "getKycReview",
  "GET /kyc/cases/v1/reviews/:reviewId/documents/:documentId": "getKycReviewDocument",
  "PUT /kyc/cases/v1/reviews/:reviewId/documents/:documentId/type": "updateKycDocumentType",
  "POST /kyc/cases/v1/reviews/:reviewId/decision": "decideKycReview",
  "POST /kyc/cases/v1/reviews/:reviewId/reassign": "reassignKycReview",
  "GET /kyc/cases/v1/officers": "listKycOfficers",
  "GET /kyc/cases/v1/dashboard": "getKycDashboard",
  "POST /kyc/cases/v1/reports": "queryKycReports",
  "POST /kyc/cases/v1/reports/export": "exportKycReports",
  "GET /kyc/cases/v1/reasons": "listKycReasons",
  "POST /kyc/cases/v1/crm/agents": "lookupKycCrmAgents",
  "POST /kyc/cases/v1/profile/lookup": "lookupKycProfile",
  "GET /kyc/cases/v1/profile/reviews/:reviewId/documents/:documentId": "getKycProfileDocument",
  "PATCH /kyc/cases/v1/profile": "updateKycProfile",
  "POST /kyc/cases/v1/profile/quick-upload": "quickUploadKycProfile",
  "GET /admin/credit/v1/accounts": "listCreditAccounts",
  "POST /admin/credit/v1/accounts": "createCreditAccount",
  "PATCH /admin/credit/v1/accounts/:id": "updateCreditAccount",
  "GET /admin/credit/v1/requests": "listCreditRequests",
  "GET /admin/credit/v1/requests/:id": "getCreditRequest",
  "POST /admin/credit/v1/requests/:id/decision": "decideCreditRequest",
  "POST /admin/credit/v1/requests/:id/slip-url": "getCreditSlipUrl",
  "POST /admin/credit/v1/slips/view": "viewCreditSlip",
  "GET /admin/downloads/v1": "listDownloads",
  "POST /admin/downloads/v1": "createDownload",
  "PATCH /admin/downloads/v1/:id": "updateDownload",
  "DELETE /admin/downloads/v1/:id": "deleteDownload",
  "GET /admin/support/v1/tickets": "listSupportTickets",
  "GET /admin/support/v1/tickets/:id": "getSupportTicket",
  "GET /admin/support/v1/requests/:requestId": "getSupportRequest",
  "POST /admin/support/v1/tickets/:id/status": "updateSupportTicketStatus",
  "POST /admin/support/v1/tickets/:id/remarks": "addSupportTicketRemark",
  "GET /admin/iibf/v1/certificates": "listIibfCertificates",
  "GET /admin/iibf/v1/certificates/:agentId": "getIibfCertificate",
  "POST /admin/iibf/v1/certificates/:agentId/decision": "decideIibfCertificate",
  "GET /admin/banners/v1": "listBanners",
  "POST /admin/banners/v1": "createBanner",
  "PATCH /admin/banners/v1/:id": "updateBanner",
  "DELETE /admin/banners/v1/:id": "deleteBanner",
  "GET /admin/notices/v1": "listNotices",
  "POST /admin/notices/v1": "createNotice",
  "PATCH /admin/notices/v1/:id": "updateNotice",
  "DELETE /admin/notices/v1/:id": "deleteNotice",
  "GET /admin/onboarding-config/v1": "listOnboardingConfigs",
  "POST /admin/onboarding-config/v1": "createOnboardingConfig",
  "GET /admin/onboarding-config/v1/:id": "getOnboardingConfig",
  "PATCH /admin/onboarding-config/v1/:id": "updateOnboardingConfig",
  "GET /admin/onboarding-config/v1/diff": "diffOnboardingConfigs",
  "POST /admin/onboarding-config/v1/:id/convert": "convertOnboardingConfig",
  "POST /admin/onboarding-config/v1/:id/publish": "publishOnboardingConfig",
  "POST /admin/onboarding-config/v1/:id/rollback": "rollbackOnboardingConfig",
  "GET /admin/incidents/v1": "listIncidents",
  "PUT /admin/incidents/v1/:serviceCode": "upsertIncident",
  "DELETE /admin/incidents/v1/:serviceCode": "deleteIncident",
};

export function resolveOperationId(method: string, route: RouteOptions): string {
  const opId = (route.schema as { operationId?: string } | undefined)?.operationId;
  if (opId) return opId;
  const key = `${method} ${route.url}`;
  const mapped = UNNAMED_OPERATIONS[key];
  if (!mapped) {
    throw new Error(
      `Route ${key} has no schema.operationId and no entry in UNNAMED_OPERATIONS. Add an operationId or register a stable name in admin/api/spec/route-policy-helper.ts.`,
    );
  }
  return mapped;
}

export function materializeUrl(routeUrl: string): string {
  if (routeUrl === "*") return "/";
  let idx = 0;
  return routeUrl
    .replace(/:([A-Za-z0-9_]+)/g, (_m, name: string) => {
      if (name === "surface") return "admin";
      if (name === "locale") return "en";
      idx += 1;
      return `00000000-0000-4000-8000-${String(idx).padStart(12, "0")}`;
    })
    .replace(/\*/g, "item");
}

function toOpenApiPath(routeUrl: string): string {
  return routeUrl.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

export function normalizeRateLimit(
  rateLimit: unknown,
): false | null | { max: number | null; timeWindow: number | string | null } {
  if (rateLimit === false) return false;
  if (!rateLimit || typeof rateLimit !== "object") return null;
  const rl = rateLimit as { max?: unknown; timeWindow?: unknown };
  return {
    max: typeof rl.max === "number" ? rl.max : null,
    timeWindow:
      typeof rl.timeWindow === "number" || typeof rl.timeWindow === "string" ? rl.timeWindow : null,
  };
}

export function extractOpenApiMetadata(
  doc: OpenAPIV3.Document,
  method: string,
  routeUrl: string,
  hidden: boolean,
): AdminRoutePolicy["openapi"] {
  if (hidden) return null;
  const openApiPath = toOpenApiPath(routeUrl);
  const pathItem = doc.paths?.[openApiPath] as Record<string, unknown> | undefined;
  const op = pathItem?.[method.toLowerCase()] as OpenAPIV3.OperationObject | undefined;
  if (!op) return null;

  const rawSecurity = op.security ?? doc.security ?? [];
  const security = rawSecurity.map((req) => Object.keys(req).sort());

  const paramDefs = doc.components?.parameters ?? {};
  const requiredHeaders = new Set<string>();
  for (const param of op.parameters ?? []) {
    let resolved: OpenAPIV3.ParameterObject | undefined;
    if ("$ref" in param && typeof param.$ref === "string") {
      const refName = param.$ref.split("/").pop();
      if (refName) resolved = paramDefs[refName] as OpenAPIV3.ParameterObject | undefined;
    } else if ("in" in param) {
      resolved = param;
    }
    if (resolved && resolved.in === "header" && resolved.required) {
      requiredHeaders.add(resolved.name);
    }
  }

  return {
    security,
    requiredHeaders: [...requiredHeaders].sort(),
    responses: {
      "401": Boolean(op.responses?.["401"]),
      "403": Boolean(op.responses?.["403"]),
      "428": Boolean(op.responses?.["428"]),
    },
  };
}

const PATH_PATTERN = /^\/|\/(?:v\d+|app|sdk|admin|kyc|partner|_sim|portal)\//i;

export function assertNoPathsInSnapshot(
  value: unknown,
  registeredUrls: ReadonlySet<string>,
  location = "root",
): void {
  if (typeof value === "string") {
    if (PATH_PATTERN.test(value) || (value.length > 1 && registeredUrls.has(value))) {
      throw new Error(`Snapshot contains a path string at ${location}: ${JSON.stringify(value)}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => assertNoPathsInSnapshot(item, registeredUrls, `${location}[${i}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (PATH_PATTERN.test(k) || (k.length > 1 && registeredUrls.has(k))) {
        throw new Error(`Snapshot key contains a path string at ${location}.${k}`);
      }
      assertNoPathsInSnapshot(v, registeredUrls, `${location}.${k}`);
    }
  }
}

export function sortSnapshot<T>(operations: Record<string, T>): SnapshotDocument<T> {
  const sorted: Record<string, T> = {};
  for (const key of Object.keys(operations).sort()) {
    sorted[key] = operations[key]!;
  }
  return { count: Object.keys(sorted).length, operations: sorted };
}

/** One line per policy field, so a snapshot diff reads as a list of changed protections. */
function formatSnapshot<T>(snapshot: SnapshotDocument<T>): string {
  const operations = Object.entries(snapshot.operations).map(([key, policy]) => {
    const fields = Object.entries(policy as Record<string, unknown>).map(
      ([field, value]) => `      ${JSON.stringify(field)}: ${JSON.stringify(value)}`,
    );
    return `    ${JSON.stringify(key)}: {\n${fields.join(",\n")}\n    }`;
  });
  return `{\n  "count": ${snapshot.count},\n  "operations": {\n${operations.join(",\n")}\n  }\n}\n`;
}

export function compareOrUpdateSnapshot<T>(
  snapshotUrl: URL,
  actual: SnapshotDocument<T>,
  updateCommand: string,
): void {
  if (process.env.UPDATE_ROUTE_POLICY === "1") {
    writeFileSync(snapshotUrl, formatSnapshot(actual), "utf8");
    return;
  }
  let expectedRaw: string;
  try {
    expectedRaw = readFileSync(snapshotUrl, "utf8");
  } catch {
    throw new Error(
      `Missing route policy snapshot at ${snapshotUrl.pathname}. Run:\n  ${updateCommand}`,
    );
  }
  const expected = JSON.parse(expectedRaw) as SnapshotDocument<T>;
  const diffs: string[] = [];

  if (expected.count !== actual.count) {
    diffs.push(`count: expected ${expected.count}, got ${actual.count}`);
  }

  const allKeys = new Set([...Object.keys(expected.operations), ...Object.keys(actual.operations)]);
  for (const key of [...allKeys].sort()) {
    const exp = expected.operations[key];
    const act = actual.operations[key];
    if (!exp) {
      diffs.push(`+ ADDED ${key}`);
      continue;
    }
    if (!act) {
      diffs.push(`- REMOVED ${key}`);
      continue;
    }
    const expRecord = exp as Record<string, unknown>;
    const actRecord = act as Record<string, unknown>;
    const fieldDiffs: string[] = [];
    for (const field of new Set([...Object.keys(expRecord), ...Object.keys(actRecord)])) {
      const eVal = JSON.stringify(expRecord[field]);
      const aVal = JSON.stringify(actRecord[field]);
      if (eVal !== aVal) {
        fieldDiffs.push(`    ${field}:\n      expected: ${eVal}\n      actual:   ${aVal}`);
      }
    }
    if (fieldDiffs.length > 0) {
      diffs.push(`~ CHANGED ${key}:\n${fieldDiffs.join("\n")}`);
    }
  }

  if (diffs.length > 0) {
    throw new Error(
      `Route policy snapshot mismatch (${diffs.length} difference(s)):\n\n${diffs.slice(0, 30).join("\n")}${diffs.length > 30 ? `\n... and ${diffs.length - 30} more` : ""}\n\nTo update the snapshot intentionally, run:\n  ${updateCommand}`,
    );
  }
}
