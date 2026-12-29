import { useId, useState, type FormEvent, type PropsWithChildren } from "react";
import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import AccountTreeOutlined from "@mui/icons-material/AccountTreeOutlined";
import AdminPanelSettingsOutlined from "@mui/icons-material/AdminPanelSettingsOutlined";
import BadgeOutlined from "@mui/icons-material/BadgeOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import CampaignOutlined from "@mui/icons-material/CampaignOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import EventAvailableOutlined from "@mui/icons-material/EventAvailableOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import ManageAccountsOutlined from "@mui/icons-material/ManageAccountsOutlined";
import ManageSearchOutlined from "@mui/icons-material/ManageSearchOutlined";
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
  LanguageSwitch,
  Stack,
  ThemeModeSwitch,
  Typography,
  useCommandShortcut,
  useLanguage,
  usePackMessages,
  type BackofficeNavGroup,
} from "@rd/ui";
import { useLocation, useNavigate } from "react-router-dom";
import type { GetAdminAuthV1MeApiResponse as Profile } from "./api/generated-api";
import { agentSearchHtmlPattern } from "./agents";
import { languagesPath } from "./i18n/access";
import {
  authSettingsMessages,
  securitySettingsMessages,
  messages as bundledMessages,
  salesNavigationHindi,
} from "./messages";
const m = bundledMessages;
const hindiMessages = { ...bundledMessages, ...salesNavigationHindi };
import { onboardingConfigPath } from "./onboarding-config/access";
import { mayLeave } from "./leave";
import {
  employeesPath,
  hierarchyPath,
  leadOptionsPath,
  overduePath,
  reportsPath,
} from "./sales/access";
import { can, rolesPath } from "./roles/access";
import { rolesMessages } from "./roles/messages";
import { sdkConfigPath } from "./sdk-config/access";
import { attendanceMessages } from "./attendance/messages";
import { attendancePath } from "./attendance/access";

const creditPath = "/credit/requests";
const operations = "Operations";
const configuration = "Configuration";
const platform = "Platform";

const links = (attendance: string) => [
  {
    path: creditPath,
    label: m.creditRequests,
    icon: AssignmentOutlined,
    group: operations,
    permission: "admin.credit-requests.read",
  },
  {
    path: "/agents",
    label: m.agents,
    icon: GroupsOutlined,
    group: operations,
    permission: "admin.agents.read",
  },
  {
    path: attendancePath,
    label: attendance,
    icon: EventAvailableOutlined,
    group: operations,
    permission: "admin.attendance.read",
  },
  {
    path: "/support",
    label: "Complaints",
    icon: SupportAgentOutlined,
    group: operations,
    permission: "support.tickets.read",
  },
  {
    path: "/iibf",
    label: "IIBF certificates",
    icon: VerifiedOutlined,
    group: operations,
    permission: "admin.iibf.read",
  },
  {
    path: "/users",
    label: m.users,
    icon: ManageAccountsOutlined,
    group: configuration,
    permission: "admin.users.read",
  },
  {
    path: "/credit/accounts",
    label: m.bankAccounts,
    icon: AccountBalanceOutlined,
    group: configuration,
    permission: "admin.credit-accounts.manage",
  },
  {
    path: "/banners",
    label: m.banners,
    icon: CampaignOutlined,
    group: configuration,
    permission: "admin.content.manage",
  },
  {
    path: "/notices",
    label: m.notices,
    icon: NotificationsOutlined,
    group: configuration,
    permission: "admin.content.manage",
  },
  {
    path: "/incidents",
    label: m.incidents,
    icon: ReportProblemOutlined,
    group: configuration,
    permission: "admin.incidents.manage",
  },
  {
    path: "/downloads",
    label: "Downloads",
    icon: DownloadOutlined,
    group: configuration,
    permission: "admin.downloads.manage",
  },
];

const onboardingConfigLink = {
  path: onboardingConfigPath,
  label: "Onboarding config",
  icon: TuneOutlined,
  group: platform,
  permission: "admin.onboarding-config.read",
};
const languagesLink = {
  path: languagesPath,
  label: m.languages,
  icon: TranslateOutlined,
  group: platform,
  permission: "admin.i18n.read",
};
const sdkConfigLink = {
  path: sdkConfigPath,
  label: "SDK config",
  icon: PaletteOutlined,
  group: platform,
  permission: "admin.sdk-config.read",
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
  const m = usePackMessages("admin.messages", language === "hi" ? hindiMessages : bundledMessages);
  const authSettings = usePackMessages("admin.authSettings", authSettingsMessages[language]);
  const securitySettings = usePackMessages(
    "admin.securitySettings",
    securitySettingsMessages[language],
  );
  const roles = usePackMessages("admin.roles", rolesMessages[language]);
  const role = !profile?.mustChange && profile?.role;
  const activeProfile = !profile?.mustChange ? profile : null;
  const candidatePages = [
    ...links(attendanceMessages[language].navLabel),
    {
      path: "/settings/auth",
      label: authSettings.title,
      icon: TuneOutlined,
      group: configuration,
      permission: "admin.auth-settings.read",
    },
    {
      path: "/settings/security",
      label: securitySettings.title,
      icon: TuneOutlined,
      group: configuration,
      permission: "admin.security-settings.read",
    },
    {
      path: "/settings/default-services",
      label: m.defaultServices,
      icon: TuneOutlined,
      group: configuration,
      permission: "admin.default-services.read",
    },
    {
      path: "/settings/services",
      label: m.serviceSwitches,
      icon: TuneOutlined,
      group: configuration,
      permission: "admin.services.read",
    },
    {
      path: "/settings/kyc-reasons",
      label: m.kycReasons,
      icon: TuneOutlined,
      group: configuration,
      permission: "kyc.reasons.manage",
    },
    {
      path: leadOptionsPath,
      label: m.leadOptions,
      icon: TuneOutlined,
      group: configuration,
      permission: "admin.sdk-options.edit",
    },
    {
      path: "/request-lookup",
      label: m.requestLookup,
      icon: ManageSearchOutlined,
      group: operations,
      permission: "support.tickets.read",
    },
    {
      path: employeesPath,
      label: m.salesEmployees,
      icon: BadgeOutlined,
      group: "Sales",
      permission: "admin.employees.read",
    },
    {
      path: hierarchyPath,
      label: m.salesHierarchy,
      icon: AccountTreeOutlined,
      group: "Sales",
      permission: "admin.hierarchy.read",
    },
    {
      path: reportsPath,
      label: m.salesReports,
      icon: AssignmentOutlined,
      group: "Sales",
      permission: "admin.report-config.read",
    },
    {
      path: overduePath,
      label: m.salesOverdue,
      icon: ManageSearchOutlined,
      group: "Sales",
      permission: "admin.overdue.read",
    },
    {
      path: rolesPath,
      label: roles.title,
      icon: AdminPanelSettingsOutlined,
      group: configuration,
      permission: "admin.roles.manage",
    },
    onboardingConfigLink,
    languagesLink,
    sdkConfigLink,
  ];
  const pages = activeProfile
    ? candidatePages.filter((page) => can(activeProfile, page.permission))
    : [];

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
    if (!mayLeave()) return;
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

  const navGroups: BackofficeNavGroup[] = [operations, "Sales", configuration, platform]
    .map((group) => ({
      id: group.toLowerCase(),
      label: group === "Sales" ? m.salesGroup : group,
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
          <LanguageSwitch testId="admin-language-switch" />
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
        themeSwitchSlot={
          <Stack direction="row" alignItems="center" gap={0.5}>
            <LanguageSwitch testId="admin-language-switch" />
            <ThemeModeSwitch />
          </Stack>
        }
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
                onSignOut: () => {
                  if (mayLeave()) signOut();
                },
                signingOut,
                signOutLabel: m.logout,
              }
            : undefined
        }
        onNavigate={(href, event) => {
          event.preventDefault();
          if (mayLeave()) navigate(href);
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
            group: group === "Sales" ? m.salesGroup : group,
            onSelect: () => {
              if (mayLeave()) navigate(path);
            },
          })),
          ...(can(activeProfile, "admin.agents.read")
            ? [
                {
                  id: "mobile",
                  label: lookups.mobile.title,
                  group: "Find records",
                  onSelect: () => setLookup("mobile"),
                },
              ]
            : []),
          ...(can(activeProfile, "admin.credit-requests.read")
            ? [
                {
                  id: "request",
                  label: lookups.request.title,
                  group: "Find records",
                  onSelect: () => setLookup("request"),
                },
              ]
            : []),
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
