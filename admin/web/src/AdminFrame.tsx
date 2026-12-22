import { useId, useState, type FormEvent, type PropsWithChildren } from "react";
import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import CampaignOutlined from "@mui/icons-material/CampaignOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import ManageAccountsOutlined from "@mui/icons-material/ManageAccountsOutlined";
import NotificationsOutlined from "@mui/icons-material/NotificationsOutlined";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import ReportProblemOutlined from "@mui/icons-material/ReportProblemOutlined";
import SearchIcon from "@mui/icons-material/Search";
import SupportAgentOutlined from "@mui/icons-material/SupportAgentOutlined";
import TranslateOutlined from "@mui/icons-material/TranslateOutlined";
import TuneOutlined from "@mui/icons-material/TuneOutlined";
import VerifiedOutlined from "@mui/icons-material/VerifiedOutlined";
import {
  Avatar,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  TextField,
} from "@mui/material";
import {
  BackofficeShell,
  Box,
  Button,
  CommandPalette,
  Dialog,
  Stack,
  ThemeModeSwitch,
  Typography,
  useCommandShortcut,
  useLanguage,
  type BackofficeNavGroup,
} from "@rd/ui";
import { useLocation, useNavigate } from "react-router-dom";
import type { GetV1MeApiResponse as Profile } from "./api/generated-api";
import { agentSearchHtmlPattern } from "./agents";
import { canViewLanguages, languagesPath } from "./i18n/access";
import { authSettingsMessages, messages as m } from "./messages";
import { canViewOnboardingConfig, onboardingConfigPath } from "./onboarding-config/access";
import { canViewSdkConfig, sdkConfigPath } from "./sdk-config/access";

const creditPath = "/credit/requests";
const operations = "Operations";
const configuration = "Configuration";
const platform = "Platform";

const links = [
  { path: creditPath, label: m.creditRequests, icon: AssignmentOutlined, group: operations },
  { path: "/agents", label: m.agents, icon: GroupsOutlined, group: operations },
  { path: "/support", label: "Complaints", icon: SupportAgentOutlined, group: operations },
  { path: "/iibf", label: "IIBF certificates", icon: VerifiedOutlined, group: operations },
  { path: "/users", label: m.users, icon: ManageAccountsOutlined, group: configuration },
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
];

const onboardingConfigLink = {
  path: onboardingConfigPath,
  label: "Onboarding config",
  icon: TuneOutlined,
  group: platform,
};
const languagesLink = {
  path: languagesPath,
  label: m.languages,
  icon: TranslateOutlined,
  group: platform,
};
const sdkConfigLink = {
  path: sdkConfigPath,
  label: "SDK config",
  icon: PaletteOutlined,
  group: platform,
};

type Lookup = "mobile" | "request";
const lookups = {
  mobile: {
    title: "Find agent by mobile, PAN, or agent code",
    label: m.agentLookup,
    pattern: agentSearchHtmlPattern,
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
  const { language } = useLanguage();
  const role = !profile?.mustChange && profile?.role;
  const roleLinks =
    role === "admin"
      ? links.filter(({ path }) => ["/users", "/credit/accounts", "/downloads"].includes(path))
      : role === "manager"
        ? links.filter(({ path }) => path !== "/users" && path !== "/credit/accounts")
        : role === "officer"
          ? links.filter(({ group }) => group === operations)
          : role === "support"
            ? links.filter(
                ({ group, path }) =>
                  (group === operations && path !== "/iibf") || path === "/incidents",
              )
            : [];
  const pages = [
    ...roleLinks,
    ...(role === "admin"
      ? [
          {
            path: "/settings/auth",
            label: authSettingsMessages[language].title,
            icon: TuneOutlined,
            group: configuration,
          },
        ]
      : []),
    ...(canViewOnboardingConfig(role) ? [onboardingConfigLink] : []),
    ...(canViewLanguages(role) ? [languagesLink] : []),
    ...(canViewSdkConfig(role) ? [sdkConfigLink] : []),
  ];

  const location = useLocation();
  const navigate = useNavigate();
  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + "/");
  const active = pages.find(({ path }) => isActive(path));

  const [search, setSearch] = useState(false);
  const [lookup, setLookup] = useState<Lookup>();
  const [userMenu, setUserMenu] = useState<HTMLElement | null>(null);
  const menuButtonId = useId();
  const accountId = useId();
  const lookupId = useId();

  function openSearch() {
    if (
      !lookup &&
      !userMenu &&
      !document.activeElement?.closest('[role="dialog"], [role="menu"]')
    ) {
      setSearch(true);
    }
  }

  useCommandShortcut(openSearch, Boolean(role));

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("lookup")).trim();
    if (lookup === "mobile") {
      const normalized = /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/.test(value) ? value.toUpperCase() : value;
      navigate({
        pathname: "/agents",
        search: new URLSearchParams({ mobile: normalized }).toString(),
      });
    } else {
      const fromList = location.pathname === creditPath && !location.state?.requestId;
      navigate(creditPath, {
        replace: location.pathname === creditPath && !fromList,
        state: { requestId: value.toLowerCase(), fromList: fromList || location.state?.fromList },
      });
    }
    setLookup(undefined);
  }

  const navGroups: BackofficeNavGroup[] = [operations, configuration, platform]
    .map((group) => ({
      id: group.toLowerCase(),
      label: group,
      items: pages
        .filter((page) => page.group === group)
        .map(({ path, label, icon: Icon }) => ({
          id: path,
          label,
          icon: <Icon fontSize="small" />,
          href: path,
          active: isActive(path),
        })),
    }))
    .filter((group) => group.items.length > 0);

  if (!role) {
    const initials = profile
      ? profile.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word[0])
          .join("")
          .toUpperCase()
      : "";

    const account = profile && (
      <>
        <IconButton
          id={menuButtonId}
          data-testid="admin-user-menu-button"
          aria-label={
            initials
              ? `${initials}, Staff menu for ${profile.name}, ${m.roles[profile.role]}`
              : `Staff menu for ${profile.name}, ${m.roles[profile.role]}`
          }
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
              fontSize: "var(--rd-fx-type-caption)",
              fontWeight: 700,
            }}
          >
            {initials}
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
            data-testid="admin-signout"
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

    return (
      <Stack
        data-testid="admin-shell-public"
        sx={{ bgcolor: "var(--rd-fx-background)", minHeight: "100dvh", pb: 7 }}
      >
        <Stack
          direction="row"
          justifyContent="flex-end"
          alignItems="center"
          sx={{
            width: "100%",
            maxWidth: 1440,
            mx: "auto",
            px: { xs: 2, sm: 3, lg: 4 },
            height: 56,
          }}
        >
          <ThemeModeSwitch />
          {account}
        </Stack>
        {children}
      </Stack>
    );
  }

  const environment = process.env.NODE_ENV !== "production" ? "local" : undefined;

  const searchSlot = (
    <Button
      testId="admin-command-search"
      aria-label="Search commands"
      aria-keyshortcuts="Meta+K Control+K"
      onClick={openSearch}
      size="small"
      variant="outlined"
      sx={{
        gap: 1,
        minWidth: 36,
        px: { xs: 1, sm: 1.5 },
        borderColor: "var(--rd-fx-border)",
        borderRadius: "var(--rd-fx-radius-pill)",
        bgcolor: "var(--rd-fx-surface-raised)",
        color: "var(--rd-fx-foreground)",
        "&:hover": {
          bgcolor: "var(--rd-fx-surface-subtle)",
          borderColor: "var(--rd-fx-border-strong)",
        },
      }}
    >
      <SearchIcon fontSize="small" />
      <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
        {m.search}
      </Box>
      <Box
        component="kbd"
        aria-hidden="true"
        sx={{
          display: { xs: "none", sm: "inline-flex" },
          color: "var(--rd-fx-text-tertiary)",
          // CSS text keeps the hint out of the visible label (WCAG 2.5.3 label in name).
          "&::after": { content: '"⌘K"' },
        }}
      />
    </Button>
  );

  return (
    <>
      <BackofficeShell
        productName={m.app}
        environment={environment}
        navGroups={navGroups}
        navLabel={m.navigation}
        searchSlot={searchSlot}
        themeSwitchSlot={<ThemeModeSwitch />}
        topBarStart={
          active && (
            <Typography component="span" variant="body2" color="text.secondary" noWrap>
              {active.label}
            </Typography>
          )
        }
        staff={
          profile
            ? {
                name: profile.name,
                role: m.roles[profile.role],
                onSignOut: signOut,
                signingOut,
                signOutLabel: m.logout,
              }
            : undefined
        }
        onNavigate={(href, event) => {
          event.preventDefault();
          navigate(href);
        }}
      >
        {children}
      </BackofficeShell>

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
          testId="admin-lookup-dialog"
          onClose={() => setLookup(undefined)}
          fullWidth
          maxWidth="xs"
          aria-labelledby={lookupId}
        >
          <form autoComplete="off" onSubmit={find}>
            <DialogTitle id={lookupId}>{lookups[lookup].title}</DialogTitle>
            <DialogContent>
              <TextField
                data-testid="admin-lookup-field"
                autoFocus
                margin="dense"
                fullWidth
                required
                name="lookup"
                label={lookups[lookup].label}
                helperText={lookups[lookup].hint}
                inputProps={{
                  pattern: lookups[lookup].pattern,
                  "data-testid": "admin-lookup-input",
                }}
              />
            </DialogContent>
            <DialogActions>
              <Button testId="admin-lookup-cancel" onClick={() => setLookup(undefined)}>
                {m.cancel}
              </Button>
              <Button testId="admin-lookup-submit" type="submit" variant="contained">
                {m.search}
              </Button>
            </DialogActions>
          </form>
        </Dialog>
      )}
    </>
  );
}
