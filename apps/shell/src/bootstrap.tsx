import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ApiStoreProvider, ConfigGate, SessionProvider, type AppConfig } from "@rd/platform";
import { ThemeModeProvider, ToastProvider } from "@rd/ui";
import { ApiErrorToasts } from "./ApiErrorToasts";
import { Shell } from "./Shell";
function Start({ config }: { config: AppConfig }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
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
    <ApiStoreProvider>
      <ToastProvider>
        <ApiErrorToasts />
        <SessionProvider>
          <Shell />
        </SessionProvider>
      </ToastProvider>
    </ApiStoreProvider>
  ) : (
    <p role="status">Starting portal…</p>
  );
}
createRoot(document.getElementById("root")!).render(
  <ThemeModeProvider>
    <ConfigGate>{(config) => <Start config={config} />}</ConfigGate>
  </ThemeModeProvider>,
);
