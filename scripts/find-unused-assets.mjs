import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findUnusedAssets, formatUnusedAssetsReport } from "./lib/find-unused-assets.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const report = findUnusedAssets(root);
console.log(formatUnusedAssetsReport(report));
