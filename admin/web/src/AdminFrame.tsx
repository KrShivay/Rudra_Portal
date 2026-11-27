import { useEffect, useId, useState, type FormEvent, type PropsWithChildren } from "react";
import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined";
import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import CampaignOutlined from "@mui/icons-material/CampaignOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import MenuIcon from "@mui/icons-material/Menu";
import NotificationsOutlined from "@mui/icons-material/NotificationsOutlined";
import ReportProblemOutlined from "@mui/icons-material/ReportProblemOutlined";
import SupportAgentOutlined from "@mui/icons-material/SupportAgentOutlined";
import VerifiedOutlined from "@mui/icons-material/VerifiedOutlined";
import SearchIcon from "@mui/icons-material/Search";
import {
  Avatar,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  TextField,
  useMediaQuery,
} from "@mui/material";
import {
  AppBar,
  Box,
  Button,
  CommandPalette,
  Stack,
  ThemeModeSwitch,
  Toolbar,
  Typography,
  useCommandShortcut,
} from "@rd/ui";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import type { GetV1MeApiResponse as Profile } from "./api/generated-api";
import { AdminBrand } from "./auth";
import { messages as m } from "./messages";

const creditPath = "/credit/requests";
const overview = "Overview";
const configuration = "Configuration";
const links = [
  { path: creditPath, label: m.creditRequests, icon: AssignmentOutlined, group: overview },
  { path: "/agents", label: m.agents, icon: GroupsOutlined, group: overview },
  { path: "/support", label: "Complaints", icon: SupportAgentOutlined, group: overview },
  { path: "/iibf", label: "IIBF certificates", icon: VerifiedOutlined, group: overview },
  {
    path: "/credit/accounts",
    label: m.bankAccounts,
    icon: AccountBalanceOutlined,
    group: configuration,
  },
  { path: "/banners", label: m.banners, icon: CampaignOutlined, group: configuration },
  { path: "/notices", label: m.notices, icon: NotificationsOutlined, group: configuration },
  { path: "/incidents", label: m.incidents, icon: ReportProblemOutlined, group: configuration },
  { path: "/downloads", label: "Downloads", icon: DownloadOutlined, group: configuration },
  { path: "/users", label: m.users, icon: AccountCircleOutlined, group: configuration },
];

const contentWidth = { width: "100%", maxWidth: 1440, mx: "auto", px: { xs: 2, sm: 3, lg: 4 } };
const highlighted = {
  color: "var(--rd-text-inverse)",
  bgcolor: "color-mix(in srgb, var(--rd-text-inverse) 12%, transparent)",
};
const navPill = {
  borderRadius: "var(--rd-fx-radius-pill)",
  minHeight: 48,
  px: { md: 1.5, lg: 2 },
  whiteSpace: "nowrap",
  color: "color-mix(in srgb, var(--rd-text-inverse) 80%, transparent)",
  "&:hover, &[aria-current=page], &[aria-expanded=true]": highlighted,
  "& .MuiButton-endIcon": { ml: 0.5 },
} as const;
const drawerLink = {
  justifyContent: "flex-start",
  minHeight: 44,
  px: 1.5,
  color: "text.primary",
  "&[aria-current=page]": {
    bgcolor: "var(--rd-fx-brand-soft)",
    color: "var(--rd-fx-brand-text)",
  },
} as const;

type Lookup = "mobile" | "request";
const lookups = {
  mobile: {
    title: "Find agent by mobile",
    label: m.mobile,
    pattern: "[0-9]{10}",
    hint: m.searchHint,
  },
  request: {
    title: "Find request by ID",
    label: m.requestId,
    pattern: "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}",
    hint: "Enter the full request ID.",
  },
};

export function AdminFrame({
  profile,
  signOut,
  signingOut,
  children,
}: PropsWithChildren<{
  profile: Profile | null | undefined;
  signOut: () => void;
  signingOut: boolean;
}>) {
  const role = !profile?.mustChange && profile?.role;
  const pages =
    role === "admin"
      ? links.filter(({ path }) => ["/users", "/credit/accounts", "/downloads"].includes(path))
      : role === "manager"
        ? links.filter(({ path }) => path !== "/users" && path !== "/credit/accounts")
        : role === "officer"
          ? links.filter(({ group }) => group === overview)
          : role === "support"
            ? links.filter(
                ({ group, path }) =>
                  (group === overview && path !== "/iibf") || path === "/incidents",
              )
            : [];
  const location = useLocation();
  const navigate = useNavigate();
  const active = pages.find(
    ({ path }) => location.pathname === path || location.pathname.startsWith(path + "/"),
  );
  const desktop = useMediaQuery("(min-width: 1024px)", { defaultMatches: true });
  const [drawer, setDrawer] = useState(false);
  const drawerOpen = !desktop && drawer;
  const [configMenu, setConfigMenu] = useState<HTMLElement | null>(null);
  const configOpen = desktop && Boolean(configMenu);
  const [search, setSearch] = useState(false);
  const [lookup, setLookup] = useState<Lookup>();
  const [userMenu, setUserMenu] = useState<HTMLElement | null>(null);
  const menuButtonId = useId();
  const navId = useId();
  const configId = useId();
  const accountId = useId();
  const lookupId = useId();

  useEffect(() => {
    setDrawer(false);
    setConfigMenu(null);
  }, [desktop]);

  function openSearch() {
    if (
      !lookup &&
      !drawerOpen &&
      !configOpen &&
      !userMenu &&
      !document.activeElement?.closest('[role="dialog"], [role="menu"]')
    ) {
      setSearch(true);
    }
  }

  useCommandShortcut(openSearch, Boolean(role));

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("lookup"));
    if (lookup === "mobile") {
      navigate({ pathname: "/agents", search: new URLSearchParams({ mobile: value }).toString() });
    } else {
      const fromList = location.pathname === creditPath && !location.state?.requestId;
      navigate(creditPath, {
        replace: location.pathname === creditPath && !fromList,
        state: { requestId: value.toLowerCase(), fromList: fromList || location.state?.fromList },
      });
    }
    setLookup(undefined);
  }

  const overviewPages = pages.filter(({ group }) => group === overview);
  const configPages = pages.filter(({ group }) => group === configuration);

  function pageLink({ path, label, icon: Icon }: (typeof links)[number], onClick: () => void) {
    return (
      <Button
        component={NavLink}
        key={path}
        to={path}
        onClick={onClick}
        startIcon={<Icon fontSize="small" />}
        sx={drawerLink}
      >
        {label}
      </Button>
    );
  }

  const account = profile && (
    <>
      <IconButton
        id={menuButtonId}
        aria-label={`Staff menu for ${profile.name}, ${m.roles[profile.role]}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(userMenu)}
        aria-controls={userMenu ? accountId : undefined}
        onClick={(event) => setUserMenu(event.currentTarget)}
        color="inherit"
        sx={{ width: 44, height: 44 }}
      >
        <Avatar
          aria-hidden
          sx={{
            width: 32,
            height: 32,
            bgcolor: "var(--rd-fx-primary)",
            color: "var(--rd-fx-primary-foreground)",
            fontSize: "0.75rem",
            fontWeight: 700,
          }}
        >
          {profile.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((word) => word[0])
            .join("")
            .toUpperCase()}
        </Avatar>
      </IconButton>
      <Menu
        anchorEl={userMenu}
        open={Boolean(userMenu)}
        onClose={() => setUserMenu(null)}
        disableScrollLock
        MenuListProps={{ id: accountId, "aria-labelledby": menuButtonId }}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        PaperProps={{ sx: { minWidth: 176, maxWidth: 280 } }}
      >
        <Box component="li" sx={{ px: 2, py: 1 }}>
          <Typography variant="body2" fontWeight={700} noWrap>
            {profile.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {m.roles[profile.role]}
          </Typography>
        </Box>
        <MenuItem
          disabled={signingOut}
          onClick={() => {
            setUserMenu(null);
            signOut();
          }}
        >
          {m.logout}
        </MenuItem>
      </Menu>
    </>
  );

  if (!role) {
    return (
      <Stack sx={{ bgcolor: "var(--rd-fx-background)", minHeight: "100dvh", pb: 7 }}>
        <Stack
          direction="row"
          justifyContent="flex-end"
          alignItems="center"
          sx={{ ...contentWidth, height: 56 }}
        >
          <ThemeModeSwitch />
          {account}
        </Stack>
        {children}
      </Stack>
    );
  }

  return (
    <Box sx={{ minHeight: "100dvh", pt: 1 }}>
      <AppBar
        position="sticky"
        sx={{
          top: 8,
          width: desktop ? "calc(100% - 48px)" : "calc(100% - 16px)",
          maxWidth: 1392,
          mx: "auto",
          borderRadius: "22px",
          border: "1px solid var(--rd-fx-band-border)",
          bgcolor: "var(--rd-fx-band)",
          color: "var(--rd-text-inverse)",
          "& :focus-visible, & .Mui-focusVisible": { outlineColor: "var(--rd-text-inverse)" },
        }}
      >
        <Toolbar
          disableGutters
          sx={{
            gap: { xs: 0.25, sm: 0.5, md: 1 },
            px: { xs: 0.5, sm: 1, md: 2, lg: 3 },
            minHeight: { xs: 54, sm: desktop ? 64 : 54 },
          }}
        >
          {!desktop && (
            <IconButton
              aria-label={m.menu}
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              aria-controls={drawerOpen ? navId : undefined}
              onClick={() => setDrawer(true)}
              color="inherit"
              sx={{ width: 44, height: 44 }}
            >
              <MenuIcon fontSize="small" />
            </IconButton>
          )}
          <Box sx={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
            <AdminBrand markSize={desktop ? 40 : 28} />
          </Box>
          {desktop && (
            <Stack component="nav" aria-label={m.navigation} direction="row" gap={0.5}>
              {overviewPages.map(({ path, label }) => (
                <Button component={NavLink} key={path} to={path} sx={navPill}>
                  {label}
                </Button>
              ))}
              {configPages.length > 0 && (
                <>
                  <Button
                    aria-haspopup="dialog"
                    aria-expanded={configOpen}
                    aria-controls={configOpen ? configId : undefined}
                    endIcon={<ExpandMoreOutlined fontSize="small" />}
                    onClick={(event) => setConfigMenu(event.currentTarget)}
                    sx={{ ...navPill, ...(active?.group === configuration && highlighted) }}
                  >
                    {configuration}
                  </Button>
                  <Popover
                    anchorEl={configMenu}
                    open={configOpen}
                    onClose={() => setConfigMenu(null)}
                    anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
                    transformOrigin={{ vertical: "top", horizontal: "center" }}
                    disableScrollLock
                    TransitionProps={{
                      onEntering: (paper) => paper.querySelector("a")?.focus(),
                    }}
                    PaperProps={{
                      id: configId,
                      role: "dialog",
                      "aria-modal": true,
                      "aria-label": configuration,
                      sx: {
                        mt: 1,
                        p: 1,
                        minWidth: 192,
                        border: "1px solid var(--rd-fx-border)",
                        borderRadius: "var(--rd-fx-radius-card)",
                      },
                    }}
                  >
                    <Stack gap={0.5}>
                      {configPages.map((page) => pageLink(page, () => setConfigMenu(null)))}
                    </Stack>
                  </Popover>
                </>
              )}
            </Stack>
          )}
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="flex-end"
            gap={{ xs: 0, sm: 0.5 }}
            sx={{
              flex: desktop ? 1 : undefined,
              "& > .MuiIconButton-root": { width: 44, height: 44 },
            }}
          >
            <Button
              aria-label="Search commands"
              aria-keyshortcuts="Meta+K Control+K"
              onClick={openSearch}
              sx={{
                gap: 1,
                minWidth: 44,
                minHeight: 44,
                px: desktop ? 1.5 : 0,
                border: desktop ? "1px solid var(--rd-neutral-0-a200)" : undefined,
                borderRadius: "var(--rd-fx-radius-pill)",
                bgcolor: desktop ? "var(--rd-fx-band-tile)" : undefined,
                color: "inherit",
                "&:hover": highlighted,
              }}
            >
              <SearchIcon fontSize="small" />
              {desktop && (
                <>
                  {m.search}
                  <Typography
                    component="kbd"
                    variant="caption"
                    sx={{
                      px: 0.5,
                      border: "1px solid var(--rd-neutral-0-a200)",
                      borderRadius: 0.5,
                      color: "inherit",
                    }}
                  >
                    ⌘K
                  </Typography>
                </>
              )}
            </Button>
            <ThemeModeSwitch />
            {account}
          </Stack>
        </Toolbar>
      </AppBar>
      {!desktop && (
        <Drawer
          open={drawerOpen}
          onClose={() => setDrawer(false)}
          PaperProps={{
            id: navId,
            role: "dialog",
            "aria-modal": true,
            "aria-label": m.navigation,
            sx: { width: "min(280px, 85vw)" },
          }}
        >
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ px: 2, pt: 1 }}
          >
            <AdminBrand />
            <Button onClick={() => setDrawer(false)}>{m.close}</Button>
          </Stack>
          <Stack component="nav" aria-label={m.navigation} spacing={2} sx={{ p: 2 }}>
            {(
              [
                [overview, overviewPages],
                [configuration, configPages],
              ] as const
            ).map(
              ([group, items]) =>
                items.length > 0 && (
                  <Stack key={group} spacing={0.5}>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ px: 1.5, fontWeight: 700 }}
                    >
                      {group}
                    </Typography>
                    {items.map((page) => pageLink(page, () => setDrawer(false)))}
                  </Stack>
                ),
            )}
          </Stack>
        </Drawer>
      )}
      <Box component="main" sx={{ ...contentWidth, pt: { xs: 2, sm: 3 }, pb: 3, minWidth: 0 }}>
        {children}
      </Box>
      <CommandPalette
        open={search}
        onClose={() => setSearch(false)}
        items={[
          ...pages.map(({ path, label, group }) => ({
            id: path,
            label,
            group,
            onSelect: () => navigate(path),
          })),
          ...(role === "admin"
            ? []
            : (Object.keys(lookups) as Lookup[]).map((kind) => ({
                id: kind,
                label: lookups[kind].title,
                group: "Find records",
                onSelect: () => setLookup(kind),
              }))),
        ]}
      />
      {lookup && (
        <Dialog
          open
          onClose={() => setLookup(undefined)}
          aria-labelledby={lookupId}
          fullWidth
          maxWidth="xs"
        >
          <Box component="form" onSubmit={find} autoComplete="off">
            <DialogTitle id={lookupId}>{lookups[lookup].title}</DialogTitle>
            <DialogContent>
              <TextField
                fullWidth
                required
                autoFocus
                margin="dense"
                name="lookup"
                label={lookups[lookup].label}
                helperText={lookups[lookup].hint}
                type={lookup === "mobile" ? "tel" : "text"}
                inputProps={{
                  pattern: lookups[lookup].pattern,
                  maxLength: lookup === "mobile" ? 10 : 36,
                }}
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setLookup(undefined)}>{m.cancel}</Button>
              <Button variant="contained" type="submit">
                {m.search}
              </Button>
            </DialogActions>
          </Box>
        </Dialog>
      )}
    </Box>
  );
}
