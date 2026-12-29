import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import {
  Alert,
  Button,
  LocaleProvider,
  Stack,
  ThemeModeProvider,
  ToastProvider,
  Typography,
  createPackFetcher,
  usePackMessages,
  type PackFetcher,
} from "@rd/ui";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ApiError, createApi, type KycGrant, type Staff } from "./api";
import { AuthCard, AuthForm } from "./auth";
import { CaseReview } from "./CaseReview";
import { Frame, type PageLink } from "./Frame";
import { Loading, RequestError, useQuery, useSubmission } from "./forms";
import { messages as bundledMessages } from "./messages";
import { ProfileEdit } from "./ProfileEdit";
import { QuickUpload } from "./QuickUpload";
import { ToolPage } from "./Tools";
import { Reports } from "./Reports";
import { Dashboard, Officers, OpenCases, Queue } from "./Worklists";

const tools: (PageLink & { grant: KycGrant })[] = [
  { path: "/agent-crm", label: "Agent CRM", grant: "kyc_crm_agent" },
  { path: "/agent-profile", label: "Agent profile edit", grant: "kyc_profile_edit" },
  { path: "/update-agent", label: "Update agent details", grant: "kyc_profile_edit" },
  {
    path: "/document-verification",
    label: "Document verification",
    grant: "kyc_document_verification",
  },
];

function AccessDenied({ home }: { home?: string }) {
  const m = usePackMessages("kyc.messages", bundledMessages);
  return (
    <Stack gap={2}>
      <Typography component="h1" variant="h1">
        {m.denied}
      </Typography>
      <Typography>
        {home
          ? "Your staff account does not have access to this page."
          : "Ask your administrator for access to the KYC portal."}
      </Typography>
      {home && (
        <Button
          data-testid="kyc-home-back"
          component={Link}
          to={home}
          variant="outlined"
          sx={{ alignSelf: "start" }}
        >
          Back to KYC home
        </Button>
      )}
    </Stack>
  );
}

const OutcomeHost = lazy(() => import("./OutcomeHost"));

export function App({
  adminApiUrl,
  releaseId,
  packFetcher,
}: {
  adminApiUrl: string;
  releaseId?: string;
  packFetcher?: PackFetcher;
}) {
  const m = usePackMessages("kyc.messages", bundledMessages);
  const fetcher = useMemo(
    () => packFetcher ?? createPackFetcher(`${adminApiUrl}/kyc/i18n/v1`, "kyc"),
    [adminApiUrl, packFetcher],
  );
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState<Staff | null>();
  const [expired, setExpired] = useState(false);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const endSession = useCallback(() => {
    setExpired(true);
    setSession(null);
    setPasswordRequired(false);
  }, []);
  const api = useMemo(
    () => createApi(adminApiUrl, endSession, () => setPasswordRequired(true)),
    [adminApiUrl, endSession],
  );
  const restored = useQuery(api.me);
  const loggedOut =
    restored.error instanceof ApiError && [401, 403].includes(restored.error.status);
  const denied =
    session === undefined && restored.error instanceof ApiError && restored.error.status === 403;
  const staff = session === undefined ? (restored.data ?? (loggedOut ? null : undefined)) : session;
  const mustChange = staff && (staff.mustChange || passwordRequired);
  const logout = useSubmission();

  function signOut() {
    void logout.run(async () => {
      await api.logout();
      setExpired(false);
      setPasswordRequired(false);
      setSession(null);
    });
  }

  function signedIn(profile: Staff) {
    logout.clear();
    setExpired(false);
    setPasswordRequired(false);
    setSession(profile);
  }

  const officer = !!staff && !mustChange && staff.role === "kyc_officer";
  const manager = !!staff && !mustChange && staff.role === "kyc_manager";
  const granted =
    staff && !mustChange ? tools.filter((tool) => staff.grants?.includes(tool.grant)) : [];
  const pages: PageLink[] = [
    ...(officer
      ? [
          { path: "/officer/queue", label: "My queue" },
          { path: "/officer/report", label: "My report" },
        ]
      : []),
    ...(manager
      ? [
          { path: "/manager/dashboard", label: "Dashboard" },
          { path: "/manager/open", label: "Open cases" },
          { path: "/manager/report", label: "Report" },
          { path: "/manager/officers", label: "Officers activity" },
        ]
      : []),
    ...granted.map((page) => ({ ...page, tools: true })),
  ];
  const home = pages[0]?.path;

  const staffId = staff && !mustChange ? staff.email || staff.id : undefined;

  return (
    <ThemeModeProvider>
      <LocaleProvider fetcher={fetcher}>
        <ToastProvider>
          <Suspense fallback={null}>
            <OutcomeHost staffId={staffId} releaseId={releaseId} />
          </Suspense>
          <Frame
            pathname={pathname}
            pages={pages}
            staff={staff}
            signOut={staff ? signOut : undefined}
            signingOut={logout.busy}
            onNavigate={navigate}
          >
            {!!staff && !!logout.error && (
              <Alert
                severity="error"
                sx={{ mb: 2 }}
                action={
                  <Button data-testid="kyc-auth-retry" onClick={signOut}>
                    {m.retry}
                  </Button>
                }
              >
                {m.unavailable}
              </Alert>
            )}
            {staff === undefined ? (
              <AuthCard>
                {restored.error ? (
                  <RequestError error={restored.error} retry={restored.reload} />
                ) : (
                  <Loading />
                )}
              </AuthCard>
            ) : !staff || mustChange ? (
              <Routes>
                <Route
                  path={staff ? "/password/change" : "/login"}
                  element={
                    <AuthForm
                      key={staff ? "change" : "login"}
                      api={api}
                      onSignedIn={signedIn}
                      mustChange={!!mustChange}
                      expired={!staff && expired}
                      denied={denied}
                    />
                  }
                />
                <Route
                  path="*"
                  element={<Navigate replace to={staff ? "/password/change" : "/login"} />}
                />
              </Routes>
            ) : (
              <Routes>
                <Route
                  path="/"
                  element={home ? <Navigate replace to={home} /> : <AccessDenied />}
                />
                <Route path="/login" element={<Navigate replace to="/" />} />
                <Route path="/password/change" element={<Navigate replace to="/" />} />
                {officer && (
                  <>
                    <Route path="/officer/queue" element={<Queue api={api} />} />
                    <Route
                      path="/officer/report"
                      element={<Reports key="officer" api={api} manager={false} />}
                    />
                    <Route
                      path="/officer/cases/:caseId"
                      element={<CaseReview api={api} staff={staff} mode="queue" />}
                    />
                    <Route
                      path="/officer/report/cases/:caseId"
                      element={<CaseReview api={api} staff={staff} mode="history" />}
                    />
                  </>
                )}
                {manager && (
                  <>
                    <Route path="/manager/dashboard" element={<Dashboard api={api} />} />
                    <Route path="/manager/open" element={<OpenCases api={api} />} />
                    <Route path="/manager/officers" element={<Officers api={api} />} />
                    <Route
                      path="/manager/report"
                      element={<Reports key="manager" api={api} manager />}
                    />
                    <Route
                      path="/manager/cases/:caseId"
                      element={<CaseReview api={api} staff={staff} mode="manager" />}
                    />
                  </>
                )}
                {granted.map((page) => (
                  <Route
                    key={page.path}
                    path={page.path}
                    element={
                      page.path === "/agent-profile" ? (
                        <ProfileEdit api={api} />
                      ) : page.path === "/update-agent" ? (
                        <QuickUpload api={api} />
                      ) : (
                        <ToolPage
                          key={page.path}
                          api={api}
                          grant={page.grant}
                          title={page.label}
                          reviewBase={manager ? "/manager" : officer ? "/officer" : undefined}
                          canEditProfile={!!staff?.grants?.includes("kyc_profile_edit")}
                        />
                      )
                    }
                  />
                ))}
                <Route path="*" element={<AccessDenied home={home} />} />
              </Routes>
            )}
          </Frame>
        </ToastProvider>
      </LocaleProvider>
    </ThemeModeProvider>
  );
}
