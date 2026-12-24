import { readFileSync, writeFileSync } from "node:fs";
import type { RouteOptions } from "fastify";
import type { OpenAPIV3 } from "openapi-types";

interface ObservedOutcome {
  rejected: boolean;
  status: number;
  code: string | null;
}

interface TokenRefusal {
  refused: boolean;
  status: number;
  code: string | null;
}

export interface BffRoutePolicy {
  operationId: string;
  method: string;
  noCredentials: ObservedOutcome;
  missingGeo: ObservedOutcome;
  mockGeo: ObservedOutcome;
  tokenKindsRefused: {
    cookie: TokenRefusal;
    appBearer: TokenRefusal;
    sdkBearer: TokenRefusal;
    applicantBearer: TokenRefusal;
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
  rateLimit: false | "global" | { max: number | null; timeWindow: number | string | null };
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
  "HEAD /healthz": "healthz",
  "GET /readyz": "readyz",
  "HEAD /readyz": "readyz",
  "GET /metrics": "metrics",
  "HEAD /metrics": "metrics",
  "GET /_sim/onboarding/hosted/:kind/:attemptId": "simHostedOnboarding",
  "HEAD /_sim/onboarding/hosted/:kind/:attemptId": "simHostedOnboarding",
  "POST /_sim/onboarding/hosted/:kind/:attemptId": "simHostedOnboarding",
};

export function resolveOperationId(method: string, route: RouteOptions): string {
  const opId = (route.schema as { operationId?: string } | undefined)?.operationId;
  if (opId) return opId;
  const key = `${method} ${route.url}`;
  const mapped = UNNAMED_OPERATIONS[key];
  if (!mapped) {
    throw new Error(
      `Route ${key} has no schema.operationId and no entry in UNNAMED_OPERATIONS. Add an operationId or register a stable name in bff/spec/route-policy-helper.ts.`,
    );
  }
  return mapped;
}

export function materializeUrl(routeUrl: string): string {
  if (routeUrl === "*") return "/";
  let idx = 0;
  return routeUrl
    .replace(/:([A-Za-z0-9_]+)/g, (_m, name: string) => {
      if (name === "kind") return "wallet";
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
): false | "global" | { max: number | null; timeWindow: number | string | null } {
  if (rateLimit === false) return false;
  if (!rateLimit || typeof rateLimit !== "object") return "global";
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
): BffRoutePolicy["openapi"] {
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
