import { useId, useState, type PropsWithChildren } from "react";
import { Link as RouterLink, NavLink, matchPath, useLocation } from "react-router-dom";
import {
  Avatar,
  Breadcrumbs,
  Divider,
  GlobalStyles,
  IconButton,
  ListSubheader,
  Menu,
  MenuItem,
  Tooltip,
  useMediaQuery,
} from "@mui/material";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import MenuOutlined from "@mui/icons-material/MenuOutlined";
import { useGetDashboardSummaryQuery, useGetHomeQuery } from "@rd/api-client";
import {
  AppBar,
  Box,
  Dialog,
  Link,
  MaskedBalance,
  PortalBrand,
  Stack,
  StatusBadge,
  Toolbar,
  Typography,
  EmptyState,
  ServiceIcon,
  ServicePaymentHeader,
  formatInr,
  useThemeMode,
  type ThemeMode,
} from "@rd/ui";
import {
  LeaveGuardDialog,
  getActiveLeaveGuards,
  orderServices,
  releaseLeaveGuards,
  serviceLabelsFor,
  toggleServiceFavourite,
  useLanguage,
  useMaskedWalletBalance,
  useServiceFavourites,
  useSession,
  useSessionActions,
  useSettledServiceMix,
  useTransactionEvents,
} from "@rd/platform";
import { LanguageSwitch, languageMenuItems } from "./LanguageSwitch";
import { chromeText, languageSwitchMessages } from "./messages";
import { MobileNavigation, mobileNavigationHeight } from "./MobileNavigation";
import { MobileDrawerNavigation } from "./MobileDrawerNavigation";
import { DesktopNavigation } from "./DesktopNavigation";
import { Notifications } from "./Notifications";
import { ShellSearch, type SearchView } from "./ShellSearch";
import { SupportFooter } from "./support/SupportFooter";
import { legalPages, supportPage } from "./support/links";
import {
  activeTint,
  creditDepositBanksPage,
  downloadsPage,
  kycPage,
  kycPartnerPage,
  pages,
  profilePage,
  securityPage,
  securityPages,
  shellServices,
  subagentDetailPage,
  subagentsPage,
} from "./navigation";
import type { LoadedRemote } from "./remotes";

export { profilePages } from "./navigation";

const contentWidth = { width: "100%", maxWidth: 1440, mx: "auto", px: { xs: 2, sm: 3, lg: 4 } };
const themeOptions = { light: "Light", dark: "Dark", system: "System" } as const;

function AccountMenu({
  agent,
  onLogout,
  mobile,
  showSubagents,
}: {
  agent: { id: string; agentCode?: string; name: string; initials: string };
  onLogout: () => void;
  mobile: boolean;
  showSubagents: boolean;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { mode, setMode } = useThemeMode();
  const { language } = useLanguage();
  const text = (label: string) => chromeText(label, language);
  const id = useId();
  const close = () => setAnchor(null);
  const subheaderSx = { lineHeight: "2rem", bgcolor: "var(--rd-fx-surface)" };

  return (
    <>
      <Tooltip title={text("Account")}>
        <IconButton
          data-testid="shell-account-menu-trigger"
          aria-label={
            agent.initials
              ? `${agent.initials}, Account menu for ${agent.name}`
              : `Account menu for ${agent.name}`
          }
          aria-haspopup="menu"
          aria-expanded={Boolean(anchor)}
          aria-controls={anchor ? id : undefined}
          color="inherit"
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <Avatar
            aria-hidden
            sx={{
              width: 32,
              height: 32,
              bgcolor: "primary.main",
              color: "primary.contrastText",
              fontSize: "var(--rd-fx-type-caption)",
            }}
          >
            {agent.initials}
          </Avatar>
        </IconButton>
      </Tooltip>
      <Menu
        data-portal-chrome
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        disableScrollLock
        variant={mobile ? "selectedMenu" : "menu"}
        MenuListProps={{
          id,
          "aria-label": text("Account"),
          ...({ "data-testid": "shell-account-menu" } as Record<string, string>),
        }}
        PaperProps={{
          sx: {
            minWidth: 224,
            maxWidth: 288,
            bgcolor: "var(--rd-fx-surface)",
          },
        }}
      >
        {!mobile && (
          <ListSubheader component="li" sx={{ py: 1, bgcolor: "var(--rd-fx-surface)" }}>
            <Typography variant="body2" fontWeight={700} noWrap title={agent.name}>
              {agent.name}
            </Typography>
            {agent.agentCode && (
              <Typography variant="caption" color="text.secondary" display="block" noWrap>
                Agent code: {agent.agentCode}
              </Typography>
            )}
            <StatusBadge status="success" label="Active" />
          </ListSubheader>
        )}
        {!mobile && <Divider component="li" />}
        <ListSubheader component="li" sx={subheaderSx}>
          {text("Account")}
        </ListSubheader>
        {(mobile ? [profilePage] : [profilePage, downloadsPage, kycPage]).map(({ path, label }) => (
          <MenuItem
            key={path}
            data-testid={`shell-account-${path.slice(1).replaceAll("/", "-")}`}
            component={NavLink}
            to={path}
            onClick={close}
            sx={{ "&[aria-current=page]": activeTint }}
          >
            {text(label)}
          </MenuItem>
        ))}
        {!mobile && showSubagents && <Divider component="li" />}
        {!mobile && showSubagents && (
          <ListSubheader component="li" sx={subheaderSx}>
            Business
          </ListSubheader>
        )}
        {!mobile && showSubagents && (
          <MenuItem
            data-testid="shell-account-subagents"
            component={NavLink}
            to={subagentsPage.path}
            onClick={close}
            sx={{ "&[aria-current=page]": activeTint }}
          >
            {subagentsPage.label}
          </MenuItem>
        )}
        <Divider component="li" />
        <ListSubheader component="li" sx={subheaderSx}>
          {text(mobile ? "Security" : "Security settings")}
        </ListSubheader>
        {(mobile ? securityPages : [securityPage, ...securityPages]).map(({ label, path }) => (
          <MenuItem
            key={path}
            data-testid={`shell-account-${path.slice(1).replaceAll("/", "-")}`}
            component={NavLink}
            to={path}
            end
            onClick={close}
            sx={{ "&[aria-current=page]": activeTint }}
          >
            {label}
          </MenuItem>
        ))}
        <Divider component="li" />
        <ListSubheader component="li" sx={subheaderSx}>
          Help
        </ListSubheader>
        {[supportPage, ...Object.values(legalPages)].map(({ path, label }) => (
          <MenuItem
            key={path}
            data-testid={`shell-account-${path.slice(1).replaceAll("/", "-")}`}
            component={NavLink}
            to={path}
            onClick={close}
          >
            {label}
          </MenuItem>
        ))}
        {mobile && <Divider component="li" />}
        {mobile && (
          <ListSubheader component="li" sx={subheaderSx}>
            {languageSwitchMessages.label[language]}
          </ListSubheader>
        )}
        {mobile && languageMenuItems("shell-language", language, close)}
        {!mobile && <Divider component="li" />}
        {!mobile && (
          <ListSubheader component="li" sx={subheaderSx}>
            Theme
          </ListSubheader>
        )}
        {!mobile &&
          (Object.keys(themeOptions) as ThemeMode[]).map((option) => (
            <MenuItem
              key={option}
              data-testid={`shell-account-theme-${option}`}
              role="menuitemradio"
              aria-checked={mode === option}
              selected={mode === option}
              onClick={() => {
                setMode(option);
                close();
              }}
            >
              {themeOptions[option]}
            </MenuItem>
          ))}
        <Divider component="li" />
        <MenuItem
          data-testid="shell-account-sign-out"
          onClick={() => {
            close();
            onLogout();
          }}
          sx={{ color: "error.main" }}
        >
          {text("Sign out")}
        </MenuItem>
      </Menu>
    </>
  );
}

export function Layout({ remotes, children }: PropsWithChildren<{ remotes: LoadedRemote[] }>) {
  const { pathname } = useLocation();
  const { language } = useLanguage();
  const text = (label: string) => chromeText(label, language);
  const mobile = useMediaQuery("(max-width: 1023.95px)");
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [drawer, setDrawer] = useState(false);
  const [searchView, setSearchView] = useState<SearchView>();
  const [signOutMessage, setSignOutMessage] = useState<string | null>(null);
  const drawerId = useId();
  const drawerOpen = mobile && drawer;

  const session = useSession();
  const { logout } = useSessionActions();
  const agent = session.status === "active" ? session.agent : undefined;
  const accountAgent = agent && {
    id: agent.id,
    agentCode: agent.agentCode,
    name: agent.name,
    initials: agent.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase(),
  };

  const home = useGetHomeQuery(undefined, { skip: !agent, refetchOnFocus: true });
  const summary = useGetDashboardSummaryQuery(undefined, { skip: !agent });
  const favourites = useServiceFavourites(agent?.id);
  const serviceMix = useSettledServiceMix(agent ? summary : {}, `${pathname}:${agent?.id ?? ""}`);
  const registeredServices = shellServices(remotes, home.currentData?.tiles);
  const localizedServices: Readonly<Record<string, string>> = serviceLabelsFor(language);
  const services = registeredServices.map((service) => ({
    ...service,
    name:
      language === "hi" ? (localizedServices[service.code] ?? text(service.name)) : service.name,
    availability:
      service.entitlement &&
      !agent?.entitlements.some(
        ({ serviceCode, enabled }) => enabled && serviceCode === service.entitlement,
      )
        ? ("not_enabled" as const)
        : service.availability,
  }));
  const orderedServices = orderServices(services, (service) => service.code, {
    favourites,
    serviceMix,
  }).ordered;
  const currentService = services
    .filter(({ path }) => matchPath({ path, end: false }, pathname))
    .sort((left, right) => right.path.length - left.path.length)[0];
  const isHome = Boolean(matchPath("/dashboard", pathname) || matchPath("/", pathname));
  const detailPages = [subagentDetailPage, kycPartnerPage, creditDepositBanksPage];
  const pageName =
    [...pages, ...detailPages, subagentsPage, supportPage].find(({ path }) =>
      matchPath(path, pathname),
    )?.label ??
    currentService?.name ??
    (matchPath("/profile/*", pathname)
      ? "Profile"
      : matchPath("/subagents/*", pathname) || matchPath("/subagents", pathname)
        ? "Sub-agents"
        : isHome
          ? "Home"
          : "Page not found");

  const walletState = useMaskedWalletBalance({ skip: !agent, refetchOnFocus: true });
  useTransactionEvents();

  function performSignOut() {
    setSignOutMessage(null);
    releaseLeaveGuards();
    void logout().catch(() => {});
  }

  function signOut() {
    const activeGuards = getActiveLeaveGuards();
    if (activeGuards.length > 0) {
      const guard =
        activeGuards.find((item) =>
          /qr|live|unknown|pending|in[- ]flight/i.test(`${item.title} ${item.message}`),
        ) ?? activeGuards[0];
      setSignOutMessage(guard.message);
      return;
    }
    performSignOut();
  }

  const showSubagents = agent?.role === "distributor";

  const parentCrumbs =
    isHome || mobile
      ? []
      : [
          { label: "Home", path: "/dashboard" },
          ...(matchPath("/profile/*", pathname) && !matchPath("/profile", pathname)
            ? [{ label: profilePage.label, path: profilePage.path }]
            : []),
          ...(matchPath(subagentDetailPage.path, pathname)
            ? [{ label: subagentsPage.label, path: subagentsPage.path }]
            : []),
          ...(matchPath(kycPartnerPage.path, pathname)
            ? [{ label: kycPage.label, path: kycPage.path }]
            : []),
          ...(matchPath(creditDepositBanksPage.path, pathname)
            ? [{ label: currentService?.name ?? "Wallet top-up", path: "/credit" }]
            : []),
        ];

  const breadcrumbs = (
    <Breadcrumbs
      data-portal-chrome
      aria-label="Breadcrumb"
      separator="›"
      sx={{
        minWidth: 0,
        "& ol": { flexWrap: "nowrap" },
        "& li:not(.MuiBreadcrumbs-separator)": { minWidth: 0 },
        "& .MuiBreadcrumbs-li:last-child": { flex: "0 1 auto" },
      }}
    >
      {parentCrumbs.map((crumb) => (
        <Link
          key={crumb.path}
          component={RouterLink}
          to={crumb.path}
          underline="hover"
          variant="body2"
          color="text.secondary"
          sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}
        >
          {text(crumb.label)}
        </Link>
      ))}
      <Typography
        component="span"
        variant="h6"
        aria-current="page"
        color="text.primary"
        title={text(pageName)}
        sx={{
          display: "block",
          // Mobile: the page h1 right below is the one visible title; keep this for screen readers.
          ...(mobile && {
            position: "absolute",
            width: "1px",
            height: "1px",
            overflow: "hidden",
            clipPath: "inset(50%)",
            whiteSpace: "nowrap",
          }),
        }}
      >
        {text(pageName)}
      </Typography>
    </Breadcrumbs>
  );
  const search = (
    <ShellSearch
      services={orderedServices}
      recent={home.currentData?.recentTransactions}
      shortcutEnabled={!drawerOpen}
      view={searchView}
      setView={setSearchView}
    />
  );
  const walletLabels = {
    showLabel: text("Show balance"),
    hideLabel: text("Hide balance"),
    refreshLabel: text("Refresh balance"),
  };
  const languageSwitch = <LanguageSwitch testId="shell-language-select" />;
  const balanceChip = (
    <Tooltip
      title={
        walletState.revealed && walletState.held !== undefined
          ? `${text("Held")}: ${formatInr(walletState.held / 100)}`
          : ""
      }
      describeChild
    >
      <Stack
        direction="row"
        alignItems="center"
        gap={0.75}
        sx={{
          mr: { xs: "auto", sm: 0 },
          px: 1.25,
          py: 0.5,
          borderRadius: 999,
          fontSize: "var(--rd-fx-type-small)",
          fontWeight: 600,
          ...(mobile
            ? { border: "1px solid var(--rd-fx-border)" }
            : {
                height: 40,
                color: "inherit",
                bgcolor: "color-mix(in srgb, var(--rd-text-inverse) 12%, transparent)",
              }),
        }}
      >
        <AccountBalanceWalletOutlined sx={{ fontSize: 18 }} />
        {walletState.isError ? (
          <Stack direction="row" alignItems="center" gap={0.5}>
            <Typography component="span" variant="caption" aria-label={text("Balance unavailable")}>
              {text("Balance unavailable")}
            </Typography>
            <MaskedBalance
              revealed={false}
              onToggle={walletState.toggle}
              onRefresh={walletState.refresh}
              refreshing={walletState.refreshing}
              maskedText=""
              compact
              {...walletLabels}
              testId="shell-wallet-balance"
            />
          </Stack>
        ) : walletState.isLoading ? (
          <Typography component="span" variant="caption" aria-label={text("Loading balance")}>
            {text("Loading balance")}
          </Typography>
        ) : (
          <MaskedBalance
            amount={walletState.available}
            revealed={walletState.revealed}
            onToggle={walletState.toggle}
            onRefresh={walletState.refresh}
            refreshing={walletState.refreshing}
            compact
            {...walletLabels}
            testId="shell-wallet-balance"
          />
        )}
      </Stack>
    </Tooltip>
  );
  const notifications = agent && (
    <Notifications
      key={agent.id}
      agentId={agent.id}
      home={home.currentData}
      failed={home.isError}
    />
  );
  const account = accountAgent && (
    <AccountMenu
      agent={accountAgent}
      onLogout={signOut}
      mobile={mobile}
      showSubagents={showSubagents}
    />
  );

  return (
    <Box
      data-portal-layout
      sx={{
        position: "relative",
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        pb: mobile
          ? `calc(var(--rd-mobile-navigation-height, ${mobileNavigationHeight}) + 16px)`
          : 1,
        pt: mobile ? 0 : 1,
        "@media print": { pt: 0 },
      }}
    >
      <GlobalStyles
        styles={{
          html: {
            scrollPaddingBottom: mobile
              ? `calc(var(--rd-mobile-navigation-height, ${mobileNavigationHeight}) + 24px)`
              : "24px",
          },
        }}
      />
      <Link
        data-portal-chrome
        href="#main-content"
        sx={{
          position: "fixed",
          insetInlineStart: 16,
          top: 8,
          zIndex: "tooltip",
          px: 2,
          minHeight: 44,
          alignItems: "center",
          display: "inline-flex",
          bgcolor: "background.paper",
          "&:not(:focus)": { clipPath: "inset(50%)" },
        }}
      >
        Skip to content
      </Link>
      {mobile ? (
        <Dialog
          data-portal-chrome
          open={drawerOpen}
          transitionDuration={reducedMotion ? 0 : 180}
          sx={{ "& .MuiDialog-container": { justifyContent: "flex-start" } }}
          PaperProps={{
            id: drawerId,
            "aria-modal": true,
            "aria-label": text("Navigation"),
            sx: {
              m: 0,
              width: 260,
              maxWidth: "100vw",
              height: "100%",
              maxHeight: "100%",
              borderRadius: 0,
              borderInlineEnd: 1,
              borderColor: "divider",
            },
          }}
        >
          <MobileDrawerNavigation
            services={services}
            currentPath={currentService?.path}
            agent={accountAgent}
            showSubagents={showSubagents}
            onClose={() => setDrawer(false)}
          />
        </Dialog>
      ) : null}
      {mobile ? (
        <AppBar
          data-portal-chrome
          position="static"
          sx={{
            width: "auto",
            flexShrink: 0,
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Toolbar
            disableGutters
            sx={{
              ...contentWidth,
              gap: 0.5,
              minHeight: { xs: 56, sm: 56 },
              "& > .MuiIconButton-root": { minWidth: 44, minHeight: 44, p: 0, flexShrink: 0 },
            }}
          >
            <IconButton
              data-testid="shell-drawer-open"
              aria-label={text("Open navigation")}
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              aria-controls={drawerOpen ? drawerId : undefined}
              onClick={() => setDrawer(true)}
              color="inherit"
            >
              <MenuOutlined fontSize="small" />
            </IconButton>
            <Box sx={{ flex: 1, minWidth: 0 }}>{breadcrumbs}</Box>
            {search}
            {notifications}
            {account}
          </Toolbar>
        </AppBar>
      ) : (
        <AppBar
          data-portal-chrome
          position="static"
          sx={{
            width: "calc(100% - 48px)",
            maxWidth: 1392,
            mx: "auto",
            flexShrink: 0,
            borderRadius: "22px",
            bgcolor: "var(--rd-primary-shadow)",
            color: "var(--rd-text-inverse)",
            "& :focus-visible, & .Mui-focusVisible": {
              outlineColor: "var(--rd-text-inverse)",
            },
          }}
        >
          <Toolbar
            disableGutters
            sx={{
              display: "grid",
              gridTemplateColumns: "minmax(max-content, 1fr) auto minmax(max-content, 1fr)",
              minHeight: { sm: 64 },
              px: { md: 2, lg: 3 },
              gap: 1,
            }}
          >
            <Link
              component={RouterLink}
              to="/dashboard"
              underline="none"
              sx={{ justifySelf: "start", borderRadius: 1 }}
            >
              <PortalBrand inverse markSize={40} />
            </Link>
            <DesktopNavigation
              services={services}
              currentPath={currentService?.path}
              isHome={isHome}
            />
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="flex-end"
              spacing={0.5}
              sx={{
                "& > .MuiIconButton-root": { minWidth: 48, minHeight: 48 },
                "& > .MuiIconButton-root:not([aria-haspopup=menu])": {
                  border: "1px solid var(--rd-neutral-0-a200)",
                },
              }}
            >
              {search}
              {notifications}
              {balanceChip}
              {languageSwitch}
              {account}
            </Stack>
          </Toolbar>
        </AppBar>
      )}
      {mobile && (
        <MobileNavigation
          pathname={pathname}
          balanceChip={balanceChip}
          onSearch={() => setSearchView("palette")}
          services={services}
          favourites={favourites}
          serviceMix={serviceMix}
          onToggleFavourite={agent ? (code) => toggleServiceFavourite(agent.id, code) : undefined}
          currentPath={currentService?.path}
          showSubagents={showSubagents}
          onLogout={signOut}
        />
      )}
      <Box
        component="main"
        id="main-content"
        data-portal-layout
        tabIndex={-1}
        sx={{
          minWidth: 0,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          pt: { xs: 2, md: mobile || isHome ? 3 : 0 },
          pb: 2,
          "@media print": { p: 0 },
        }}
      >
        <Stack useFlexGap spacing={mobile ? 3 : 1} sx={{ ...contentWidth, flex: 1 }}>
          {!mobile && !isHome && breadcrumbs}
          {currentService && home.isLoading ? (
            <Typography role="status">Loading service…</Typography>
          ) : currentService?.availability === "not_enabled" ? (
            <Stack spacing={2} data-testid="service-not-enabled">
              <ServicePaymentHeader
                testId="service-not-enabled-header"
                icon={<ServiceIcon name={currentService.icon} />}
                title={currentService.name}
                description={text("Not enabled for your account")}
                navigation={null}
              />
              <EmptyState
                testId="service-not-enabled-empty"
                title={text("Not enabled for your account")}
                description={text("Ask your distributor or support to enable it.")}
                action={
                  <Link component={RouterLink} to={supportPage.path}>
                    {text(supportPage.label)}
                  </Link>
                }
              />
            </Stack>
          ) : (
            children
          )}
          <SupportFooter signedIn sx={{ mt: "auto" }} />
        </Stack>
      </Box>
      <LeaveGuardDialog
        open={signOutMessage !== null}
        title="Sign out anyway?"
        message={signOutMessage ?? ""}
        stayLabel="Stay"
        leaveLabel="Sign out"
        onStay={() => setSignOutMessage(null)}
        onLeave={performSignOut}
      />
    </Box>
  );
}
