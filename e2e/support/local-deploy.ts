import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { parseEnv, promisify } from "node:util";

const exec = promisify(execFile);
export const localRoot = () => process.env.LOCAL_ROOT || resolve(homedir(), ".rudra-local");

export const adminOrigin = () =>
  process.env.ADMIN_ORIGIN ||
  `https://${process.env.ADMIN_DOMAIN || "admin.v2.localhost"}:${process.env.HTTPS_PORT || 8443}`;
export const kycOrigin = () =>
  process.env.KYC_ORIGIN ||
  `https://${process.env.KYC_DOMAIN || "kyc.v2.localhost"}:${process.env.HTTPS_PORT || 8443}`;
export const adminApiOrigin = () =>
  process.env.ADMIN_API_ORIGIN ||
  `https://${process.env.ADMIN_API_DOMAIN || "admin-api.v2.localhost"}:${process.env.HTTPS_PORT || 8443}`;
export const salesOrigin = () =>
  process.env.SALES_ORIGIN ||
  `https://${process.env.SALES_DOMAIN || "sales.v2.localhost"}:${process.env.HTTPS_PORT || 8443}`;

// Decrypt in memory; do not expose sops output or errors in test logs.
export async function localSecrets(name: "local.env.enc" | "fixtures.env.enc") {
  const secrets = resolve(localRoot(), "secrets");
  try {
    const result = await exec(
      "sops",
      [
        "--config",
        resolve(secrets, ".sops.yaml"),
        "--decrypt",
        "--input-type",
        "dotenv",
        "--output-type",
        "dotenv",
        resolve(secrets, name),
      ],
      {
        env: { ...process.env, SOPS_AGE_KEY_FILE: resolve(secrets, "age.key") },
        timeout: 15_000,
      },
    );
    return parseEnv(result.stdout);
  } catch {
    throw new Error(`Unable to decrypt ${name} for local deployment`);
  }
}
