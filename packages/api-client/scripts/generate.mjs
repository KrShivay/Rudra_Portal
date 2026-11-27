import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateEndpoints } from "@rtk-query/codegen-openapi";
import { format } from "prettier";
const root = new URL("../", import.meta.url);
const schemaUrl = new URL("../../contracts/bff-api/openapi.json", root);
const source = JSON.parse(await readFile(schemaUrl, "utf8"));
// The BFF contract shares schemas through "#/components/schemas/*" refs. The
// client is generated from an inlined copy so its shape does not depend on them.
function resolveRefs(node, seen = []) {
  if (Array.isArray(node)) return node.map((item) => resolveRefs(item, seen));
  if (!node || typeof node !== "object") return node;
  if (typeof node.$ref === "string") {
    const name = node.$ref.replace(/^#\/components\/schemas\//, "");
    const target = source.components?.schemas?.[name];
    if (name === node.$ref || !target) throw new Error("Unresolvable $ref " + node.$ref);
    if (seen.includes(name)) throw new Error("Recursive $ref " + name);
    const siblings = { ...node };
    delete siblings.$ref;
    return { ...resolveRefs(target, [...seen, name]), ...resolveRefs(siblings, seen) };
  }
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [key, resolveRefs(value, seen)]),
  );
}
const { components, ...rest } = source;
const schema = resolveRefs(rest);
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
    !["/v1/downloads/{id}/file", "/v1/me/profile/iibf/file", "/v1/reports/export"].includes(
      operation.path,
    ),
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
    },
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
