import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import {
  ApiStoreProvider,
  ConfigGate,
  SessionProvider,
  useTransactionEvents,
  type AppConfig,
} from "@rd/platform";
import { Container, ThemeProvider } from "@rd/ui";
import { routes } from "./routes";
async function start(config: AppConfig) {
  if (process.env.NODE_ENV === "development" && config.flags.mockApi) {
    const { setupWorker } = await import("msw/browser");
    const { createHandlers } = await import("@rd/api-client/mocks");
    await setupWorker(...createHandlers(config.apiUrl)).start({
      onUnhandledRequest: "bypass",
      quiet: true,
    });
    await fetch(config.apiUrl.replace(/\/$/, "") + "/v1/login", { method: "POST" });
  }
}
function CreditRouter({ router }: { router: ReturnType<typeof createBrowserRouter> }) {
  useTransactionEvents();
  return <RouterProvider router={router} />;
}
function Standalone({ config }: { config: AppConfig }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void start(config).then(
      () => setReady(true),
      () => setFailed(true),
    );
  }, [config]);
  const [router] = useState(() =>
    createBrowserRouter([...routes.routes, { path: "/", lazy: routes.routes[0].lazy }]),
  );
  if (failed) return <p role="alert">Development mocks could not start.</p>;
  return ready ? (
    <ApiStoreProvider>
      <SessionProvider>
        <CreditRouter router={router} />
      </SessionProvider>
    </ApiStoreProvider>
  ) : (
    <p role="status">Starting wallet funding…</p>
  );
}
createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <Container sx={{ py: 5 }}>
      <ConfigGate>{(config) => <Standalone config={config} />}</ConfigGate>
    </Container>
  </ThemeProvider>,
);
