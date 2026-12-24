import { usePlatformMessages } from "./i18n";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, createMemoryRouter, RouterProvider } from "react-router-dom";
import { Container, ThemeProvider, ToastProvider } from "@rd/ui";
import { ApiErrorToasts } from "./ApiErrorToasts";
import { ConfigGate, type AppConfig, type RemoteRoutes } from "./index";
import { ApiStoreProvider, SessionProvider } from "./session";
import { useTransactionEvents } from "./transaction-events";

async function startMocks(config: AppConfig, autoLogin: boolean) {
  if (process.env.NODE_ENV === "development" && config.flags.mockApi) {
    const { setupWorker } = await import("msw/browser");
    const { createHandlers } = await import("@rd/api-client/mocks");
    await setupWorker(...createHandlers(config.apiUrl)).start({
      onUnhandledRequest: "bypass",
      quiet: true,
    });
    if (autoLogin) {
      await fetch(config.apiUrl.replace(/\/$/, "") + "/portal/auth/v1/login", { method: "POST" });
    }
  }
}

function TransactionEventsBridge() {
  useTransactionEvents();
  return null;
}

export type StandaloneAppProps = {
  routes: RemoteRoutes;
  label: string;
  autoLogin?: boolean;
  transactionEvents?: boolean;
  apiErrorToasts?: boolean;
  fetcher?: typeof fetch;
  initialEntries?: string[];
};

function StandaloneShell({
  config,
  routes,
  label,
  autoLogin = true,
  transactionEvents = true,
  apiErrorToasts = true,
  initialEntries,
}: StandaloneAppProps & { config: AppConfig }) {
  const msg = usePlatformMessages();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void startMocks(config, autoLogin).then(
      () => {
        if (active) setReady(true);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [config, autoLogin]);
  const [router] = useState(() => {
    const routeObjects = routes.routes[0]
      ? [...routes.routes, { path: "/", lazy: routes.routes[0].lazy }]
      : routes.routes;
    return initialEntries
      ? createMemoryRouter(routeObjects, { initialEntries })
      : createBrowserRouter(routeObjects);
  });
  if (failed) return <p role="alert">{msg.mocksUnavailable}</p>;
  return ready ? (
    <ApiStoreProvider>
      <SessionProvider>
        {transactionEvents && <TransactionEventsBridge />}
        {apiErrorToasts && <ApiErrorToasts />}
        <RouterProvider router={router} />
      </SessionProvider>
    </ApiStoreProvider>
  ) : (
    <p role="status">Starting {label}…</p>
  );
}

/** Boots a standalone remote with portal config, theme, API store, session, and error dialogs. */
export function StandaloneApp({ fetcher, ...props }: StandaloneAppProps) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <Container component="main" sx={{ py: 5 }}>
          <ConfigGate fetcher={fetcher}>
            {(config) => <StandaloneShell config={config} {...props} />}
          </ConfigGate>
        </Container>
      </ToastProvider>
    </ThemeProvider>
  );
}

/** Mounts a standalone remote application into the target DOM root element. */
export function renderStandalone(
  options: StandaloneAppProps,
  container: Element | null = document.getElementById("root"),
) {
  if (!container) throw new Error("Standalone root element #root was not found");
  createRoot(container).render(<StandaloneApp {...options} />);
}
