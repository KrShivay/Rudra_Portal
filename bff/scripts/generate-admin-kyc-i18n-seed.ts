import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");

export function flattenPlainStrings(
  node: unknown,
  prefix: string,
  out: Record<string, string> = {},
): Record<string, string> {
  if (!node || typeof node !== "object") return out;
  for (const [key, value] of Object.entries(node)) {
    const nextKey = `${prefix}.${key}`;
    if (typeof value === "string") {
      out[nextKey] = value;
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      flattenPlainStrings(value, nextKey, out);
    }
  }
  return out;
}

function assertKeyParity(name: string, en: Record<string, string>, hi: Record<string, string>) {
  const enKeys = Object.keys(en).sort();
  const hiKeys = Object.keys(hi).sort();
  if (JSON.stringify(enKeys) !== JSON.stringify(hiKeys)) {
    const missingInHi = enKeys.filter((k) => !(k in hi));
    const extraInHi = hiKeys.filter((k) => !(k in en));
    throw new Error(
      `${name} EN/HI key mismatch. Missing in HI: ${missingInHi.join(", ")}; extra in HI: ${extraInHi.join(", ")}`,
    );
  }
  return {
    en: Object.fromEntries(enKeys.map((k) => [k, en[k]!])),
    hi: Object.fromEntries(hiKeys.map((k) => [k, hi[k]!])),
  };
}

export async function buildAdminKycSeedFromCatalogues(): Promise<{
  admin: { en: Record<string, string>; hi: Record<string, string> };
  kyc: { en: Record<string, string>; hi: Record<string, string> };
}> {
  const adminMessagesMod = (await import(
    pathToFileURL(resolve(root, "admin/web/src/messages.ts")).href
  )) as {
    authSettingsMessages: { en: Record<string, unknown>; hi: Record<string, unknown> };
    securitySettingsMessages: { en: Record<string, unknown>; hi: Record<string, unknown> };
    complaintMessages: { en: Record<string, unknown>; hi: Record<string, unknown> };
    messages: Record<string, unknown>;
    salesNavigationHindi: Record<string, unknown>;
  };
  const salesMod = (await import(
    pathToFileURL(resolve(root, "admin/web/src/sales/messages.ts")).href
  )) as { salesMessages: Record<string, unknown>; salesHindi: Record<string, unknown> };
  const attendanceMod = (await import(
    pathToFileURL(resolve(root, "admin/web/src/attendance/messages.ts")).href
  )) as {
    attendanceMessages: { en: Record<string, unknown>; hi: Record<string, unknown> };
  };
  const rolesMod = (await import(
    pathToFileURL(resolve(root, "admin/web/src/roles/messages.ts")).href
  )) as {
    rolesMessages: { en: Record<string, unknown>; hi: Record<string, unknown> };
  };
  const sdkConfigMod = (await import(
    pathToFileURL(resolve(root, "admin/web/src/sdk-config/messages.ts")).href
  )) as {
    sdkConfigMessages: { en: Record<string, unknown>; hi: Record<string, unknown> };
  };
  const { statusLabel } = (await import(
    pathToFileURL(resolve(root, "packages/ui/src/StatusBadge.tsx")).href
  )) as { statusLabel: (status?: string | null) => string };
  const kycMessagesPath = resolve(root, "kyc/web/src/messages.ts");
  const kycSource = ts.createSourceFile(
    kycMessagesPath,
    readFileSync(kycMessagesPath, "utf8"),
    ts.ScriptTarget.ES2022,
    true,
  );
  const kycMessagesObj: Record<string, string> = {};
  const kycStatusesObj: Record<string, string> = {};
  function extractKycObject(node: ts.Node): void {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      (node.name.text === "messages" || node.name.text === "statuses") &&
      node.initializer
    ) {
      const target = node.name.text === "messages" ? kycMessagesObj : kycStatusesObj;
      const expr = ts.isAsExpression(node.initializer)
        ? node.initializer.expression
        : node.initializer;
      if (ts.isObjectLiteralExpression(expr)) {
        for (const prop of expr.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          const key =
            ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)
              ? prop.name.text
              : undefined;
          if (!key) continue;
          if (ts.isStringLiteral(prop.initializer)) {
            target[key] = prop.initializer.text;
          } else if (
            ts.isCallExpression(prop.initializer) &&
            ts.isIdentifier(prop.initializer.expression) &&
            prop.initializer.expression.text === "statusLabel" &&
            prop.initializer.arguments[0] &&
            ts.isStringLiteral(prop.initializer.arguments[0])
          ) {
            target[key] = statusLabel(prop.initializer.arguments[0].text);
          }
        }
      }
    }
    ts.forEachChild(node, extractKycObject);
  }
  extractKycObject(kycSource);
  const { ADMIN_MESSAGES_HI, KYC_MESSAGES_HI, KYC_STATUSES_HI } = await import("./admin-kyc-hi.js");

  const adminEn: Record<string, string> = {};
  const adminHi: Record<string, string> = {};

  for (const [prefix, bundle] of [
    ["admin.authSettings", adminMessagesMod.authSettingsMessages],
    ["admin.securitySettings", adminMessagesMod.securitySettingsMessages],
    ["admin.complaint", adminMessagesMod.complaintMessages],
    ["admin.attendance", attendanceMod.attendanceMessages],
    ["admin.roles", rolesMod.rolesMessages],
    ["admin.sdkConfig", sdkConfigMod.sdkConfigMessages],
    ["admin.sales", { en: salesMod.salesMessages, hi: salesMod.salesHindi }],
  ] as const) {
    flattenPlainStrings(bundle.en, prefix, adminEn);
    flattenPlainStrings(bundle.hi, prefix, adminHi);
  }
  flattenPlainStrings(adminMessagesMod.messages, "admin.messages", adminEn);
  flattenPlainStrings(ADMIN_MESSAGES_HI, "admin.messages", adminHi);
  flattenPlainStrings(adminMessagesMod.salesNavigationHindi, "admin.messages", adminHi);

  const kycEn: Record<string, string> = {};
  const kycHi: Record<string, string> = {};
  flattenPlainStrings(kycMessagesObj, "kyc.messages", kycEn);
  flattenPlainStrings(kycStatusesObj, "kyc.statuses", kycEn);
  flattenPlainStrings(KYC_MESSAGES_HI, "kyc.messages", kycHi);
  flattenPlainStrings(KYC_STATUSES_HI, "kyc.statuses", kycHi);

  return {
    admin: assertKeyParity("Admin seed", adminEn, adminHi),
    kyc: assertKeyParity("KYC seed", kycEn, kycHi),
  };
}

async function main() {
  const { admin, kyc } = await buildAdminKycSeedFromCatalogues();
  const outPath = resolve(root, "bff/src/modules/sdk/i18n/admin-kyc-seed.ts");
  const content = [
    "// Generated by bff/scripts/generate-admin-kyc-i18n-seed.ts from bundled admin/kyc catalogues.",
    "// Verified by bff/spec/admin-kyc-i18n-seed.spec.ts.",
    "",
    `export const ADMIN_SEED_EN: Record<string, string> = ${JSON.stringify(admin.en, null, 2)};`,
    "",
    `export const ADMIN_SEED_HI: Record<string, string> = ${JSON.stringify(admin.hi, null, 2)};`,
    "",
    `export const KYC_SEED_EN: Record<string, string> = ${JSON.stringify(kyc.en, null, 2)};`,
    "",
    `export const KYC_SEED_HI: Record<string, string> = ${JSON.stringify(kyc.hi, null, 2)};`,
    "",
  ].join("\n");
  writeFileSync(outPath, content, "utf8");
  console.log(
    `Generated ${outPath} (admin: ${Object.keys(admin.en).length} keys, kyc: ${Object.keys(kyc.en).length} keys)`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
