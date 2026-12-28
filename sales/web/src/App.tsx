import { useEffect, useLayoutEffect, useState } from "react";
import { Alert, Box, Card, IconButton, Menu, MenuItem, Stack, Typography } from "@mui/material";
import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined";
import ContrastOutlined from "@mui/icons-material/ContrastOutlined";
import { Button, KeyValueList, ThemeModeProvider, useThemeMode } from "@rd/ui";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LocationGate } from "../../../packages/platform/src/location";
import { createClient, type Client } from "./api";
import type { SalesMeApiResponse as Employee } from "./api/generated-api";
import { messages, type Messages } from "./messages";
import { SignIn } from "./SignIn";

function Preferences({ m, toggle }: { m: Messages; toggle: () => void }) {
  const { mode, setMode } = useThemeMode();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button testId="sales-language" onClick={toggle}>
        {m.language}
      </Button>
      <IconButton
        data-testid="sales-theme"
        aria-label={m.theme}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(e.currentTarget)}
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
        sx={{ textAlign: "left", overflowWrap: "anywhere", textTransform: "none" }}
      >
        <span>
          {user.name}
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
  const links = session.permissions.some((p) => /^sales\..+/.test(p))
    ? [{ path: "/", label: m.home }]
    : [];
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
          <Box
            component="nav"
            data-testid="sales-nav"
            sx={{
              position: { xs: "fixed", md: "static" },
              bottom: 0,
              left: 0,
              right: 0,
              textAlign: "center",
              p: 1,
              bgcolor: "background.paper",
              zIndex: 1,
            }}
          >
            {links.map((link) => (
              <Button
                key={link.path}
                component={Link}
                to={link.path}
                aria-current={pathname === link.path ? "page" : undefined}
                data-testid="sales-home-link"
              >
                {link.label}
              </Button>
            ))}
          </Box>
        )}
        <Account user={session} client={client} m={m} />
      </Stack>
      <Stack
        component="main"
        spacing={2}
        sx={{ mx: "auto", maxWidth: 720, p: 2, pb: 10, overflowWrap: "anywhere" }}
      >
        <Typography component="h1" variant="h1">
          {pathname === "/" ? m.home : m.unknown}
        </Typography>
        {pathname !== "/" ? (
          <Stack data-testid="sales-unknown">
            <Typography>{m.missing}</Typography>
            {!links.length && (
              <Button testId="sales-return" onClick={() => navigate("/")}>
                {m.home}
              </Button>
            )}
          </Stack>
        ) : (
          <Card data-testid="sales-home" sx={{ p: 3 }}>
            <KeyValueList
              rows={[
                { label: m.name, value: session.name },
                { label: m.employee, value: session.employeeCode },
                { label: m.level, value: session.levelLabel },
              ]}
            />
            {!links.length && <Typography data-testid="sales-no-access">{m.access}</Typography>}
          </Card>
        )}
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
