import { lazy, Suspense, useEffect } from "react";
import { Alert, Button, Stack, ThemeModeProvider, ToastProvider, Typography } from "@rd/ui";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { api, useGetV1MeQuery } from "./api/generated-api";
import { sessionEnded } from "./api/base-api";
import { AdminFrame } from "./AdminFrame";
import OutcomeHost from "./OutcomeHost";
import { AuthCard, AuthForm } from "./auth";
import { Agents, AgentDetail } from "./agents";
import { Content } from "./content";
import { CreditRequests } from "./credit-requests";
import { Downloads } from "./downloads";
import { IibfCertificates } from "./iibf";
import { Incidents } from "./incidents";
import { SupportTickets } from "./support";
import { BankAccounts } from "./bank-accounts";
import { Users } from "./users";
import { QueryError, useSubmission } from "./forms";
import { messages as m } from "./messages";
import { signedIn, useAdminDispatch, useProfile } from "./store";

import { canViewOnboardingConfig, onboardingConfigPath } from "./onboarding-config/access";
import { canViewLanguages, languagesPath } from "./i18n/access";
import { canViewSdkConfig, sdkConfigPath } from "./sdk-config/access";

const OnboardingConfigPage = lazy(() => import("./onboarding-config/page"));
const AuthSettingsPage = lazy(() => import("./auth-settings"));
const LanguagesPage = lazy(() => import("./i18n/page"));
const SdkConfigPage = lazy(() => import("./sdk-config/page"));

export function App({ adminApiUrl, releaseId }: { adminApiUrl: string; releaseId?: string }) {
  const dispatch = useAdminDispatch();
  const profile = useProfile();
  const me = useGetV1MeQuery(undefined, { skip: profile !== undefined });
  const logout = useSubmission();

  useEffect(() => {
    if (profile === undefined && me.data) dispatch(signedIn(me.data));
    if (profile === null) dispatch(api.util.resetApiState());
  }, [dispatch, profile, me.data]);

  function signOut() {
    void logout.run(async () => {
      await dispatch(api.endpoints.postV1Logout.initiate(undefined, { track: false })).unwrap();
      dispatch(sessionEnded());
    });
  }

  const operationsRole =
    profile?.role === "manager" || profile?.role === "officer" || profile?.role === "support"
      ? profile.role
      : undefined;
  return (
    <ThemeModeProvider>
      <ToastProvider>
        <OutcomeHost releaseId={releaseId} />
        <AdminFrame profile={profile} signOut={signOut} signingOut={logout.busy}>
          {logout.error && (
            <Alert
              severity="error"
              action={
                <Button data-testid="admin-auth-retry" onClick={signOut}>
                  {m.retry}
                </Button>
              }
            >
              {logout.error.text}
            </Alert>
          )}
          {profile === undefined ? (
            <AuthCard>
              {me.isError ? (
                <QueryError error={me.error} retry={me.refetch} />
              ) : (
                <Typography role="status">{m.loading}</Typography>
              )}
            </AuthCard>
          ) : profile === null || profile.mustChange ? (
            <Routes>
              {profile === null ? (
                <Route path="/login" element={<AuthForm key="login" />} />
              ) : (
                <Route path="/password/change" element={<AuthForm key="change" mustChange />} />
              )}
              <Route
                path="*"
                element={<Navigate replace to={profile === null ? "/login" : "/password/change"} />}
              />
            </Routes>
          ) : (
            <Routes>
              <Route
                path="/"
                element={
                  <Navigate
                    replace
                    to={
                      profile.role === "admin"
                        ? "/users"
                        : operationsRole
                          ? "/credit/requests"
                          : "/kyc-account"
                    }
                  />
                }
              />
              <Route path="/login" element={<Navigate replace to="/" />} />
              <Route path="/password/change" element={<Navigate replace to="/" />} />
              {profile.role === "admin" ? (
                <>
                  <Route
                    path="/settings/auth"
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-auth-settings-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <AuthSettingsPage />
                      </Suspense>
                    }
                  />
                  <Route path="/users" element={<Users profile={profile} />} />
                  <Route path="/credit/accounts" element={<BankAccounts />} />
                </>
              ) : operationsRole ? (
                <>
                  <Route path="/agents" element={<Agents role={operationsRole} />} />
                  <Route path="/agents/:id" element={<AgentDetail role={operationsRole} />} />
                  <Route path="/support" element={<SupportTickets role={operationsRole} />} />
                  {profile.role !== "support" && (
                    <Route path="/iibf" element={<IibfCertificates role={operationsRole} />} />
                  )}
                  <Route
                    path="/credit/requests"
                    element={<CreditRequests role={operationsRole} adminApiUrl={adminApiUrl} />}
                  />
                </>
              ) : (
                <Route
                  path="/kyc-account"
                  element={<Alert severity="info">Use the KYC portal to review cases.</Alert>}
                />
              )}
              {canViewOnboardingConfig(profile.role) && (
                <Route
                  path={onboardingConfigPath}
                  element={
                    <Suspense fallback={<Typography role="status">{m.loading}</Typography>}>
                      <OnboardingConfigPage canManage={profile.role === "admin"} />
                    </Suspense>
                  }
                />
              )}
              {canViewLanguages(profile.role) && (
                <Route
                  path={languagesPath}
                  element={
                    <Suspense fallback={<Typography role="status">{m.loading}</Typography>}>
                      <LanguagesPage canManage={profile.role === "admin"} />
                    </Suspense>
                  }
                />
              )}
              {canViewSdkConfig(profile.role) && (
                <Route
                  path={sdkConfigPath}
                  element={
                    <Suspense fallback={<Typography role="status">{m.loading}</Typography>}>
                      <SdkConfigPage canManage={profile.role === "admin"} />
                    </Suspense>
                  }
                />
              )}
              {profile.role === "manager" && (
                <>
                  <Route path="/banners" element={<Content kind="banners" key="banners" />} />
                  <Route path="/notices" element={<Content kind="notices" key="notices" />} />
                </>
              )}
              {(profile.role === "manager" || profile.role === "support") && (
                <Route path="/incidents" element={<Incidents />} />
              )}
              {(profile.role === "admin" || profile.role === "manager") && (
                <Route path="/downloads" element={<Downloads />} />
              )}
              <Route
                path="*"
                element={
                  <Stack spacing={2}>
                    <Typography component="h1" variant="h1">
                      {m.notFound}
                    </Typography>
                    <Button
                      data-testid="admin-route-back"
                      component={Link}
                      to="/"
                      sx={{ alignSelf: "start" }}
                    >
                      {m.back}
                    </Button>
                  </Stack>
                }
              />
            </Routes>
          )}
        </AdminFrame>
      </ToastProvider>
    </ThemeModeProvider>
  );
}
