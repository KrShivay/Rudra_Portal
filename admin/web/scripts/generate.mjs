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
    (operation.path.startsWith("/admin/") || operation.path.startsWith("/kyc/cases/v1/")) &&
    ![
      "/admin/credit/v1/slips/view",
      "/kyc/cases/v1/reviews/{reviewId}/documents/{documentId}",
      "/kyc/cases/v1/reports/export",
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
