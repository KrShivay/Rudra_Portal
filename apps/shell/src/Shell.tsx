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
  LocationGate,
  RequireActive,
  RequireAnonymous,
  RequirePending,
  useAppConfig,
  useRegistrationRedirect,
  useSession,
} from "@rd/platform";
import { useGetProfileTermsQuery } from "@rd/api-client";
import { LoginPage, FactorPage, SetupPage } from "./auth/screens";
import { TermsPage } from "./auth/TermsPage";
import { termsMessages } from "./auth/messages";
import { PasswordRecoveryPage, PinRecoveryPage } from "./auth/recovery";
import { Alert, Box, Button, EmptyState, PageHeader, Paper, Stack, Typography } from "@rd/ui";
import { Layout, profilePages } from "./Layout";
import { downloadsPage, kycPage, profileSectionPages } from "./navigation";
import { legalPages, supportPage, type LegalDocument } from "./support/links";
import {
  loadRemoteRoutes,
  reloadRemoteRoutes,
  type LoadedRemote,
  type RemoteRuntime,
} from "./remotes";
import { useLanguage } from "@rd/ui";
import { reportError, setActiveRemote } from "./observability";
import { locationMessages, shellMessages } from "./messages";

type RetryRemote = (name: string) => Promise<boolean>;
type RemoteErrorProps = { name?: string; retry?: RetryRemote; testId?: string };
type BoundaryProps = PropsWithChildren<RemoteErrorProps>;
class RemoteBoundary extends Component<BoundaryProps, { failed: boolean; referenceId: string }> {
  state = { failed: false, referenceId: "" };
  componentDidMount() {
    if (this.props.name) setActiveRemote(this.props.name);
  }
  componentWillUnmount() {
    if (this.props.name) setActiveRemote(undefined);
  }
  static getDerivedStateFromError() {
    return { failed: true, referenceId: crypto.randomUUID() };
  }
  componentDidCatch(error: Error) {
    reportError(error, this.state.referenceId);
  }
  render(): ReactNode {
    return this.state.failed ? (
      <RemoteError
        name={this.props.name}
        retry={this.props.retry}
        testId={this.props.testId}
        referenceId={this.state.referenceId}
        onRetry={() => this.setState({ failed: false })}
      />
    ) : (
      this.props.children
    );
  }
}

function RemoteError({
  name,
  retry,
  testId,
  referenceId,
  onRetry,
}: RemoteErrorProps & { referenceId?: string; onRetry?: () => void }) {
  const { language } = useLanguage();
  const message = shellMessages[language];
  const [fallbackReferenceId] = useState(() => crypto.randomUUID());
  const displayedReferenceId = referenceId ?? fallbackReferenceId;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!referenceId) reportError(new Error("Remote view failed"), fallbackReferenceId, name);
  }, [fallbackReferenceId, name, referenceId]);
  async function retryPage() {
    if (busy) return;
    setBusy(true);
    try {
      const recovered = retry && name ? await retry(name) : true;
      if (recovered) onRetry?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2} alignItems="flex-start">
      <PageHeader title={message.errorTitle} />
      <Box sx={{ width: "100%" }}>
        <Alert
          severity="error"
          variant="outlined"
          data-testid={testId ?? (name ? `shell-remote-error-${name}` : "shell-error-boundary")}
        >
          <Stack spacing={1} alignItems="flex-start">
            <Typography component="p" fontWeight={700}>
              {message.errorTitle}
            </Typography>
            <Typography variant="body2" role={busy ? "status" : undefined}>
              {busy ? message.errorRetry : message.remoteError}
            </Typography>
            <Typography variant="caption">
              {message.errorReference}: {displayedReferenceId}
            </Typography>
            <Button
              variant="outlined"
              data-testid="shell-error-retry"
              onClick={() => void retryPage()}
            >
              {message.errorRetry}
            </Button>
          </Stack>
        </Alert>
      </Box>
      {name && (
        <Button component={Link} to="/" data-testid="shell-error-home">
          {language === "hi" ? "होम पर जाएँ" : "Go to home"}
        </Button>
      )}
    </Stack>
  );
}

function NotFound() {
  return (
    <Stack spacing={2} alignItems="flex-start">
      <PageHeader title="Page not found" />
      <Paper variant="outlined" sx={{ width: "100%" }}>
        <EmptyState testId="shell-not-found-empty" title="This page is unavailable">
          Check the address or return to the dashboard.
        </EmptyState>
      </Paper>
      <Button component={Link} to="/" variant="contained" data-testid="shell-not-found-home">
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
function ShellLocationGate() {
  const { language } = useLanguage();
  return (
    <LocationGate messages={locationMessages[language]}>
      <Outlet />
    </LocationGate>
  );
}
// Agents who still owe a PIN, TPIN or password change are held on the setup screen,
// then on the terms of use until the current version is accepted.
function RequireSetup({ children }: PropsWithChildren) {
  const session = useSession();
  const { language } = useLanguage();
  const active = session.status === "active";
  const setupDue = active && session.required.length > 0;
  const terms = useGetProfileTermsQuery(undefined, { skip: !active || setupDue });
  const document = terms.data?.documents.find((item) => item.document === "terms");
  const termsDue = document !== undefined && document.acceptedVersion !== document.currentVersion;
  useRegistrationRedirect(
    active && !setupDue && !terms.isLoading && !termsDue ? session.agent.redirect : null,
  );
  if (setupDue) return <Navigate to="/setup" replace />;
  if (terms.isLoading)
    return (
      <p role="status" aria-busy="true">
        {termsMessages[language].loading}
      </p>
    );
  if (termsDue)
    return (
      <TermsPage
        version={document.currentVersion}
        updated={document.acceptedVersion !== null}
        onChanged={() => void terms.refetch()}
      />
    );
  // A failed check does not lock the agent out; the next load asks again.
  return <>{children}</>;
}
function createShellRoutes(remotes: LoadedRemote[], retry: RetryRemote): RouteObject[] {
  const children: RouteObject[] = remotes.flatMap((remote): RouteObject[] => {
    const error = (
      <RemoteError name={remote.name} retry={retry} testId={`shell-remote-error-${remote.name}`} />
    );
    if (remote.failed)
      return [
        `/${remote.name}/*`,
        ...(remote.name === "dashboard"
          ? [
              "/statement",
              "/profile/security",
              "/refunds",
              "/commission",
              "/subagents/*",
              ...[...profilePages, ...profileSectionPages, downloadsPage, kycPage].map(
                (p) => p.path,
              ),
            ]
          : []),
      ].map((path) => ({ path, element: error }));
    return [
      {
        element: (
          <RemoteBoundary
            name={remote.name}
            retry={retry}
            testId={`shell-remote-error-${remote.name}`}
          >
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
      element: <ShellLocationGate />,
      children: [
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
              lazy: async () => ({
                Component: (await import("./support/SupportPage")).SupportPage,
              }),
            },
            {
              path: "*",
              element: <NotFound />,
            },
          ],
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
      if (!active || !remote || remote.failed) return false;
      remotes = remotes.map((item) => (item.name === name ? remote : item));
      install();
      return true;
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
    <RemoteBoundary testId="shell-error-boundary" key={view.revision}>
      <RouterProvider router={view.router} />
    </RemoteBoundary>
  ) : (
    <p role="status">Loading pages…</p>
  );
}
