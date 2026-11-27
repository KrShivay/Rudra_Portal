import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// Bytes, summed after gzipping each file independently as served over HTTP.
const remoteBudget = (async, sharedFallback) => ({
  initial: 128000,
  async,
  sharedFallback,
  entryScripts: ["main.js", "remoteEntry.js"],
});
const budgets = {
  shell: { initial: 64000, async: 479300 },
  // P6 (21 Nov 2026): refunds, commission, security, downloads, profile and devices pages: +~1.5 KB; KYC flow +~3 KB; sub-agent pages (list, create, detail, TPIN) +~2.8 KB; Wave 3 service labels/icons (upi, pg, insurance, cms, network) +~0.4 KB
  // 22 Nov: owner design Home (UX5b) adds real features; async counts all lazy chunks. ~3 KB headroom.
  // 25 Nov: A3 full-range report search/sort and statement filters +~0.5 KB.
  dashboard: remoteBudget(41000, 575000),
  aeps: remoteBudget(17100, 480000),
  dmt: remoteBudget(31600, 575000),
  settlement: remoteBudget(8588, 480000),
  upi: remoteBudget(15100, 480000),
  pg: remoteBudget(15100, 480000),
  insurance: remoteBudget(15100, 480000),
  cms: remoteBudget(15100, 480000),
  network: remoteBudget(15100, 480000),
  bbps: remoteBudget(22164, 575000),
  recharge: remoteBudget(25500, 575000),
  // Includes the on-demand cash challan PDF renderer and its dependencies.
  credit: remoteBudget(270000, 575000),
  // UX2 admin frame + tables (20 Nov 2026): +~2 KB; P6 downloads + deposit directory (21 Nov): +~1.7 KB; complaints + IIBF review +~3 KB; KYC record view +~0.6 KB; service incidents +~3 KB
  "admin-web": { initial: 8000, async: 215000 },
};

const jsAssets = ({ assets: { js } }) => [...js.sync, ...js.async];

export function checkBundleBudget(app, dist) {
  const budget = budgets[app];
  if (!budget) throw new Error(`No bundle budget configured for ${app}`);
  const html = readFileSync(join(dist, "index.html"), "utf8");
  if (budget.entryScripts && /<script\b/i.test(html))
    throw new Error(`${app}: remote HTML must be script-free`);
  const initial =
    budget.entryScripts ??
    [...html.matchAll(/<script\b[^>]*\bsrc="\/?([^"?#]+\.js)"/g)].map((match) => match[1]);
  if (!initial.length || new Set(initial).size !== initial.length)
    throw new Error(`${app}: missing or duplicate initial scripts`);
  const files = readdirSync(dist).filter((file) => file.endsWith(".js"));
  if (initial.some((file) => !files.includes(file)))
    throw new Error(`${app}: initial script is missing from dist`);
  const groups = { initial, async: files.filter((file) => !initial.includes(file)) };
  if (budget.entryScripts) {
    const manifest = JSON.parse(readFileSync(join(dist, "mf-manifest.json"), "utf8"));
    const shared = new Set(manifest.shared.flatMap(jsAssets));
    const exposed = new Set(manifest.exposes.flatMap(jsAssets));
    if (!exposed.size || [...shared, ...exposed].some((file) => !files.includes(file)))
      throw new Error(`${app}: federation manifest does not match the emitted JavaScript assets`);
    // A chunk referenced by an expose can load even when the host supplies every singleton.
    groups.sharedFallback = groups.async.filter((file) => shared.has(file) && !exposed.has(file));
    groups.async = groups.async.filter((file) => !groups.sharedFallback.includes(file));
  }
  for (const [group, names] of Object.entries(groups)) {
    if (!names.length) throw new Error(`${app}: no ${group} JavaScript assets`);
    const size = names.reduce(
      (total, file) => total + gzipSync(readFileSync(join(dist, file))).length,
      0,
    );
    console.log(`${app} ${group}: ${size} / ${budget[group]} gzip bytes`);
    if (size > budget[group]) throw new Error(`${app}: ${group} gzip budget exceeded`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  for (const app of Object.keys(budgets)) {
    if (app === "admin-web") continue; // Checked by its standalone production build.
    const dist = join(root, "apps", app, "dist");
    checkBundleBudget(app, dist);
    if (process.argv.includes("--shared")) {
      const manifest = JSON.parse(readFileSync(join(dist, "mf-manifest.json"), "utf8"));
      for (const shared of manifest.shared) {
        const files = [...new Set(jsAssets(shared))];
        const sizes = files.map((file) => readFileSync(join(dist, file)));
        const raw = sizes.reduce((sum, bytes) => sum + bytes.length, 0);
        const gzip = sizes.reduce((sum, bytes) => sum + gzipSync(bytes).length, 0);
        console.log(`${app} ${shared.name}: ${files.join(", ")} ${raw} raw / ${gzip} gzip bytes`);
      }
    }
  }
}
