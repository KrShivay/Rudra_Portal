import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateEndpoints } from "@rtk-query/codegen-openapi";
import { format } from "prettier";
const root = new URL("../", import.meta.url);
const schemaUrl = new URL("../../contracts/bff-api/openapi.json", root);
const source = JSON.parse(await readFile(schemaUrl, "utf8"));
// The client is generated from an inlined copy of the BFF contract.
function resolveRefs(node, seen = []) {
  if (Array.isArray(node)) return node.map((item) => resolveRefs(item, seen));
  if (!node || typeof node !== "object") return node;
  if (typeof node.$ref === "string") {
    const [, collection, name] = /^#\/components\/([^/]+)\/([^/]+)$/.exec(node.$ref) ?? [];
    const target = source.components?.[collection]?.[name];
    if (!target) throw new Error("Unresolvable $ref " + node.$ref);
    if (seen.includes(node.$ref)) throw new Error("Recursive $ref " + node.$ref);
    const siblings = { ...node };
    delete siblings.$ref;
    return { ...resolveRefs(target, [...seen, node.$ref]), ...resolveRefs(siblings, seen) };
  }
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [key, resolveRefs(value, seen)]),
  );
}
const { components, ...rest } = source;
// The web client excludes the native SDK, agent app, and partner (S2S) routes.
const isNativeOnlyPath = (path) =>
  (path.startsWith("/sdk/") && !path.startsWith("/sdk/onboarding/v1/")) ||
  path.startsWith("/partner/") ||
  path.startsWith("/app/");
const schema = resolveRefs(rest);
// Language and device location are negotiated via HTTP headers in base-api.
const portalParameters = (name) => name !== "Accept-Language" && name !== "X-Geo";
const workDir = await mkdtemp(join(tmpdir(), "rd-openapi-"));
const resolvedFile = join(workDir, "openapi.json");
await writeFile(
  resolvedFile,
  JSON.stringify({ ...schema, components: { ...components, schemas: {} } }),
);
const api = await generateEndpoints({
  schemaFile: resolvedFile,
  apiFile: "./base-api",
  apiImport: "emptyApi",
  exportName: "api",
  hooks: true,
  // File responses are read by a thunk so binary data stays out of Redux.
  filterEndpoints: (_name, operation) =>
    !isNativeOnlyPath(operation.path) &&
    ![
      "/portal/downloads/v1/{id}/file",
      "/portal/profile/v1/me/profile/iibf/file",
      "/portal/reports/v1/reports/export",
    ].includes(operation.path),
  endpointOverrides: [
    {
      pattern: [
        "lookupRechargeNumber",
        "getDmtSender",
        "listDmtBeneficiaries",
        "listInsuranceRenewals",
        "listNetworkMembers",
      ],
      type: "query",
      parameterFilter: portalParameters,
    },
    { pattern: () => true, parameterFilter: portalParameters },
  ],
});
function sample(schema) {
  if (schema.enum) return schema.enum[0];
  if (schema.type === "object")
    return Object.fromEntries(
      Object.entries(schema.properties ?? {}).map(([key, value]) => [key, sample(value)]),
    );
  if (schema.type === "array") return [];
  if (schema.type === "boolean") return false;
  if (["integer", "number"].includes(schema.type)) return 0;
  return "";
}
const handlers = [];
for (const [path, methods] of Object.entries(schema.paths)) {
  if (isNativeOnlyPath(path)) continue;
  for (const [method, operation] of Object.entries(methods)) {
    const response = Object.entries(operation.responses).find(([status]) => /^2\d\d$/.test(status));
    if (!response || !["get", "post", "put", "patch", "delete"].includes(method)) continue;
    const [status, body] = response;
    const json = body.content?.["application/json"];
    if (!json) continue;
    const value = sample(json.schema);
    handlers.push(
      `http.${method}(baseUrl.replace(/\\/$/, "") + ${JSON.stringify(path)}, () => HttpResponse.json(${JSON.stringify(value)}, {status: ${status}}))`,
    );
  }
}
const outputs = {
  "src/generated-api.ts": "// Generated from contracts/bff-api/openapi.json. Do not edit.\n" + api,
  "src/generated-handlers.ts": `// Generated from contracts/bff-api/openapi.json. Do not edit.\nimport {http, HttpResponse} from "msw";\nexport const createHandlers = (baseUrl: string) => [${handlers.join(",\n")}];\n`,
};
let stale = false;
for (const [file, source] of Object.entries(outputs)) {
  const generated = await format(source, { parser: "typescript" });
  const url = new URL(file, root);
  if (process.argv.includes("--check")) {
    const existing = await readFile(url, "utf8").catch(() => "");
    if (existing !== generated) {
      console.error(file + " is stale; run pnpm api:generate");
      stale = true;
    }
  } else await writeFile(url, generated);
}
await rm(workDir, { recursive: true, force: true });
if (stale) process.exitCode = 1;
