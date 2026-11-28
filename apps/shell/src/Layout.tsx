import { useId, useState, type PropsWithChildren } from "react";
import { Link as RouterLink, NavLink, matchPath, useLocation } from "react-router-dom";
import {
  Avatar,
  Breadcrumbs,
  Drawer,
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
import { useGetDashboardSummaryQuery, useGetHomeQuery, useGetWalletQuery } from "@rd/api-client";
import {
  AppBar,
  Box,
  Chip,
  Link,
  PortalBrand,
  Stack,
  StatusBadge,
  Toolbar,
  Typography,
  PageHeader,
  formatInr,
  useThemeMode,
  type ThemeMode,
} from "@rd/ui";
import {
  orderServices,
  toggleServiceFavourite,
  useServiceFavourites,
  useSession,
  useSessionActions,
  useSettledServiceMix,
  useTransactionEvents,
} from "@rd/platform";
import { MobileNavigation, mobileNavigationHeight } from "./MobileNavigation";
import { MobileDrawerNavigation } from "./MobileDrawerNavigation";
import { DesktopNavigation } from "./DesktopNavigation";
import { Notifications } from "./Notifications";
import { ShellSearch, type SearchView } from "./ShellSearch";
import { SupportFooter } from "./support/SupportFooter";
import { legalPages, supportPage } from "./support/links";
import {
  activeTint,
  downloadsPage,
  kycPage,
  pages,
  profilePage,
  securityPage,
  securityPages,
  shellServices,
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
  agent: { id: string; name: string; initials: string };
  onLogout: () => void;
  mobile: boolean;
  showSubagents: boolean;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { mode, setMode } = useThemeMode();
  const id = useId();
  const close = () => setAnchor(null);

  return (
    <>
      <Tooltip title="Account">
        <IconButton
          aria-label={`Account menu for ${agent.name}`}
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
              fontSize: "0.75rem",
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
        MenuListProps={{ id, "aria-label": "Account" }}
        PaperProps={{ sx: { minWidth: 208, maxWidth: 288 } }}
      >
        {!mobile && (
          <ListSubheader sx={{ py: 1 }}>
            <Typography variant="body2" fontWeight={700} noWrap title={agent.name}>
              {agent.name}
            </Typography>
            <Typography variant="caption" display="block" title={agent.id} noWrap>
              ID: {agent.id}
            </Typography>
            <StatusBadge status="success" label="Active" />
          </ListSubheader>
        )}
        {(mobile
          ? [profilePage]
          : [profilePage, downloadsPage, kycPage, ...(showSubagents ? [subagentsPage] : [])]
        ).map(({ path, label }) => (
          <MenuItem
            key={path}
            component={NavLink}
            to={path}
            end={path !== subagentsPage.path}
            onClick={close}
            sx={{ "&[aria-current=page]": activeTint }}
          >
            {label}
          </MenuItem>
        ))}
        <ListSubheader component="li" sx={{ lineHeight: "2rem" }}>
          {mobile ? "Security" : "Security settings"}
        </ListSubheader>
        {(mobile ? securityPages : [securityPage, ...securityPages]).map(({ label, path }) => (
          <MenuItem
            key={path}
            component={NavLink}
            to={path}
            end
            onClick={close}
            sx={{ "&[aria-current=page]": activeTint, pl: 3 }}
          >
            {label}
          </MenuItem>
        ))}
        {[supportPage, ...Object.values(legalPages)].map(({ path, label }) => (
          <MenuItem key={path} component={NavLink} to={path} onClick={close}>
            {label}
          </MenuItem>
        ))}
        {!mobile && (
          <ListSubheader component="li" sx={{ lineHeight: "2rem" }}>
            Theme
          </ListSubheader>
        )}
        {!mobile &&
          (Object.keys(themeOptions) as ThemeMode[]).map((option) => (
            <MenuItem
              key={option}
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
        <MenuItem
          onClick={() => {
            close();
            onLogout();
          }}
        >
          Sign out
        </MenuItem>
      </Menu>
    </>
  );
}

export function Layout({ remotes, children }: PropsWithChildren<{ remotes: LoadedRemote[] }>) {
  const { pathname } = useLocation();
  const mobile = useMediaQuery("(max-width: 1023.95px)");
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [drawer, setDrawer] = useState(false);
  const [searchView, setSearchView] = useState<SearchView>();
  const drawerId = useId();
  const drawerOpen = mobile && drawer;

  const session = useSession();
  const { logout } = useSessionActions();
  const agent = session.status === "active" ? session.agent : undefined;
  const accountAgent = agent && {
    id: agent.id,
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
  const services = registeredServices.map((service) => ({
    ...service,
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
  const pageName =
    currentService?.name ??
    [...pages, supportPage].find(({ path }) => matchPath(path, pathname))?.label ??
    (matchPath("/profile/*", pathname)
      ? "Profile"
      : matchPath("/subagents/*", pathname) || matchPath("/subagents", pathname)
        ? "Sub-agents"
        : isHome
          ? "Home"
          : "Page not found");

  const wallet = useGetWalletQuery(undefined, { skip: !agent, refetchOnFocus: true });
  const amount = wallet.data && !wallet.isError ? formatInr(wallet.data.available / 100) : null;
  const balance = wallet.isError
    ? "Balance unavailable"
    : amount
      ? `Balance: ${amount}`
      : "Loading balance";
  useTransactionEvents();

  function signOut() {
    void logout().catch(() => {});
  }

  const showSubagents = agent?.role === "distributor";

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
        ...(mobile && { "& .MuiBreadcrumbs-separator": { mx: 0.5 } }),
      }}
    >
      {!isHome && (
        <Link
          component={RouterLink}
          to="/dashboard"
          underline="hover"
          variant="body2"
          color="text.secondary"
          sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}
        >
          Home
        </Link>
      )}
      <Typography
        component="span"
        variant="h6"
        aria-current="page"
        color="text.primary"
        title={pageName}
        sx={{ display: "block", overflowWrap: "anywhere" }}
      >
        {pageName}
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
  const balanceChip = (
    <Tooltip
      title={wallet.data && amount ? `Held: ${formatInr(wallet.data.held / 100)}` : ""}
      describeChild
    >
      <Chip
        aria-label={balance}
        tabIndex={amount ? 0 : undefined}
        label={amount ?? balance}
        icon={<AccountBalanceWalletOutlined />}
        variant={mobile ? "outlined" : "filled"}
        sx={{
          mr: { xs: "auto", sm: 0 },
          "& .MuiChip-icon": { fontSize: 18, color: mobile ? undefined : "inherit" },
          ...(!mobile && {
            height: 40,
            color: "inherit",
            bgcolor: "color-mix(in srgb, var(--rd-text-inverse) 12%, transparent)",
          }),
        }}
      />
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
        <Drawer
          data-portal-chrome
          open={drawerOpen}
          onClose={() => setDrawer(false)}
          transitionDuration={reducedMotion ? 0 : 180}
          PaperProps={{
            id: drawerId,
            role: "dialog",
            "aria-modal": true,
            "aria-label": "Navigation",
            sx: { width: 260, maxWidth: "100vw", borderInlineEnd: 1, borderColor: "divider" },
          }}
        >
          <MobileDrawerNavigation
            services={services}
            currentPath={currentService?.path}
            agent={accountAgent}
            showSubagents={showSubagents}
            onClose={() => setDrawer(false)}
          />
        </Drawer>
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
              aria-label="Open navigation"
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
            <Stack spacing={2} alignItems="flex-start">
              <PageHeader title="Not enabled for your account" />
              <Typography>Ask your distributor or support to enable it.</Typography>
              <Link component={RouterLink} to={supportPage.path}>
                Help &amp; support
              </Link>
            </Stack>
          ) : (
            children
          )}
          <SupportFooter signedIn sx={{ mt: "auto" }} />
        </Stack>
      </Box>
    </Box>
  );
}
