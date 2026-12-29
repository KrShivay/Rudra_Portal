import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// Bytes, summed after gzipping each file independently as served over HTTP.
const remoteBudget = (async, sharedFallback) => ({
  initial: 82000,
  async,
  sharedFallback,
  entryScripts: ["main.js", "remoteEntry.js"],
});
const budgets = {
  // 29 Dec 2026 (TEST-M): every limit is the measured size plus 10%, after the temporary raise of 22 Dec.
  // 14 Dec: BO-1 back-office components in @rd/ui + SR-1 masked wallet balance: +~2.9 KB.
  // 16 Dec: WEB-1b Hindi packs for history/platform (lazy chunks ~5.1 KB) + message objects instead of inlined literals: +~12.5 KB.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  // 16 Dec: OBS-4 lazy Sentry browser chunk (~30 KB gzip, loaded only with a DSN); measured 531,821 B + 10 KB headroom.
  shell: { initial: 42000, async: 612000 },
  // P6 (21 Nov 2026): refunds, commission, security, downloads, profile and devices pages: +~1.5 KB; KYC flow +~3 KB; sub-agent pages (list, create, detail, TPIN) +~2.8 KB; Wave 3 service labels/icons (upi, pg, insurance, cms, network) +~0.4 KB
  // 22 Nov: owner design Home (UX5b) adds real features; async counts all lazy chunks. ~3 KB headroom.
  // 25 Nov: A3 full-range report search/sort and statement filters +~0.5 KB.
  // 14 Dec: FE-b per-field errors + EN/HI field messages file: dashboard +~0.3 KB, settlement +~0.6 KB, upi +~0.7 KB.
  // 16 Dec: WEB-1b lazy Hindi packs for history/platform (~5.1 KB gzip per bundle that uses them): +~4-5 KB.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  dashboard: remoteBudget(57000, 522000),
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  aeps: remoteBudget(20000, 480000),
  // 16 Dec: WEB-1b lazy Hindi packs for history/platform (~5.1 KB gzip per bundle that uses them): +~4-5 KB.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  dmt: remoteBudget(42000, 526000),
  // 12 Dec: add-account in place on empty Payout (O9), silent re-quote (O10), leave guard (R33): +~0.2 KB; ~2% headroom.
  // 14 Dec: SC-2 legacy parity (manual add + cheque upload, bank directory, name-mismatch OTP, pending/denied): +~3.3 KB.
  // 16 Dec: WEB-1b lazy Hindi packs for history/platform (~5.1 KB gzip per bundle that uses them): +~4-5 KB.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  settlement: remoteBudget(22000, 480000),
  // 15 Dec: MONEY-2 Dynamic QR (merchant) + merchant history + fresh-TPIN QR submit: upi async +~1.9 KB, ~0.7 KB headroom.
  // 16 Dec: WEB-1b lazy Hindi packs for history/platform (~5.1 KB gzip per bundle that uses them): +~4-5 KB.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  upi: remoteBudget(28000, 480000),
  // 14 Dec: PG-2 legacy parity (Settle Now customer flow, Settle Later, PG wallet, settle account, server-driven reports): +~0.8 KB.
  // 15 Dec: PG-4 PG-1b tabs (DMP/vendor IMPS, Intra FT, Inter FT, add funds, PG credit request): +~11.9 KB, ~0.7 KB headroom.
  // 16 Dec: WEB-1b lazy Hindi packs for history/platform (~5.1 KB gzip per bundle that uses them): +~4-5 KB.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  pg: remoteBudget(44000, 480000),
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  insurance: remoteBudget(15000, 480000),
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  cms: remoteBudget(17000, 480000),
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  network: remoteBudget(17000, 480000),
  devices: remoteBudget(14000, 507000),
  registration: remoteBudget(13000, 507000),
  // 10 Dec: MSG-1 step 4 backend outcome messages put it 2 B over the old exact fit; ~1% headroom.
  // 14 Dec: BILLS-1 legacy parity (consent dialog, complaints tab, param option dropdowns): +~2.8 KB.
  // 16 Dec: WEB-1b lazy Hindi packs for history/platform (~5.1 KB gzip per bundle that uses them): +~4-5 KB.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  bbps: remoteBudget(36000, 526000),
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  recharge: remoteBudget(29000, 527000),
  // Includes the on-demand cash challan PDF renderer and its dependencies.
  // 16 Dec: WEB-1b + LANG-W web language switch and Hindi packs (owner approved generous headroom).
  credit: remoteBudget(297000, 526000),
  // UX2 admin frame + tables (20 Nov 2026): +~2 KB; P6 downloads + deposit directory (21 Nov): +~1.7 KB; complaints + IIBF review +~3 KB; KYC record view +~0.6 KB; service incidents +~3 KB
  // Includes the lazy onboarding editor and browser schema validation.
  // P9 Languages + translator (11 Dec 2026, lazy, admin-only): +~8.3 KB
  // BO-3 entities & config pages migrated onto DataTable + FilterBar + DetailDrawer and
  // AdminTable.tsx retired (14 Dec 2026): 280,473 B gzip (+2.2 KB net across 8 pages); ~1% headroom.
  // CORE-6a support remarks thread + transaction snapshot (20 Dec 2026, owner approved): +~1 KB.
  // 29 Dec: SALES-30 report builder (lazy, +~13 KB; measured 387,142 B); limit set by the owner.
  "admin-web": { initial: 8000, async: 450000 },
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
