// Builds the active-scan plan for the surfaces that the portal, staff and Sales runs leave out:
// agent app, field app, partner SDK, onboarding and KYC. The contract is cut down to reads and
// the read-like writes below, so no other write is ever known to ZAP.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const contract = (name) =>
  JSON.parse(readFileSync(resolve(root, `contracts/${name}/openapi.json`), "utf8"));

const onboarding = "/sdk/onboarding/v1/";
export const surfaces = {
  app: {
    host: "api",
    includes: (path) => path.startsWith("/app/"),
    probe: "/app/auth/v1/session",
    // Lookups, quotes and support tickets of the fixture agent.
    writes: [
      "/app/bbps/v1/bills/fetch",
      "/app/bbps/v1/payments/quote",
      "/app/devices/v1/dispatch-recipients/lookup",
      "/app/dmt/v1/senders/lookup",
      "/app/downloads/v1/{id}/file",
      "/app/network/v1/lookup",
      "/app/pg/v1/quote",
      "/app/recharge/v1/dth/customer-info",
      "/app/recharge/v1/lookup",
      "/app/support/v1/tickets",
      "/app/support/v1/tickets/{id}/remarks",
      "/app/upi/v1/quote",
    ],
  },
  field: {
    host: "api",
    includes: (path) => path.startsWith("/field/"),
    probe: "/field/me/v1/",
    writes: [
      "/field/joiners/v1/search",
      "/field/leads/v1/search",
      "/field/overdue/v1/search",
      "/field/reports/v1/{id}/download",
      "/field/reports/v1/{id}/lookup",
      "/field/reports/v1/{id}/run",
    ],
  },
  // Partner routes use a client secret or a body signature, so the scan sees them signed out.
  sdk: {
    host: "api",
    includes: (path) =>
      (path.startsWith("/sdk/") && !path.startsWith(onboarding)) || path.startsWith("/partner/"),
    probe: "/sdk/config/v1/journeys",
    writes: ["/partner/sdk/v1/sessions", "/partner/sms/v1/inbound"],
  },
  onboarding: {
    host: "api",
    includes: (path) => path.startsWith(onboarding),
    probe: "/sdk/onboarding/v1/application",
    writes: ["/sdk/onboarding/v1/application/sections/{section}"],
  },
  kyc: {
    host: "admin-api",
    includes: (path) => path.startsWith("/kyc/"),
    probe: "/kyc/cases/v1/officers",
    writes: ["/kyc/cases/v1/profile/lookup", "/kyc/cases/v1/reports"],
  },
};

const writeMethods = ["post", "put", "patch", "delete"];

export function scannedContract(target) {
  const { host, includes, writes } = surfaces[target];
  const spec = contract(host === "api" ? "bff-api" : "admin-api");
  spec.paths = Object.fromEntries(
    Object.entries(spec.paths)
      .filter(([path]) => includes(path))
      .map(([path, item]) => [
        path,
        Object.fromEntries(
          Object.entries(item).filter(
            ([method]) => !writeMethods.includes(method) || writes.includes(path),
          ),
        ),
      ])
      .filter(([, item]) => ["get", ...writeMethods].some((method) => method in item)),
  );
  return spec;
}

export function buildPlan(target, port) {
  const { host, probe } = surfaces[target];
  const origin = `https://${host}.v2.localhost:${port}`;
  const signedIn = (name) => ({
    type: "requestor",
    name,
    requests: [{ url: `${origin}${probe}`, method: "GET", responseCode: 200 }],
  });
  const report = (template, reportFile) => ({
    type: "report",
    parameters: {
      template,
      reportDir: "/zap/wrk",
      reportFile,
      reportTitle: `Rudra local signed-in scan: ${target}`,
    },
  });
  return {
    env: {
      contexts: [
        {
          name: target,
          urls: [`${origin}/`],
          includePaths: [`${origin.replaceAll(".", "\\.")}/.*`],
        },
      ],
      parameters: {
        failOnError: true,
        failOnWarning: false,
        continueOnFailure: false,
        progressToStdout: true,
      },
    },
    jobs: [
      { type: "passiveScan-config", parameters: { scanOnlyInScope: false } },
      // Anonymous import first, as in api-active.yaml; the script signs in every later request.
      {
        type: "openapi",
        parameters: { apiFile: "/zap/plans/openapi.json", targetUrl: origin, context: target },
      },
      {
        type: "script",
        parameters: {
          action: "add",
          type: "httpsender",
          engine: "ECMAScript : Graal.js",
          name: "rudra-x-geo",
          file: "/zap/scripts/x-geo-sender.js",
        },
      },
      signedIn("signed-in-before"),
      {
        type: "activeScan",
        name: `active-${target}`,
        parameters: {
          context: target,
          threadPerHost: 2,
          delayInMs: 100,
          maxRuleDurationInMins: 10,
          maxScanDurationInMins: 60,
          handleAntiCSRFTokens: false,
          addQueryParam: false,
        },
        policyDefinition: {
          defaultStrength: "low",
          defaultThreshold: "medium",
          // Timing checks for databases this stack does not use.
          rules: [40019, 40020, 40021, 40027].map((id) => ({ id, threshold: "off" })),
        },
      },
      signedIn("signed-in-after"),
      { type: "passiveScan-wait", parameters: { maxDuration: 5 } },
      report("traditional-html", "active.html"),
      report("traditional-json", "active.json"),
      report("sarif-json", "active.sarif.json"),
    ],
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [target, port, out] = process.argv.slice(2);
  if (!Object.hasOwn(surfaces, target) || !/^\d+$/.test(port ?? "") || !out)
    throw new Error("Usage: surface-plan.mjs app|field|sdk|onboarding|kyc <port> <directory>");
  mkdirSync(out, { recursive: true, mode: 0o700 });
  // JSON is valid YAML.
  writeFileSync(resolve(out, "api-active.yaml"), JSON.stringify(buildPlan(target, port), null, 2));
  writeFileSync(resolve(out, "openapi.json"), JSON.stringify(scannedContract(target)));
}
