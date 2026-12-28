import { usePlatformMessages } from "./i18n";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import { z } from "zod";
import type { RouteObject } from "react-router";

const httpUrl = z.url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol));
const internationalPhone = z.string().regex(/^\+[1-9]\d{6,14}$/);
const supportHoursSchema = z.union([
  z.string().trim().min(1),
  z.strictObject({ en: z.string().trim().min(1), hi: z.string().trim().min(1).optional() }),
]);
export const appConfigSchema = z
  .strictObject({
    apiUrl: httpUrl,
    remotes: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), httpUrl),
    flags: z.record(z.string(), z.boolean()),
    releaseId: z
      .string()
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
      .optional(),
    sentryDsn: z.string().optional(),
    sentryEnvironment: z.string().optional(),
    devTools: z.boolean().optional(),
    brand: z
      .strictObject({
        name: z.string().trim().min(1).optional(),
        legalName: z.string().trim().min(1).optional(),
        address: z.string().trim().min(1).optional(),
        support: z
          .strictObject({
            phone: internationalPhone.optional(),
            email: z.email().optional(),
            whatsApp: internationalPhone.optional(),
            hours: supportHoursSchema.optional(),
            paymentsEmail: z.email().optional(),
            paymentsEscalationEmail: z.email().optional(),
            walletEmail: z.email().optional(),
            grievanceEmail: z.email().optional(),
          })
          .optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (process.env.NODE_ENV === "production" && data.devTools !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["devTools"],
        message: "devTools is not allowed in production configuration",
      });
    }
  });
export type AppConfig = z.infer<typeof appConfigSchema>;
export type ServiceIconName =
  | "smartphone"
  | "receipt"
  | "transfer"
  | "fingerprint"
  | "wallet"
  | "settlement"
  | "device"
  | "qr"
  | "card"
  | "shield"
  | "payments"
  | "hub";
export type RemoteRoutes = {
  routes: Array<{ path: `/${string}`; lazy: NonNullable<RouteObject["lazy"]> }>;
  services: Array<{
    code: string;
    name: string;
    path: `/${string}`;
    icon: ServiceIconName;
    entitlement?: string;
    reportService?: "recharge" | "bbps" | "bc" | "aeps" | "credit";
  }>;
};
const ConfigContext = createContext<AppConfig | null>(null);
export function ConfigProvider({ config, children }: PropsWithChildren<{ config: AppConfig }>) {
  return <ConfigContext.Provider value={config}>{children}</ConfigContext.Provider>;
}
export function useAppConfig(): AppConfig {
  const config = useContext(ConfigContext);
  if (!config) throw new Error("App configuration is unavailable");
  return config;
}
export function useOptionalAppConfig(): AppConfig | null {
  return useContext(ConfigContext);
}
export * from "./session";
export * from "./errors";
export * from "./service-access";
export { usePlatformMessages } from "./i18n";
export * from "./money-form";
export * from "./transaction-events";
export * from "./notice-read";
export * from "./service-favourites";
export { serviceIcons, serviceLabel, serviceLabels, serviceLabelsFor } from "./service-catalogue";
export { useLanguage } from "./i18n";
export {
  LocaleProvider,
  bundledLocales,
  createPackFetcher,
  useLocale,
  type PackFetcher,
} from "./locale";
export async function loadAppConfig(fetcher: typeof fetch = fetch): Promise<AppConfig> {
  const response = await fetcher("/config.json", { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("Cannot load /config.json. Check the server configuration.");
  const result = appConfigSchema.safeParse(await response.json());
  if (!result.success) throw new Error("Invalid /config.json. Check apiUrl, remotes and flags.");
  return result.data;
}
export function ConfigErrorScreen() {
  const msg = usePlatformMessages();
  return (
    <main role="alert">
      <h1>{msg.configurationUnavailable}</h1>
      <p>{msg.configurationHelp}</p>
      <button onClick={() => window.location.reload()}>{msg.reloadPortal}</button>
    </main>
  );
}
export function ConfigGate({
  children,
  fetcher,
}: {
  children: (config: AppConfig) => ReactNode;
  fetcher?: typeof fetch;
}) {
  const msg = usePlatformMessages();
  const [state, setState] = useState<{ config?: AppConfig; failed?: boolean }>({});
  useEffect(() => {
    let active = true;
    void loadAppConfig(fetcher).then(
      (config) => {
        if (active) setState({ config });
      },
      () => {
        if (active) setState({ failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [fetcher]);
  if (state.failed) return <ConfigErrorScreen />;
  if (!state.config) return <p role="status">{msg.loadingConfiguration}</p>;
  return <ConfigProvider config={state.config}>{children(state.config)}</ConfigProvider>;
}
export {
  BRAND_CACHE_KEY,
  applyBrandCssVariables,
  applyBrandFonts,
  applyCachedBrand,
  installBrandThemeListener,
  readCachedBrand,
  refreshBrandConfig,
  resolveBrandModeColors,
  type BrandConfig,
  type BrandFontConfig,
  type BrandFontFile,
  type BrandFontPreset,
} from "@rd/ui";
export * from "./biometric";
export { ApiErrorToasts } from "./ApiErrorToasts";
export { WalletBalance, useMaskedWalletBalance, type WalletBalanceProps } from "./WalletBalance";
export { useSupportIdentity, useSupportBuild, useOutcomeSupport } from "./support";
export {
  LocationGate,
  detectLocationBrowser,
  useGeo,
  type GeoState,
  type LocationBrowser,
  type LocationGateMessages,
  type LocationStatus,
} from "./location";
export {
  LeaveGuardDialog,
  getActiveLeaveGuards,
  releaseLeaveGuards,
  useActiveLeaveGuards,
  useLeaveGuard,
  type ActiveLeaveGuard,
  type LeaveGuardDialogProps,
  type LeaveGuardOptions,
} from "./useLeaveGuard";
export { isAllowedRegistrationTarget, useRegistrationRedirect } from "./registration-redirect";
