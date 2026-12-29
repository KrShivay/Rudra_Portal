#!/usr/bin/env node
// Copies the Java Core handover pack into a standalone folder (and zip) to share
// outside the repo. Usage: pnpm core:handover [outDir]
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";

import "../docs/core-handover/generate.mjs";

const root = resolve(import.meta.dirname, "..");
const openapi = JSON.parse(readFileSync(join(root, "contracts/core-api/openapi.json"), "utf8"));
const version = openapi.info.version;
const outDir = resolve(
  process.argv[2] ?? join(homedir(), "Documents/ai-work/Rudra/handover", `java-core-${version}`),
);

// Repo paths copied as is, so relative links between them keep working.
const files = [
  "contracts/core-api/openapi.json",
  "docs/CORE_CONTRACT.md",
  "docs/ONBOARDING_FLOW.md",
  ...readdirSync(join(root, "docs/core-handover"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `docs/core-handover/${name}`),
  "bff/src/core/contract/schemas.ts",
  "bff/src/core/contract/simulator-control.ts",
  "bff/src/core/http-client.ts",
  "deploy/sandbox/README.md",
];

// Links to repo-only files become plain text.
const repoOnly = new Map([
  ["V2_PLAN.md", "portal team plan, not included"],
  ["bff/README.md", "in the portal repo"],
  ["bff/spec/core-contract.spec.ts", "in the portal repo"],
  ["docs/KYC_ONBOARDING.md", "portal team doc, not included"],
]);

rmSync(outDir, { recursive: true, force: true });
for (const file of files) {
  const target = join(outDir, file);
  mkdirSync(dirname(target), { recursive: true });
  if (!file.endsWith(".md")) {
    cpSync(join(root, file), target);
    continue;
  }
  const text = readFileSync(join(root, file), "utf8").replace(
    /\[([^\]]+)\]\(([^)#\s]+)(#[^)]*)?\)/g,
    (link, label, href) => {
      if (/^[a-z]+:/i.test(href)) return link;
      const repoPath = relative(root, resolve(root, dirname(file), href));
      if (files.includes(repoPath)) return link;
      const note = repoOnly.get(repoPath);
      if (!note) throw new Error(`${file}: link to ${href} is not in the export; add it`);
      return `${label} (${note})`;
    },
  );
  writeFileSync(target, text);
}

writeFileSync(
  join(outDir, "START_HERE.md"),
  `# Java Core contract — ${version}

This folder is everything the Java Core team needs to build Core against the portal's
Node BFF: every endpoint, request and response body, status codes, error codes, examples
and the test triggers.

Read in this order:

1. [Handover overview](docs/core-handover/README.md) — connection (mTLS, headers,
   idempotency), errors, timeouts, the full operation list and open questions.
2. [Core contract guide](docs/CORE_CONTRACT.md) — business rules per service:
   transaction states, credit, recharge, BBPS, money transfer, settlement, AePS,
   change feed, refunds and commission, KYC and onboarding. Ends with the
   [Open questions for Java](docs/CORE_CONTRACT.md#open-questions-for-java) that need answers before the contract is final.
3. One page per service in [docs/core-handover/](docs/core-handover/README.md#operations) —
   for each operation: request fields, example request and response payloads, and how
   to produce each documented status.
4. [openapi.json](contracts/core-api/openapi.json) — the machine-readable contract
   (OpenAPI 3). Import it into your tooling or generate server stubs from it.

Reference (source of truth for exact shapes, TypeScript/Zod):

- [bff/src/core/contract/schemas.ts](bff/src/core/contract/schemas.ts) — the schemas the
  BFF validates Core responses against.
- [bff/src/core/http-client.ts](bff/src/core/http-client.ts) — how the BFF calls Core
  (headers, timeouts, retries).
- [bff/src/core/contract/simulator-control.ts](bff/src/core/contract/simulator-control.ts) —
  amount triggers the sandbox should honour for testing.
- [deploy/sandbox/README.md](deploy/sandbox/README.md) — the sandbox kit that runs the
  portal against a Java Core URL (needs the portal repo).

Contract tests: the portal team runs \`pnpm core:conformance\` against your sandbox URL
(see "Contract test" in the handover overview).
`,
);

// Use the contract timestamp and omit directory metadata so repeat exports match.
const contractTime = statSync(join(root, "contracts/core-api/openapi.json")).mtime;
for (const file of [...files, "START_HERE.md"])
  utimesSync(join(outDir, file), contractTime, contractTime);

const zip = `${outDir}.zip`;
if (existsSync(zip)) rmSync(zip);
execFileSync("zip", ["-qrDX", basename(zip), basename(outDir)], { cwd: dirname(outDir) });
console.log(`Wrote ${outDir}\nWrote ${zip}`);
