import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { subscribeApiErrors } from "@rd/api-client";
import {
  ApiStoreProvider,
  ConfigGate,
  describeApiError,
  isInlineApiError,
  SessionProvider,
  useTransactionEvents,
  type AppConfig,
} from "@rd/platform";
import { Container, ThemeProvider, ToastProvider, useToast } from "@rd/ui";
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
function RechargeRouter({ router }: { router: ReturnType<typeof createBrowserRouter> }) {
  useTransactionEvents();
  const { notify } = useToast();
  useEffect(
    () =>
      subscribeApiErrors((error) => {
        if (!isInlineApiError(error)) notify({ message: describeApiError(error).message });
      }),
    [notify],
  );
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
        <RechargeRouter router={router} />
      </SessionProvider>
    </ApiStoreProvider>
  ) : (
    <p role="status">Starting recharge…</p>
  );
}
createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <ToastProvider>
      <Container component="main" sx={{ py: 5 }}>
        <ConfigGate>{(config) => <Standalone config={config} />}</ConfigGate>
      </Container>
    </ToastProvider>
  </ThemeProvider>,
);
