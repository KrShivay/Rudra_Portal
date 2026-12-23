import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ApiErrorToasts,
  ApiStoreProvider,
  ConfigGate,
  LocaleProvider,
  SessionProvider,
  applyCachedBrand,
  createPackFetcher,
  refreshBrandConfig,
  type AppConfig,
} from "@rd/platform";
import { ThemeModeProvider, ToastProvider } from "@rd/ui";
import { Shell } from "./Shell";
import { initializeObservability, installGlobalErrorHandlers } from "./observability";
function Start({ config }: { config: AppConfig }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const packs = useMemo(() => createPackFetcher(config.apiUrl), [config.apiUrl]);
  useEffect(() => {
    const removeHandlers = installGlobalErrorHandlers();
    void initializeObservability(config);
    void refreshBrandConfig({ url: `${config.apiUrl}/portal/config/v1/brand` });
    return removeHandlers;
  }, [config]);
  useEffect(() => {
    async function start() {
      if (process.env.NODE_ENV === "development" && config.flags.mockApi) {
        const { setupWorker } = await import("msw/browser");
        const { createHandlers } = await import("@rd/api-client/mocks");
        await setupWorker(...createHandlers(config.apiUrl)).start({
          onUnhandledRequest: "bypass",
          quiet: true,
        });
      }
      setReady(true);
    }
    void start().catch(() => setFailed(true));
  }, [config]);
  if (failed) return <p role="alert">Development mocks could not start. Reload the portal.</p>;
  return ready ? (
    <LocaleProvider fetcher={packs}>
      <ApiStoreProvider>
        <ToastProvider>
          <SessionProvider waitForLocation>
            <ApiErrorToasts />
            <Shell />
          </SessionProvider>
        </ToastProvider>
      </ApiStoreProvider>
    </LocaleProvider>
  ) : (
    <p role="status">Starting portal…</p>
  );
}
applyCachedBrand();
createRoot(document.getElementById("root")!).render(
  <ThemeModeProvider>
    <ConfigGate>{(config) => <Start config={config} />}</ConfigGate>
  </ThemeModeProvider>,
);
