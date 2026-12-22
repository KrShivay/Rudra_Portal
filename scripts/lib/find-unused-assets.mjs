import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";

const ASSET_ROOTS = ["apps", "packages", "admin/web", "kyc/web", "assets"];
const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".ico"]);
const PDF_EXTS = new Set([".pdf"]);
const FONT_EXTS = new Set([".woff", ".woff2", ".ttf", ".otf"]);

const SEARCHABLE_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".json",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".md",
  ".mdx",
  ".yml",
  ".yaml",
  ".toml",
  ".xml",
  ".kt",
  ".kts",
  ".gradle",
  ".properties",
  ".sh",
  ".svg",
]);

function walkFiles(dir, onFile) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, onFile);
    else if (entry.isFile()) onFile(full);
  }
}

function assetKind(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return "images";
  if (PDF_EXTS.has(ext)) return "pdfs";
  if (FONT_EXTS.has(ext)) return "fonts";
  return null;
}

function toKebab(token) {
  return token
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([a-z])([0-9]+)/g, "$1-$2")
    .toLowerCase();
}

// Android reads generated tokens as Kotlin members: --rd-fx-brand-hover -> .brandHover, space-3 -> .s3.
function kotlinMemberNames(prop) {
  const name = prop.replace(/^--rd-[a-z0-9]+-/, "");
  const camel = name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
  const space = /^space-(\d+)$/.exec(name);
  return space ? [camel, `s${space[1]}`] : [camel];
}

function collectUsedCssProps(text) {
  const used = new Set();
  for (const match of text.matchAll(/var\(\s*(--rd-[a-z0-9-]+-)\$\{/g)) used.add(`${match[1]}*`);
  for (const match of text.matchAll(/var\(\s*(--rd-[a-z0-9-]+)/g)) {
    used.add(match[1]);
  }
  for (const call of text.matchAll(/\bcssVar\(([^)]+)\)/g)) {
    for (const literal of call[1].matchAll(/["']([^"']+)["']/g)) {
      const token = literal[1];
      used.add(`--rd-${token}`);
      used.add(`--rd-${toKebab(token)}`);
    }
  }
  return used;
}

export function findUnusedAssets(root) {
  const assets = [];
  for (const area of ASSET_ROOTS) {
    walkFiles(join(root, area), (filePath) => {
      const kind = assetKind(filePath);
      if (kind)
        assets.push({ path: relative(root, filePath).replaceAll("\\", "/"), full: filePath, kind });
    });
  }

  const searchable = [];
  walkFiles(root, (filePath) => {
    const ext = extname(filePath).toLowerCase();
    if (SEARCHABLE_EXTS.has(ext)) {
      searchable.push({
        rel: relative(root, filePath).replaceAll("\\", "/"),
        content: readFileSync(filePath, "utf8"),
      });
    }
  });

  const unusedAssets = { images: [], pdfs: [], fonts: [] };
  for (const asset of assets.sort((a, b) => a.path.localeCompare(b.path))) {
    const withExt = basename(asset.path);
    const withoutExt = basename(asset.path, extname(asset.path));
    const used = searchable.some(
      (file) =>
        file.rel !== asset.path &&
        (file.content.includes(withExt) ||
          (withoutExt.length > 0 && file.content.includes(withoutExt))),
    );
    if (!used) unusedAssets[asset.kind].push(asset.path);
  }

  const definedProps = new Set();
  const tokensDir = join(root, "packages/tokens");
  if (existsSync(tokensDir)) {
    for (const entry of readdirSync(tokensDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".css")) continue;
      const css = readFileSync(join(tokensDir, entry.name), "utf8");
      for (const match of css.matchAll(/(--rd-[a-z0-9-]+)\s*:/g)) {
        definedProps.add(match[1]);
      }
    }
  }

  const usedProps = new Set();
  const kotlinMembers = new Set();
  for (const file of searchable) {
    for (const prop of collectUsedCssProps(file.content)) usedProps.add(prop);
    if (file.rel.endsWith(".kt")) {
      for (const match of file.content.matchAll(/\.([A-Za-z][A-Za-z0-9_]*)/g)) {
        kotlinMembers.add(match[1]);
      }
    }
  }
  const prefixes = [...usedProps].filter((prop) => prop.endsWith("*")).map((p) => p.slice(0, -1));

  const cssTokens = [...definedProps]
    .filter(
      (prop) =>
        !usedProps.has(prop) &&
        !prefixes.some((prefix) => prop.startsWith(prefix)) &&
        !kotlinMemberNames(prop).some((name) => kotlinMembers.has(name)),
    )
    .sort();
  return { ...unusedAssets, cssTokens };
}

export function formatUnusedAssetsReport(result) {
  const sections = [
    ["Images", result.images],
    ["PDFs", result.pdfs],
    ["Fonts", result.fonts],
    ["CSS tokens (--rd-*)", result.cssTokens],
  ];
  return sections
    .map(([title, items]) => {
      const body = items.length ? items.map((item) => `  ${item}`).join("\n") : "  (none)";
      return `${title} (${items.length}):\n${body}`;
    })
    .join("\n\n");
}
