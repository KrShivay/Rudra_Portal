import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { generateEndpoints } from "@rtk-query/codegen-openapi";
import { format, resolveConfig } from "prettier";

const schema = new URL("../../../contracts/admin-api/openapi.json", import.meta.url);
const output = new URL("../src/api/generated-api.ts", import.meta.url);
const source = await generateEndpoints({
  schemaFile: fileURLToPath(schema),
  apiFile: "./base-api",
  apiImport: "emptyApi",
  exportName: "api",
  // Binary content is fetched outside the JSON client.
  filterEndpoints: (_name, operation) =>
    (operation.path.startsWith("/v1/") ||
      operation.path.startsWith("/admin/i18n/v1/") ||
      operation.path.startsWith("/admin/sdk-config/v1/") ||
      operation.path.startsWith("/admin/roles/v1/") ||
      operation.path.startsWith("/admin/attendance/v1/")) &&
    ![
      "/v1/credit/slips/view",
      "/v1/kyc/reviews/{reviewId}/documents/{documentId}",
      "/v1/kyc/reports/export",
    ].includes(operation.path),
  endpointOverrides: [
    {
      pattern: /.*/,
      parameterFilter: (name, parameter) =>
        !(parameter.in === "header" && name.toLowerCase() === "x-requested-with"),
    },
  ],
  encodePathParams: true,
  hooks: true,
});
const generated = await format(
  "// Generated from contracts/admin-api/openapi.json. Do not edit.\n" + source,
  { ...(await resolveConfig(fileURLToPath(output))), parser: "typescript" },
);
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8").catch(() => "")) !== generated) {
    console.error("Admin API client is stale. Run pnpm --filter @rd/admin-web generate.");
    process.exitCode = 1;
  }
} else await writeFile(output, generated);
