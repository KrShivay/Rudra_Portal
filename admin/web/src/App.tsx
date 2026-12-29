import { lazy, Suspense, useEffect, useMemo } from "react";
import {
  Alert,
  Button,
  LocaleProvider,
  ThemeModeProvider,
  ToastProvider,
  Typography,
  createPackFetcher,
  usePackMessages,
  type PackFetcher,
} from "@rd/ui";
import { Navigate, Route, Routes } from "react-router-dom";
import { api, useGetAdminAuthV1MeQuery } from "./api/generated-api";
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
import { messages as bundledMessages } from "./messages";
import { signedIn, useAdminDispatch, useProfile } from "./store";

import { onboardingConfigPath } from "./onboarding-config/access";
import { languagesPath } from "./i18n/access";
import { sdkConfigPath } from "./sdk-config/access";
import { attendancePath } from "./attendance/access";
import { can, firstPermittedPath, rolesPath } from "./roles/access";
import {
  employeesPath,
  hierarchyPath,
  leadOptionsPath,
  overduePath,
  reportsPath,
} from "./sales/access";

const OnboardingConfigPage = lazy(() => import("./onboarding-config/page"));
// Group related lazy pages so their shared UI and messages compress together.
const AuthSettingsPage = lazy(() => import(/* webpackChunkName: "settings" */ "./auth-settings"));
const SecuritySettingsPage = lazy(
  () => import(/* webpackChunkName: "settings" */ "./security-settings"),
);
const DefaultServicesPage = lazy(
  () => import(/* webpackChunkName: "settings" */ "./default-services"),
);
const ServiceSwitchesPage = lazy(
  () => import(/* webpackChunkName: "settings" */ "./service-switches"),
);
const KycReasonsPage = lazy(() => import(/* webpackChunkName: "settings" */ "./kyc-reasons"));
const RequestLookupPage = lazy(() => import("./request-lookup"));
const LanguagesPage = lazy(() => import(/* webpackChunkName: "settings" */ "./i18n/page"));
const SdkConfigPage = lazy(() => import("./sdk-config/page"));
const RolesPage = lazy(() => import(/* webpackChunkName: "staff" */ "./roles/page"));
const AttendancePage = lazy(() => import(/* webpackChunkName: "staff" */ "./attendance/page"));
const SalesPages = lazy(() => import(/* webpackChunkName: "staff" */ "./sales/pages"));

export function App({
  adminApiUrl,
  releaseId,
  packFetcher,
}: {
  adminApiUrl: string;
  releaseId?: string;
  packFetcher?: PackFetcher;
}) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const fetcher = useMemo(
    () => packFetcher ?? createPackFetcher(`${adminApiUrl}/admin/i18n/v1/public`, "admin"),
    [adminApiUrl, packFetcher],
  );
  const dispatch = useAdminDispatch();
  const profile = useProfile();
  const me = useGetAdminAuthV1MeQuery(undefined, { skip: profile !== undefined });
  const logout = useSubmission();

  useEffect(() => {
    if (profile === undefined && me.data) dispatch(signedIn(me.data));
    if (profile === null) dispatch(api.util.resetApiState());
  }, [dispatch, profile, me.data]);

  function signOut() {
    void logout.run(async () => {
      await dispatch(
        api.endpoints.postAdminAuthV1Logout.initiate(undefined, { track: false }),
      ).unwrap();
      dispatch(sessionEnded());
    });
  }

  const landingPath = firstPermittedPath(profile);
  return (
    <ThemeModeProvider>
      <LocaleProvider fetcher={fetcher}>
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
                  element={
                    <Navigate replace to={profile === null ? "/login" : "/password/change"} />
                  }
                />
              </Routes>
            ) : (
              <Routes>
                <Route path="/" element={<Navigate replace to={landingPath} />} />
                <Route path="/login" element={<Navigate replace to="/" />} />
                <Route path="/password/change" element={<Navigate replace to="/" />} />
                {can(profile, "admin.auth-settings.read") && (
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
                )}
                {can(profile, "admin.security-settings.read") && (
                  <Route
                    path="/settings/security"
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-security-settings-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SecuritySettingsPage />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.default-services.read") && (
                  <Route
                    path="/settings/default-services"
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-default-services-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <DefaultServicesPage
                          canEdit={can(profile, "admin.default-services.edit")}
                        />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.services.read") && (
                  <Route
                    path="/settings/services"
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-services-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <ServiceSwitchesPage
                          canManage={can(profile, "admin.services.manage")}
                          canFindAgents={can(profile, "admin.agents.read")}
                        />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "kyc.reasons.manage") && (
                  <Route
                    path="/settings/kyc-reasons"
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-kyc-reasons-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <KycReasonsPage />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.users.read") && (
                  <Route path="/users" element={<Users profile={profile} />} />
                )}
                {can(profile, "admin.credit-accounts.manage") && (
                  <Route path="/credit/accounts" element={<BankAccounts />} />
                )}
                {can(profile, "admin.agents.read") && (
                  <>
                    <Route path="/agents" element={<Agents profile={profile} />} />
                    <Route path="/agents/:id" element={<AgentDetail profile={profile} />} />
                  </>
                )}
                {can(profile, "support.tickets.read") && (
                  <Route
                    path="/support"
                    element={<SupportTickets canAct={can(profile, "support.tickets.reply")} />}
                  />
                )}
                {can(profile, "support.tickets.read") && (
                  <Route
                    path="/request-lookup"
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-request-lookup-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <RequestLookupPage />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.iibf.read") && (
                  <Route
                    path="/iibf"
                    element={<IibfCertificates canReview={can(profile, "admin.iibf.review")} />}
                  />
                )}
                {can(profile, "admin.credit-requests.read") && (
                  <Route
                    path="/credit/requests"
                    element={
                      <CreditRequests
                        canDecide={can(profile, "admin.credit-requests.decide")}
                        adminApiUrl={adminApiUrl}
                      />
                    }
                  />
                )}
                {(can(profile, "kyc.cases.read") ||
                  can(profile, "kyc.cases.mine") ||
                  can(profile, "kyc.cases.manage")) && (
                  <Route
                    path="/kyc-account"
                    element={<Alert severity="info">Use the KYC portal to review cases.</Alert>}
                  />
                )}
                {can(profile, "admin.onboarding-config.read") && (
                  <Route
                    path={onboardingConfigPath}
                    element={
                      <Suspense fallback={<Typography role="status">{m.loading}</Typography>}>
                        <OnboardingConfigPage
                          canManage={can(profile, "admin.onboarding-config.edit")}
                        />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.i18n.read") && (
                  <Route
                    path={languagesPath}
                    element={
                      <Suspense fallback={<Typography role="status">{m.loading}</Typography>}>
                        <LanguagesPage canManage={can(profile, "admin.i18n.translate")} />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.sdk-config.read") && (
                  <Route
                    path={sdkConfigPath}
                    element={
                      <Suspense fallback={<Typography role="status">{m.loading}</Typography>}>
                        <SdkConfigPage canManage={can(profile, "admin.sdk-config.edit")} />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.roles.manage") && (
                  <Route
                    path={rolesPath}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-roles-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <RolesPage />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.attendance.read") && (
                  <Route
                    path={attendancePath}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-attendance-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <AttendancePage />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.sdk-options.edit") && (
                  <Route
                    path={leadOptionsPath}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-lead-options-route-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SalesPages page="leadOptions" profile={profile} />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.employees.read") && (
                  <Route
                    path={employeesPath}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-employees-route-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SalesPages page="employees" profile={profile} />
                      </Suspense>
                    }
                  />
                )}
                <Route
                  path={`${employeesPath}/import`}
                  element={
                    can(profile, "admin.employees.manage") ? (
                      <Suspense
                        fallback={
                          <Typography
                            role="status"
                            data-testid="admin-employee-import-route-loading"
                          >
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SalesPages page="import" profile={profile} />
                      </Suspense>
                    ) : (
                      <Navigate replace to={landingPath} />
                    )
                  }
                />
                {can(profile, "admin.sdk-options.edit") && (
                  <Route
                    path={leadOptionsPath}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-lead-options-route-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SalesPages page="leadOptions" profile={profile} />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.employees.read") && (
                  <Route
                    path={`${employeesPath}/:id`}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-employee-route-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SalesPages page="employee" profile={profile} />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.hierarchy.read") && (
                  <Route
                    path={hierarchyPath}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-hierarchy-route-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SalesPages page="hierarchy" profile={profile} />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.report-config.read") &&
                  [reportsPath, reportsPath + "/new", reportsPath + "/:reportId"].map((path) => (
                    <Route
                      key={path}
                      path={path}
                      element={
                        <Suspense
                          fallback={
                            <Typography role="status" data-testid="admin-reports-route-loading">
                              {m.loading}
                            </Typography>
                          }
                        >
                          <SalesPages page="reports" profile={profile} />
                        </Suspense>
                      }
                    />
                  ))}
                {can(profile, "admin.overdue.read") && (
                  <Route
                    path={overduePath}
                    element={
                      <Suspense
                        fallback={
                          <Typography role="status" data-testid="admin-overdue-route-loading">
                            {m.loading}
                          </Typography>
                        }
                      >
                        <SalesPages page="overdue" profile={profile} />
                      </Suspense>
                    }
                  />
                )}
                {can(profile, "admin.content.manage") && (
                  <>
                    <Route path="/banners" element={<Content kind="banners" key="banners" />} />
                    <Route path="/notices" element={<Content kind="notices" key="notices" />} />
                  </>
                )}
                {can(profile, "admin.incidents.manage") && (
                  <Route path="/incidents" element={<Incidents />} />
                )}
                {can(profile, "admin.downloads.manage") && (
                  <Route path="/downloads" element={<Downloads />} />
                )}
                <Route path="*" element={<Navigate replace to={landingPath} />} />
              </Routes>
            )}
          </AdminFrame>
        </ToastProvider>
      </LocaleProvider>
    </ThemeModeProvider>
  );
}
