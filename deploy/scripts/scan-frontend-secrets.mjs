// Fails a frontend release that contains secret-looking material. Browser bundles are public:
// anything secret must stay in the BFF/admin-api environment (SOPS) and never reach dist/.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const secretPatterns = {
  "private key": /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  "Google API key": /AIza[0-9A-Za-z_-]{35}/,
  "AWS access key": /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  "payment provider secret key": /\b[rs]k_(?:live|test)_[0-9A-Za-z]{16,}/,
  "GitHub token": /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  "Slack token": /\bxox[abposr]-[A-Za-z0-9-]{10,}/,
  "server setting name":
    /\b(?:DATA_KEY_V\d|IDENTITY_PEPPER_V\d|SESSION_PEPPER|CORE_TLS_KEY|DATABASE_URL|REDIS_URL)\b/,
};

const scanned = /\.(?:m?js|cjs|html|json|css|map|txt|svg)$/;

function* files(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (scanned.test(entry)) yield path;
  }
}

// Returns "<kind> in <file>" findings; never the matched value.
export function findSecrets(directory) {
  const findings = [];
  for (const path of files(directory)) {
    const text = readFileSync(path, "utf8");
    for (const [kind, pattern] of Object.entries(secretPatterns))
      if (pattern.test(text)) findings.push(`${kind} in ${relative(directory, path)}`);
  }
  return findings;
}

export function assertNoSecrets(directory) {
  const findings = findSecrets(directory);
  if (findings.length)
    throw new Error(`Frontend release contains possible secrets: ${findings.join("; ")}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const directory of process.argv.slice(2)) assertNoSecrets(directory);
