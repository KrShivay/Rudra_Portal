import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateAudit, workspaceImporters } from "./lib/audit-gate.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
try {
  const importers = workspaceImporters(root);
  const allowlist = JSON.parse(
    readFileSync(resolve(root, "security/audit-allowlist.json"), "utf8"),
  );
  evaluateAudit({}, allowlist);
  const result = spawnSync(
    "pnpm",
    ["audit", "--prod", "--json", "--fetch-retries=0", "--fetch-timeout=10000"],
    { cwd: root, encoding: "utf8" },
  );
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw new Error(
      `Audit failed without a valid report: ${result.stderr || result.error || result.stdout}`,
    );
  }
  if (report.error) {
    const message = String(report.error.message || report.error.code || "unknown error");
    if (/fetch failed|network|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|socket|registry/i.test(message)) {
      console.error(`advisory source unreachable: ${message}`);
      process.exitCode = 2;
    } else throw new Error(`Audit failed: ${message}`);
  } else {
    if (result.error || result.status === null || result.status > 1)
      throw new Error(`Audit command failed: ${result.stderr || result.error || result.status}`);
    const rows = evaluateAudit(report.advisories, allowlist, undefined, importers);
    console.log("SEVERITY\tPACKAGE\tADVISORY\tSTATUS");
    for (const row of rows)
      console.log(`${row.severity}\t${row.package}\t${row.id}\t${row.status}`);
    console.log(
      `${rows.length} high/critical advisories; ${rows.filter((row) => row.status === "FAIL").length} unallowed`,
    );
    if (rows.some((row) => row.status === "FAIL")) process.exitCode = 1;
  }
} catch (error) {
  console.error(`Audit gate: ${error.message}`);
  process.exitCode = 1;
}
