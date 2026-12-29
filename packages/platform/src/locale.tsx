import { createPackFetcher as createSurfacePackFetcher, type PackFetcher } from "@rd/ui";

// The locale provider lives in @rd/ui so admin and KYC web share it; the portal keeps its entry points here.
export { LocaleProvider, bundledLocales, useLocale, type PackFetcher } from "@rd/ui";

/** Public portal routes: `/portal/i18n/v1/locales` and `/portal/i18n/v1/packs/:locale?ns=portal`. */
export function createPackFetcher(apiUrl: string, fetcher: typeof fetch = fetch): PackFetcher {
  return createSurfacePackFetcher(
    `${apiUrl.replace(/\/+$/, "")}/portal/i18n/v1`,
    "portal",
    fetcher,
  );
}
