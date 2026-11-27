import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

export function deployablePaths(root) {
  return [
    "bff",
    "admin/api",
    "admin/web",
    "kyc/web",
    ...readdirSync(resolve(root, "apps"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `apps/${entry.name}`),
  ];
}

export function workspaceImporters(root) {
  const deployables = deployablePaths(root);
  const paths = [
    ...deployables,
    ...readdirSync(resolve(root, "packages"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `packages/${entry.name}`),
  ];
  const packages = new Map();
  for (const path of paths) {
    const manifest = JSON.parse(readFileSync(resolve(root, path, "package.json"), "utf8"));
    if (!manifest.name || packages.has(manifest.name))
      throw new Error(`Invalid or duplicate workspace package name: ${path}`);
    packages.set(manifest.name, { path, manifest });
  }
  const byPath = new Map([...packages.values()].map((pkg) => [pkg.path, pkg]));
  const deployed = new Set();
  const pending = [...deployables];
  while (pending.length) {
    const path = pending.pop();
    if (deployed.has(path)) continue;
    deployed.add(path);
    for (const [name, version] of Object.entries(byPath.get(path).manifest.dependencies ?? {})) {
      if (typeof version !== "string" || !version.startsWith("workspace:")) continue;
      const dependency = packages.get(name);
      if (!dependency) throw new Error(`Unknown workspace dependency: ${name} in ${path}`);
      pending.push(dependency.path);
    }
  }
  const id = (path) => path.replaceAll("/", "__");
  return {
    deployed: new Set([...deployed].map(id)),
    tooling: new Set(paths.filter((path) => !deployed.has(path)).map(id)),
  };
}

export function evaluateAudit(
  advisories,
  allowlist,
  today = new Date().toISOString().slice(0, 10),
  importers = { deployed: new Set(), tooling: new Set() },
) {
  if (!Array.isArray(allowlist)) throw new Error("Allowlist must be an array");
  for (const entry of allowlist) {
    const validDate =
      typeof entry?.expires === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(entry.expires) &&
      !Number.isNaN(Date.parse(`${entry.expires}T00:00:00Z`)) &&
      new Date(`${entry.expires}T00:00:00Z`).toISOString().slice(0, 10) === entry.expires;
    if (
      (!entry?.id && !entry?.ghsa) ||
      typeof entry.package !== "string" ||
      !entry.package.trim() ||
      typeof entry.reason !== "string" ||
      !entry.reason.trim() ||
      !validDate
    )
      throw new Error("Invalid audit allowlist entry");
    if (entry.expires < today)
      throw new Error(
        `Expired audit allowlist entry: ${entry.package} (${entry.id ?? entry.ghsa})`,
      );
  }
  if (!advisories || typeof advisories !== "object" || Array.isArray(advisories))
    throw new Error("Invalid audit advisories");
  return Object.values(advisories)
    .filter((a) => ["high", "critical"].includes(a.severity?.toLowerCase()))
    .map((a) => {
      if (!a.module_name || (!a.id && !a.github_advisory_id))
        throw new Error("Invalid high/critical advisory");
      const allowed = allowlist.some(
        (entry) =>
          entry.package === a.module_name &&
          ((entry.id != null && String(entry.id) === String(a.id)) ||
            (entry.ghsa && entry.ghsa === a.github_advisory_id)),
      );
      const paths = a.findings?.flatMap((finding) => finding.paths ?? []) ?? [];
      const nonDeployed =
        Array.isArray(a.findings) &&
        a.findings.length > 0 &&
        a.findings.every((finding) => Array.isArray(finding.paths) && finding.paths.length > 0) &&
        paths.every(
          (path) =>
            typeof path === "string" &&
            !importers.deployed.has(path.split(">")[0]) &&
            (importers.tooling.has(path.split(">")[0]) ||
              path.split(">")[0].startsWith("legacy__")),
        );
      const legacyOnly =
        nonDeployed && paths.every((path) => path.split(">")[0].startsWith("legacy__"));
      return {
        severity: a.severity,
        package: a.module_name,
        id: a.github_advisory_id || String(a.id),
        status: nonDeployed
          ? `INFO ${legacyOnly ? "legacy" : "tooling"} (not deployed)`
          : allowed
            ? "allowed"
            : "FAIL",
      };
    });
}
