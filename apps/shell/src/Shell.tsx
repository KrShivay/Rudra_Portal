import { Component, useEffect, useState, type PropsWithChildren, type ReactNode } from "react";
import {
  createBrowserRouter,
  Link,
  createMemoryRouter,
  Navigate,
  Outlet,
  RouterProvider,
  type RouteObject,
} from "react-router-dom";
import {
  RequireActive,
  RequireAnonymous,
  RequirePending,
  useAppConfig,
  useSession,
} from "@rd/platform";
import { LoginPage, FactorPage, SetupPage } from "./auth/screens";
import { PasswordRecoveryPage, PinRecoveryPage } from "./auth/recovery";
import {
  Alert,
  Box,
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Paper,
  Stack,
  Typography,
} from "@rd/ui";
import { Layout, profilePages } from "./Layout";
import { downloadsPage, kycPage, profileSectionPages } from "./navigation";
import { legalPages, supportPage, type LegalDocument } from "./support/links";
import {
  loadRemoteRoutes,
  reloadRemoteRoutes,
  type LoadedRemote,
  type RemoteRuntime,
} from "./remotes";

type RetryRemote = (name: string) => Promise<void>;
type RemoteErrorProps = { name: string; retry: RetryRemote };
class RemoteBoundary extends Component<PropsWithChildren<RemoteErrorProps>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render(): ReactNode {
    return this.state.failed ? (
      <RemoteError name={this.props.name} retry={this.props.retry} />
    ) : (
      this.props.children
    );
  }
}

function RemoteError({ name, retry }: RemoteErrorProps) {
  const [busy, setBusy] = useState(false);
  async function retryPage() {
    if (busy) return;
    setBusy(true);
    try {
      await retry(name);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2} alignItems="flex-start">
      <PageHeader title="Service unavailable" />
      <Box sx={{ width: "100%" }}>
        <ErrorState
          title={`${name === "dashboard" ? "Dashboard" : "This service"} is unavailable.`}
          onRetry={() => void retryPage()}
        >
          <Typography variant="body2" role={busy ? "status" : undefined}>
            {busy ? "Reconnecting…" : "We couldn’t load this page. Try again in a moment."}
          </Typography>
        </ErrorState>
      </Box>
      <Button component={Link} to="/">
        Go to home
      </Button>
    </Stack>
  );
}

function NotFound() {
  return (
    <Stack spacing={2} alignItems="flex-start">
      <PageHeader title="Page not found" />
      <Paper variant="outlined" sx={{ width: "100%" }}>
        <EmptyState title="This page is unavailable">
          Check the address or return to the dashboard.
        </EmptyState>
      </Paper>
      <Button component={Link} to="/" variant="contained">
        Go to home
      </Button>
    </Stack>
  );
}

function RouteError() {
  return (
    <Alert severity="error" role="alert">
      This page could not load. Try another page or reload the portal.
    </Alert>
  );
}
// Agents who still owe a PIN, TPIN or password change are held on the setup screen.
function RequireSetup({ children }: PropsWithChildren) {
  const session = useSession();
  if (session.status === "active" && session.required.length)
    return <Navigate to="/setup" replace />;
  return <>{children}</>;
}
export function createShellRoutes(remotes: LoadedRemote[], retry: RetryRemote): RouteObject[] {
  const children: RouteObject[] = remotes.flatMap((remote): RouteObject[] => {
    const error = <RemoteError name={remote.name} retry={retry} />;
    if (remote.failed)
      return [
        { path: `/${remote.name}/*`, element: error },
        ...(remote.name === "dashboard"
          ? [
              { path: "/statement", element: error },
              ...[
                ...profilePages,
                ...profileSectionPages,
                downloadsPage,
                kycPage,
                { path: "/profile/security" },
                ...["/refunds", "/commission", "/devices", "/subagents/*"].map((path) => ({
                  path,
                })),
              ].map(({ path }) => ({
                path,
                element: error,
              })),
            ]
          : []),
      ];
    return [
      {
        element: (
          <RemoteBoundary name={remote.name} retry={retry}>
            <Outlet />
          </RemoteBoundary>
        ),
        errorElement: error,
        children: remote.contract.routes.map((route) => ({
          ...route,
          errorElement: error,
        })),
      },
    ];
  });
  const failedRemote = remotes.find((remote) => remote.failed);
  const first = remotes.some((remote) =>
    remote.contract?.routes.some(({ path }) => path === "/dashboard"),
  )
    ? "/dashboard"
    : remotes.flatMap((remote) => remote.contract?.services ?? [])[0]?.path;
  return [
    ...Object.entries(legalPages).map(([id, { path }]) => ({
      path,
      lazy: async () => {
        const { LegalPage } = await import("./support/LegalPage");
        return { Component: () => <LegalPage document={id as LegalDocument} /> };
      },
    })),
    {
      path: "/login",
      element: (
        <RequireAnonymous>
          <LoginPage />
        </RequireAnonymous>
      ),
    },
    {
      path: "/recover/password",
      element: (
        <RequireAnonymous>
          <PasswordRecoveryPage />
        </RequireAnonymous>
      ),
    },
    {
      path: "/2fa",
      element: (
        <RequirePending>
          <FactorPage />
        </RequirePending>
      ),
    },
    {
      path: "/recover/pin",
      element: <PinRecoveryPage />,
    },
    {
      path: "/setup",
      element: <SetupPage />,
    },
    {
      element: (
        <RequireActive>
          <RequireSetup>
            <Layout remotes={remotes}>
              <Outlet />
            </Layout>
          </RequireSetup>
        </RequireActive>
      ),
      errorElement: <RouteError />,
      children: [
        {
          index: true,
          element: first ? (
            <Navigate replace to={first} />
          ) : failedRemote ? (
            <RemoteError name={failedRemote.name} retry={retry} />
          ) : (
            <Typography>Choose a page when it becomes available.</Typography>
          ),
        },
        ...children,
        {
          path: supportPage.path,
          lazy: async () => ({ Component: (await import("./support/SupportPage")).SupportPage }),
        },
        {
          path: "*",
          element: <NotFound />,
        },
      ],
    },
  ];
}
export function Shell({
  runtime,
  initialEntries,
}: {
  runtime?: RemoteRuntime;
  initialEntries?: string[];
}) {
  const config = useAppConfig();
  const [view, setView] = useState<{
    router: ReturnType<typeof createBrowserRouter>;
    revision: number;
  }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let current: ReturnType<typeof createBrowserRouter> | undefined;
    let remotes: LoadedRemote[];

    function install() {
      const entries = initialEntries && current ? [current.state.location] : initialEntries;
      const routes = createShellRoutes(remotes, retry);
      current?.dispose();
      current = entries
        ? createMemoryRouter(routes, { initialEntries: entries })
        : createBrowserRouter(routes);
      const router = current;
      setView((old) => ({ router, revision: (old?.revision ?? 0) + 1 }));
    }

    async function retry(name: string) {
      const remote = await reloadRemoteRoutes(name, config, runtime).catch(() => undefined);
      if (!active || !remote || remote.failed) return;
      remotes = remotes.map((item) => (item.name === name ? remote : item));
      install();
    }

    void loadRemoteRoutes(config, runtime).then(
      (loaded) => {
        if (!active) return;
        remotes = loaded;
        install();
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
      current?.dispose();
    };
  }, [config, runtime, initialEntries]);
  if (failed)
    return <Alert severity="error">The portal could not start. Reload to try again.</Alert>;
  return view ? (
    <RouterProvider router={view.router} key={view.revision} />
  ) : (
    <p role="status">Loading pages…</p>
  );
}
