import { readFileSync, writeFileSync } from "node:fs";
import { assertNoSecrets } from "./scan-frontend-secrets.mjs";
const [
  directory,
  app,
  release,
  configFile,
  deployedApps = "shell dashboard credit recharge bbps dmt aeps settlement upi pg insurance cms network devices registration",
] = process.argv.slice(2);
if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(release ?? "")) throw new Error("Invalid release ID");
const portalPlaceholder = "__PORTAL_ORIGIN__";
const sourceHtml = readFileSync(`${directory}/index.html`, "utf8");
const portalOrigin = process.env.PORTAL_ORIGIN;
if (portalOrigin !== undefined || sourceHtml.includes(portalPlaceholder)) {
  const url = URL.parse(portalOrigin ?? "");
  if (url?.protocol !== "https:" || url.origin !== portalOrigin)
    throw new Error("PORTAL_ORIGIN must be an HTTPS origin");
}
const config = JSON.parse(readFileSync(configFile, "utf8"));
const origin = new URL(config.apiUrl);
if (origin.protocol !== "https:" || origin.origin !== config.apiUrl)
  throw new Error("apiUrl must be an HTTPS origin");
if (Object.values(config.flags ?? {}).some((value) => typeof value !== "boolean"))
  throw new Error("Flags must be boolean");
if (config.flags?.mockApi) throw new Error("Production mockApi must be false");
if (
  Object.keys(config).some(
    (k) => !["apiUrl", "remotes", "flags", "brand", "sentryDsn", "sentryEnvironment"].includes(k),
  )
)
  throw new Error("Unexpected public config key");
for (const key of ["sentryDsn", "sentryEnvironment"])
  if (config[key] !== undefined && typeof config[key] !== "string")
    throw new Error(`Invalid public config field: ${key}`);
function publicFields(value, keys) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}
if (config.brand !== undefined) {
  const { support, ...identity } = config.brand ?? {};
  if (
    !publicFields(config.brand, ["name", "legalName", "address", "support"]) ||
    Object.values(identity).some((value) => typeof value !== "string") ||
    (support !== undefined &&
      (!publicFields(support, [
        "phone",
        "email",
        "whatsApp",
        "hours",
        "paymentsEmail",
        "paymentsEscalationEmail",
        "walletEmail",
        "grievanceEmail",
      ]) ||
        Object.values(support).some((value) => typeof value !== "string")))
  )
    throw new Error("Unexpected public brand field");
}
for (const [name, url] of Object.entries(config.remotes ?? {})) {
  const remote = new URL(url);
  if (!/^[a-z][a-z0-9_]*$/.test(name) || remote.protocol !== "https:")
    throw new Error("Invalid remote");
  if (remote.origin === portalOrigin) throw new Error("Remotes must use their own origins");
  if (deployedApps.split(" ").includes(name))
    config.remotes[name] = `${remote.origin}/releases/${name}/${release}/mf-manifest.json`;
}
const html = sourceHtml.replace(/\b(src|href)="([^" ]+)"/g, (_, attr, path) => {
  if (attr === "href" && path === portalPlaceholder) return `href="${portalOrigin}"`;
  if (/^(https?:|data:|\/\/)/.test(path)) throw new Error("Build contains an external asset");
  return `${attr}="/releases/${app}/${release}/${path.replace(/^\.?\//, "")}"`;
});
writeFileSync(`${directory}/index.html`, html);
writeFileSync(
  `${directory}/config.json`,
  JSON.stringify({ ...config, releaseId: release }, null, 2) + "\n",
);
assertNoSecrets(directory);
