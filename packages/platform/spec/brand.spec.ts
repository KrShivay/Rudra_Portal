import { afterEach, describe, expect, it, vi } from "vitest";
import { palettes } from "@rd/ui";
import {
  appConfigSchema,
  applyCachedBrand,
  BRAND_CACHE_KEY,
  refreshBrandConfig,
  resolveBrandModeColors,
} from "../src/index";

afterEach(() => {
  localStorage.removeItem(BRAND_CACHE_KEY);
  document.documentElement.removeAttribute("style");
  document.head.querySelector("style[data-rd-brand-fonts]")?.remove();
  vi.unstubAllEnvs();
});

describe("brand config & bootstrap", () => {
  it("resolves neutral chrome by default and tinted chrome when opted in", () => {
    const neutral = resolveBrandModeColors({ palette: "emerald-green" }, "light");
    expect(neutral.primary).toBe(palettes.palettes["emerald-green"].light.primary);
    expect(neutral.background).toBe(palettes.neutral.light.background);
    expect(neutral.navigation).toBe(palettes.neutral.light.navigation);

    const tinted = resolveBrandModeColors(
      { palette: "emerald-green", chrome: { surfaces: "tinted", navigation: "brand" } },
      "light",
    );
    expect(tinted.background).toBe(palettes.palettes["emerald-green"].light.background);
    expect(tinted.navigation).toBe(palettes.palettes["emerald-green"].light.navigation);
  });

  it("applies cached brand overrides synchronously before paint", () => {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({
        palette: "petrol-teal",
        chrome: { surfaces: "tinted", navigation: "brand" },
      }),
    );
    const applied = applyCachedBrand("light");
    expect(applied?.palette).toBe("petrol-teal");
    expect(document.documentElement.style.getPropertyValue("--rd-p-primary")).toBe(
      palettes.palettes["petrol-teal"].light.primary,
    );
  });

  it("refreshes brand via ETag, loads custom @font-face, and falls back on 404", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            palette: "emerald-green",
            typography: {
              font: {
                family: "Tenant Sans",
                files: [{ url: "https://cdn.example.test/tenant.woff2", format: "woff2" }],
              },
            },
          }),
          { status: 200, headers: { ETag: '"v1"' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));

    const first = await refreshBrandConfig({
      url: "https://api.example.test/portal/config/v1/brand",
      fetcher: fetchMock,
      mode: "light",
    });
    expect(first?.etag).toBe('"v1"');
    expect(document.documentElement.style.getPropertyValue("--rd-p-primary")).toBe(
      palettes.palettes["emerald-green"].light.primary,
    );
    const fontStyle = document.head.querySelector("style[data-rd-brand-fonts]");
    expect(fontStyle?.textContent).toContain('@font-face { font-family: "Tenant Sans"');

    const second = await refreshBrandConfig({
      url: "https://api.example.test/portal/config/v1/brand",
      fetcher: fetchMock,
      mode: "light",
    });
    expect(second?.etag).toBe('"v1"');
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      headers: { "If-None-Match": '"v1"' },
    });

    const third = await refreshBrandConfig({
      url: "https://api.example.test/portal/config/v1/brand",
      fetcher: fetchMock,
      mode: "light",
    });
    expect(third).toBeNull();
    expect(localStorage.getItem(BRAND_CACHE_KEY)).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--rd-p-primary")).toBe("");
  });

  it("rejects devTools in production config validation", () => {
    const base = {
      apiUrl: "https://api.example.test",
      remotes: { dashboard: "https://portal.example.test/dashboard/mf-manifest.json" },
      flags: { mockApi: false },
    };
    expect(appConfigSchema.safeParse({ ...base, devTools: true }).success).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(appConfigSchema.safeParse({ ...base, devTools: true }).success).toBe(false);
    expect(appConfigSchema.safeParse({ ...base, devTools: false }).success).toBe(false);
    expect(appConfigSchema.safeParse(base).success).toBe(true);
  });
});
