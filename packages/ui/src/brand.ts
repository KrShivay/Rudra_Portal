import { palettes, type PaletteColors, type PaletteId, type PaletteModeColors } from "@rd/tokens";

export const BRAND_CACHE_KEY = "rd-brand-cache";
export type BrandFontPreset = "inter" | "ibm-plex-sans" | "noto-sans" | "system";

export interface BrandFontFile {
  url: string;
  weight?: string | number;
  style?: string;
  format?: string;
  sha256?: string;
}

export type BrandFontConfig =
  { preset: BrandFontPreset } | { family: string; files: BrandFontFile[] };

export interface BrandConfig {
  palette?: PaletteId | "custom";
  overrides?:
    Partial<PaletteColors> | { light?: Partial<PaletteColors>; dark?: Partial<PaletteColors> };
  colors?: {
    light?: Partial<PaletteModeColors>;
    dark?: Partial<PaletteModeColors>;
  };
  chrome?: {
    surfaces?: "neutral" | "tinted";
    navigation?: "neutral" | "brand";
  };
  typography?: {
    font?: BrandFontConfig;
  };
  etag?: string;
}

const FONT_PRESET_STACKS: Record<BrandFontPreset, string> = {
  inter:
    '"Inter Variable", "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  "ibm-plex-sans":
    '"IBM Plex Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  "noto-sans": '"Noto Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

const SURFACE_NEUTRAL_KEYS = [
  "background",
  "surface",
  "surface-elevated",
  "surface-subtle",
  "text-primary",
  "text-secondary",
  "text-muted",
  "border",
  "border-strong",
] as const;

const NAV_NEUTRAL_KEYS = ["navigation", "navigation-text"] as const;

const ALL_PALETTE_KEYS = [
  ...Object.keys(palettes.palettes[palettes.default].light),
  ...Object.keys(palettes.semantic.light),
];

function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === "string" && value in palettes.palettes;
}

export function resolveBrandModeColors(
  brand: BrandConfig | null | undefined,
  mode: "light" | "dark",
): PaletteModeColors {
  const paletteId: PaletteId = isPaletteId(brand?.palette) ? brand.palette : palettes.default;
  const preset = palettes.palettes[paletteId][mode];
  const neutral = palettes.neutral[mode];
  const semantic = palettes.semantic[mode];

  const chromeApplied: Partial<PaletteColors> = {};
  if (brand?.palette !== "custom") {
    if ((brand?.chrome?.surfaces ?? "neutral") === "neutral") {
      for (const key of SURFACE_NEUTRAL_KEYS) {
        chromeApplied[key] = neutral[key];
      }
    }
    if ((brand?.chrome?.navigation ?? "neutral") === "neutral") {
      for (const key of NAV_NEUTRAL_KEYS) {
        chromeApplied[key] = neutral[key];
      }
    }
  }

  let overrides: Partial<PaletteColors> = {};
  if (brand?.overrides) {
    if ("light" in brand.overrides || "dark" in brand.overrides) {
      overrides =
        (brand.overrides as { light?: Partial<PaletteColors>; dark?: Partial<PaletteColors> })[
          mode
        ] ?? {};
    } else {
      overrides = brand.overrides as Partial<PaletteColors>;
    }
  }

  const modeColors = brand?.colors?.[mode] ?? {};
  return {
    ...preset,
    ...chromeApplied,
    ...overrides,
    ...semantic,
    ...modeColors,
  };
}

export function applyBrandCssVariables(
  brand: BrandConfig | null | undefined,
  mode: "light" | "dark",
  root: HTMLElement | undefined = typeof document !== "undefined"
    ? document.documentElement
    : undefined,
): void {
  if (!root) return;
  if (!brand) {
    for (const key of ALL_PALETTE_KEYS) {
      root.style.removeProperty(`--rd-p-${key}`);
    }
    return;
  }
  const resolved = resolveBrandModeColors(brand, mode);
  for (const [key, value] of Object.entries(resolved)) {
    if (typeof value === "string") {
      root.style.setProperty(`--rd-p-${key}`, value);
    }
  }
}

function isAllowedFontUrl(url: string): boolean {
  if (url.startsWith("/")) return true;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

function escapeCssString(value: string): string {
  return value.replace(/["\\]/g, "\\$&");
}

export function applyBrandFonts(
  brand: BrandConfig | null | undefined,
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): void {
  if (!doc) return;
  const existing = doc.head?.querySelector("style[data-rd-brand-fonts]");
  const font = brand?.typography?.font;
  if (!font) {
    existing?.remove();
    doc.documentElement.style.removeProperty("--rd-font-brand");
    doc.documentElement.style.removeProperty("--rd-font-body");
    return;
  }
  if ("preset" in font && font.preset in FONT_PRESET_STACKS) {
    existing?.remove();
    const stack = FONT_PRESET_STACKS[font.preset];
    doc.documentElement.style.setProperty("--rd-font-brand", stack);
    doc.documentElement.style.setProperty("--rd-font-body", stack);
    return;
  }
  if ("family" in font && Array.isArray(font.files)) {
    const safeFamily = escapeCssString(font.family);
    const rules = font.files
      .filter((file) => isAllowedFontUrl(file.url))
      .map((file) => {
        const format = file.format ? ` format("${escapeCssString(file.format)}")` : "";
        const weight = file.weight !== undefined ? `font-weight: ${file.weight}; ` : "";
        const style = file.style ? `font-style: ${escapeCssString(file.style)}; ` : "";
        return `@font-face { font-family: "${safeFamily}"; src: url("${escapeCssString(file.url)}")${format}; ${weight}${style}font-display: swap; }`;
      })
      .join("\n");
    if (rules && doc.head) {
      const styleEl = existing ?? doc.createElement("style");
      styleEl.setAttribute("data-rd-brand-fonts", "true");
      styleEl.textContent = rules;
      if (!existing) doc.head.appendChild(styleEl);
    }
    const stack = `"${safeFamily}", ui-sans-serif, system-ui, sans-serif`;
    doc.documentElement.style.setProperty("--rd-font-brand", stack);
    doc.documentElement.style.setProperty("--rd-font-body", stack);
  }
}

export function readCachedBrand(
  storage: Storage | undefined = typeof window !== "undefined" ? window.localStorage : undefined,
): BrandConfig | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(BRAND_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as BrandConfig) : null;
  } catch {
    return null;
  }
}

let themeListenerInstalled = false;

export function installBrandThemeListener(
  storage: Storage | undefined = typeof window !== "undefined" ? window.localStorage : undefined,
  root: HTMLElement | undefined = typeof document !== "undefined"
    ? document.documentElement
    : undefined,
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): void {
  if (themeListenerInstalled || typeof window === "undefined") return;
  themeListenerInstalled = true;
  window.addEventListener("rd-theme-change", (event: Event) => {
    try {
      if (storage?.getItem("rd-dev-palette")) return;
    } catch {
      // Ignore storage errors.
    }
    const detail = (event as CustomEvent<"light" | "dark">).detail;
    const mode = detail === "dark" ? "dark" : "light";
    const cached = readCachedBrand(storage);
    if (cached) {
      applyBrandCssVariables(cached, mode, root);
      applyBrandFonts(cached, doc);
    }
  });
}

export function applyCachedBrand(
  mode?: "light" | "dark",
  root: HTMLElement | undefined = typeof document !== "undefined"
    ? document.documentElement
    : undefined,
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): BrandConfig | null {
  installBrandThemeListener(undefined, root, doc);
  const cached = readCachedBrand();
  if (!cached) return null;
  const resolvedMode = mode ?? (root?.dataset.rdTheme === "dark" ? "dark" : "light");
  applyBrandCssVariables(cached, resolvedMode, root);
  applyBrandFonts(cached, doc);
  return cached;
}

export async function refreshBrandConfig({
  url,
  fetcher = fetch,
  mode,
  storage = typeof window !== "undefined" ? window.localStorage : undefined,
  root = typeof document !== "undefined" ? document.documentElement : undefined,
  doc = typeof document !== "undefined" ? document : undefined,
}: {
  url: string;
  fetcher?: typeof fetch;
  mode?: "light" | "dark";
  storage?: Storage;
  root?: HTMLElement;
  doc?: Document;
}): Promise<BrandConfig | null> {
  installBrandThemeListener(storage, root, doc);
  const cached = readCachedBrand(storage);
  const resolvedMode = mode ?? (root?.dataset.rdTheme === "dark" ? "dark" : "light");
  try {
    const headers: Record<string, string> = {};
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    const response = await fetcher(url, { cache: "no-store", headers });
    if (response.status === 304) {
      if (cached) {
        applyBrandCssVariables(cached, resolvedMode, root);
        applyBrandFonts(cached, doc);
      }
      return cached;
    }
    if (response.status === 404 || !response.ok) {
      if (response.status === 404) {
        try {
          storage?.removeItem(BRAND_CACHE_KEY);
        } catch {
          // Ignore storage errors.
        }
        applyBrandCssVariables(null, resolvedMode, root);
        applyBrandFonts(null, doc);
        return null;
      }
      return cached;
    }
    const payload = (await response.json()) as BrandConfig;
    if (!payload || typeof payload !== "object") return cached;
    const etag = response.headers.get("ETag") ?? payload.etag ?? cached?.etag;
    const next: BrandConfig = etag ? { ...payload, etag } : payload;
    try {
      storage?.setItem(BRAND_CACHE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors.
    }
    applyBrandCssVariables(next, resolvedMode, root);
    applyBrandFonts(next, doc);
    return next;
  } catch {
    return cached;
  }
}
