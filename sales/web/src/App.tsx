import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { Alert, Box, Card, IconButton, Menu, MenuItem, Stack, Typography } from "@mui/material";
import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined";
import ContrastOutlined from "@mui/icons-material/ContrastOutlined";
import { Button, KeyValueList, ThemeModeProvider, useThemeMode } from "@rd/ui";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { LocationGate } from "../../../packages/platform/src/location";
import { createClient, type Client } from "./api";
import type { SalesMeApiResponse as Employee } from "./api/generated-api";
import { LoadingState } from "./components/States";
import { messages, type Messages } from "./messages";
import { SignIn } from "./SignIn";

const ReportsScreen = lazy(() => import("./screens/ReportsScreen"));
const DsrScreen = lazy(() => import("./screens/DsrScreen"));
const DsrDetailScreen = lazy(() => import("./screens/DsrDetailScreen"));
const OverdueScreen = lazy(() => import("./screens/OverdueScreen"));
const OverdueDetailScreen = lazy(() => import("./screens/OverdueDetailScreen"));
const JoinersScreen = lazy(() => import("./screens/JoinersScreen"));
const JoinerDetailScreen = lazy(() => import("./screens/JoinerDetailScreen"));
const TeamScreen = lazy(() => import("./screens/TeamScreen"));
const MemberScreen = lazy(() => import("./screens/MemberScreen"));
const LeadsScreen = lazy(() => import("./screens/LeadsScreen"));
const LeadDetailScreen = lazy(() => import("./screens/LeadDetailScreen"));

function Preferences({ m, toggle }: { m: Messages; toggle: () => void }) {
  const { mode, setMode } = useThemeMode();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button testId="sales-language" onClick={toggle} sx={{ minHeight: 44 }}>
        {m.language}
      </Button>
      <IconButton
        data-testid="sales-theme"
        aria-label={m.theme}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ minWidth: 44, minHeight: 44 }}
      >
        <ContrastOutlined />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        MenuListProps={{ "aria-label": m.theme }}
      >
        {(["light", "dark", "system"] as const).map((v) => (
          <MenuItem
            key={v}
            data-testid={"sales-theme-" + v}
            role="menuitemradio"
            aria-checked={mode === v}
            selected={mode === v}
            sx={{ minHeight: 44 }}
            onClick={() => {
              setMode(v);
              setAnchor(null);
            }}
          >
            {m[v]}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function Account({ user, client, m }: { user: Employee; client: Client; m: Messages }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState<"busy" | "error">();
  return (
    <>
      <Button
        testId="sales-account"
        aria-label={m.account + " " + user.name + " " + user.levelLabel}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(e.currentTarget)}
        startIcon={<AccountCircleOutlined />}
        sx={{
          textAlign: "left",
          overflowWrap: "anywhere",
          textTransform: "none",
          minHeight: 44,
        }}
      >
        <span>
          {user.name}{" "}
          <Typography display="block" variant="caption" color="text.secondary">
            {user.levelLabel}
          </Typography>
        </span>
      </Button>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        MenuListProps={{ "aria-label": m.account }}
      >
        <MenuItem
          data-testid="sales-signout"
          disabled={status === "busy"}
          sx={{ minHeight: 44 }}
          onClick={() => {
            setStatus("busy");
            void client.logout().catch(() => setStatus("error"));
          }}
        >
          {status === "busy" ? m.signingOut : m.signOut}
        </MenuItem>
        {status === "error" && (
          <Alert data-testid="sales-logout-error" severity="error">
            {m.error}
          </Alert>
        )}
      </Menu>
    </>
  );
}

type Session = "loading" | "failed" | "guest" | Employee;
function Site({ origin, m, onLocation }: { origin: string; m: Messages; onLocation: () => void }) {
  const [session, setSession] = useState<Session>("loading");
  const [notice, setNotice] = useState<"expired" | "replaced">();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [client] = useState(() =>
    createClient(
      origin,
      (reason) => {
        setNotice(reason);
        setSession("guest");
      },
      onLocation,
    ),
  );
  useEffect(() => {
    if (session !== "loading") return;
    let live = true;
    void client.me().then(
      (user) => {
        if (live) setSession(user);
      },
      (error) => {
        if (live && error.status !== 401) setSession("failed");
      },
    );
    return () => {
      live = false;
    };
  }, [client, session]);
  if (session === "loading")
    return (
      <Typography role="status" data-testid="sales-loading">
        {m.checking}
      </Typography>
    );
  if (session === "failed")
    return (
      <Alert
        severity="error"
        data-testid="sales-unavailable"
        action={
          <Button testId="sales-retry" onClick={() => setSession("loading")}>
            {m.retry}
          </Button>
        }
      >
        {m.unavailable}
      </Alert>
    );
  if (session === "guest")
    return (
      <SignIn
        client={client}
        m={m}
        notice={notice}
        onVerified={() => {
          setNotice(undefined);
          setSession("loading");
        }}
      />
    );

  const hasAnySalesPerm = session.permissions.some((p) => /^sales\..+/.test(p));
  const links: Array<{ path: string; label: string; testId: string; active: boolean }> = [];
  if (hasAnySalesPerm) {
    links.push({ path: "/", label: m.home, testId: "sales-home-link", active: pathname === "/" });
  }
  if (session.permissions.includes("sales.team.read")) {
    links.push({
      path: "/team",
      label: m.nav.team,
      testId: "sales-team-link",
      active: pathname === "/team" || pathname.startsWith("/team/"),
    });
  }
  if (session.permissions.includes("sales.leads.read")) {
    links.push({
      path: "/leads",
      label: m.nav.leads,
      testId: "sales-leads-link",
      active: pathname === "/leads" || pathname.startsWith("/leads/"),
    });
  }

  if (session.permissions.includes("sales.joiners.read")) {
    links.push({
      path: "/joiners",
      label: m.nav.joiners,
      testId: "sales-joiners-link",
      active: pathname === "/joiners" || pathname.startsWith("/joiners/"),
    });
  }

  if (session.permissions.includes("sales.overdue.read")) {
    links.push({
      path: "/overdue",
      label: m.nav.overdue,
      testId: "sales-overdue-link",
      active: pathname === "/overdue" || pathname.startsWith("/overdue/"),
    });
  }

  if (session.permissions.includes("sales.dsr.read")) {
    links.push({
      path: "/activity",
      label: m.nav.activity,
      testId: "sales-dsr-link",
      active: pathname === "/activity" || pathname.startsWith("/activity/"),
    });
  }

  const canReadReports = session.permissions.includes("sales.reports.read");
  if (canReadReports) {
    links.push({
      path: "/reports",
      label: m.reports.title,
      testId: "sales-reports-link",
      active: pathname === "/reports" || pathname.startsWith("/reports/"),
    });
  }

  return (
    <Box data-testid="sales-shell">
      <Stack
        component="header"
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        gap={1}
        sx={{ px: 2, bgcolor: "background.paper", borderBottom: 1, borderColor: "divider" }}
      >
        {links.length > 0 && (
          <Stack
            component="nav"
            direction="row"
            justifyContent={{ xs: "space-around", md: "flex-start" }}
            gap={1}
            data-testid="sales-nav"
            sx={{
              position: { xs: "fixed", md: "static" },
              bottom: 0,
              left: 0,
              right: 0,
              p: 1,
              bgcolor: "background.paper",
              borderTop: { xs: 1, md: 0 },
              borderColor: "divider",
              zIndex: 10,
              gap: { xs: 0, md: 1 },
              "& a": {
                flex: { xs: "1 1 0", md: "initial" },
                overflowWrap: "anywhere",
                textAlign: "center",
              },
            }}
          >
            {links.map((link) => (
              <Button
                key={link.path}
                component={Link}
                to={link.path}
                aria-current={link.active ? "page" : undefined}
                data-testid={link.testId}
                variant={link.active ? "contained" : "text"}
                sx={{ minHeight: 44, minWidth: 44, px: { xs: 1, md: 2 } }}
              >
                {link.label}
              </Button>
            ))}
          </Stack>
        )}
        <Account user={session} client={client} m={m} />
      </Stack>
      <Stack
        component="main"
        spacing={2}
        sx={{
          mx: "auto",
          maxWidth: 1040,
          p: 2,
          pb: 15,
          overflowWrap: "anywhere",
          overflowX: "hidden",
        }}
      >
        <Suspense fallback={<LoadingState testId="sales-route-loading" m={m} />}>
          <Routes>
            <Route
              path="/"
              element={
                <>
                  <Typography component="h1" variant="h1">
                    {m.home}
                  </Typography>
                  <Card data-testid="sales-home" sx={{ p: 3 }}>
                    <KeyValueList
                      rows={[
                        { label: m.name, value: session.name },
                        { label: m.employee, value: session.employeeCode },
                        { label: m.level, value: session.levelLabel },
                      ]}
                    />
                    {!hasAnySalesPerm && (
                      <Typography data-testid="sales-no-access" sx={{ mt: 2 }}>
                        {m.access}
                      </Typography>
                    )}
                  </Card>
                </>
              }
            />
            <Route path="/team" element={<TeamScreen client={client} user={session} m={m} />} />
            <Route path="/team/:employeeId" element={<MemberScreen client={client} m={m} />} />
            <Route
              path="/joiners"
              element={<JoinersScreen client={client} user={session} m={m} />}
            />
            <Route
              path="/joiners/:agentId"
              element={<JoinerDetailScreen client={client} user={session} m={m} />}
            />
            {canReadReports && (
              <>
                <Route
                  path="/reports/files"
                  element={<ReportsScreen key={m.language} client={client} m={m} view="files" />}
                />
                <Route
                  path="/reports/:reportId?"
                  element={<ReportsScreen key={m.language} client={client} m={m} />}
                />
              </>
            )}
            <Route path="/activity" element={<DsrScreen client={client} user={session} m={m} />} />
            <Route
              path="/activity/:employeeId"
              element={<DsrDetailScreen client={client} user={session} m={m} />}
            />
            <Route
              path="/overdue"
              element={<OverdueScreen client={client} user={session} m={m} />}
            />
            <Route
              path="/overdue/:id"
              element={<OverdueDetailScreen client={client} user={session} m={m} />}
            />
            <Route path="/leads" element={<LeadsScreen client={client} user={session} m={m} />} />
            <Route
              path="/leads/:id"
              element={<LeadDetailScreen client={client} user={session} m={m} />}
            />
            <Route
              path="*"
              element={
                <>
                  <Typography component="h1" variant="h1">
                    {m.unknown}
                  </Typography>
                  <Stack data-testid="sales-unknown" spacing={2}>
                    <Typography>{m.missing}</Typography>
                    {!links.length && (
                      <Button testId="sales-return" onClick={() => navigate("/")}>
                        {m.home}
                      </Button>
                    )}
                  </Stack>
                </>
              }
            />
          </Routes>
        </Suspense>
      </Stack>
    </Box>
  );
}

export function App({ origin }: { origin?: string }) {
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [blocked, setBlocked] = useState(false);
  const m = messages[lang];
  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    document.title = m.title;
  }, [lang, m]);
  return (
    <ThemeModeProvider>
      <Stack direction="row" alignItems="center" sx={{ px: 2, py: 1, bgcolor: "background.paper" }}>
        <Typography variant="h6" sx={{ flex: 1 }}>
          {m.title}
        </Typography>
        <Preferences m={m} toggle={() => setLang(lang === "en" ? "hi" : "en")} />
      </Stack>
      {!origin ? (
        <Alert
          data-testid="sales-config-error"
          severity="error"
          action={
            <Button testId="sales-config-retry" onClick={() => window.location.reload()}>
              {m.retry}
            </Button>
          }
        >
          {m.config}
        </Alert>
      ) : blocked ? (
        <Stack data-testid="location-gate" sx={{ p: 3, maxWidth: 480, mx: "auto" }} spacing={2}>
          <Typography variant="h1" component="h1">
            {m.gate.title}
          </Typography>
          <Alert severity="warning">{m.locationError}</Alert>
          <Typography>{m.gate.reason}</Typography>
          <Button testId="location-gate-retry" onClick={() => setBlocked(false)}>
            {m.retry}
          </Button>
        </Stack>
      ) : (
        <LocationGate messages={m.gate}>
          <Site m={m} origin={origin} onLocation={() => setBlocked(true)} />
        </LocationGate>
      )}
    </ThemeModeProvider>
  );
}
