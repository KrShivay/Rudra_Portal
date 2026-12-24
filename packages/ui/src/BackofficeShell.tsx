// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Include the asset declaration when apps compile UI source.
/// <reference path="./assets.d.ts" />

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Close from "@mui/icons-material/Close";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import MenuIcon from "@mui/icons-material/Menu";
import {
  Avatar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  Link,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { cssVar } from "@rd/tokens";
import brandMark from "../../../assets/brand/brand-logo-mark.svg?raw";
import { focusRing, tabularNumerals } from "./theme";

export type BackofficeNavItem = {
  id?: string;
  label: string;
  icon: ReactNode;
  href: string;
  badge?: number;
  active?: boolean;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
};

export type BackofficeNavGroup = {
  id?: string;
  label: string;
  items: readonly BackofficeNavItem[];
};

export type BackofficeStaffProfile = {
  name: string;
  role?: string;
  email?: string;
  onSignOut?: () => void;
  signingOut?: boolean;
  signOutLabel?: string;
  menuItems?: ReactNode;
};

export type BackofficeShellProps = PropsWithChildren<{
  productName: string;
  environment?: string;
  navGroups: readonly BackofficeNavGroup[];
  navLabel?: string;
  skipLinkLabel?: string;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  autoCollapse?: boolean;
  storageKey?: string;
  searchSlot?: ReactNode;
  themeSwitchSlot?: ReactNode;
  topBarStart?: ReactNode;
  staff?: BackofficeStaffProfile;
  onNavigate?: (href: string, event: MouseEvent<HTMLAnchorElement>) => void;
}>;

const DEFAULT_STORAGE_KEY = "rd-backoffice-sidebar-collapsed";
const EXPANDED_WIDTH = 240;
const RAIL_WIDTH = 64;
const DRAWER_WIDTH = 280;
const TOPBAR_HEIGHT = 52;

function readCollapsedPreference(storageKey: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // Ignore storage errors in restricted environments.
  }
  return fallback;
}

function writeCollapsedPreference(storageKey: string, value: boolean) {
  try {
    window.localStorage.setItem(storageKey, String(value));
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function BrandIdentity({
  productName,
  environment,
  compact = false,
}: {
  productName: string;
  environment?: string;
  compact?: boolean;
}) {
  return (
    <Stack direction="row" alignItems="center" spacing={1.25} sx={{ minWidth: 0 }}>
      <Box
        component="span"
        aria-hidden="true"
        sx={{
          flexShrink: 0,
          width: 28,
          height: 28,
          "& svg": { display: "block", width: "100%", height: "100%" },
        }}
        dangerouslySetInnerHTML={{ __html: brandMark }}
      />
      {!compact && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
          <Typography
            component="span"
            variant="subtitle1"
            fontWeight={700}
            noWrap
            sx={{ color: cssVar("fx-foreground"), letterSpacing: "-0.01em" }}
          >
            {productName}
          </Typography>
          {environment && (
            <Box
              component="span"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                px: 0.75,
                height: 20,
                borderRadius: cssVar("fx-radius-pill"),
                border: `1px solid ${cssVar("fx-status-info-border")}`,
                bgcolor: cssVar("fx-status-info-bg"),
                color: cssVar("fx-status-info-fg"),
                fontSize: cssVar("fx-type-caption"),
                fontWeight: 600,
                letterSpacing: "0.03em",
                textTransform: "uppercase",
                flexShrink: 0,
              }}
            >
              {environment}
            </Box>
          )}
        </Stack>
      )}
    </Stack>
  );
}

/** Shared collapsible sidebar + 52px utility top-bar shell for Admin and KYC portals. */
export function BackofficeShell({
  productName,
  environment,
  navGroups,
  navLabel = "Back-office navigation",
  skipLinkLabel = "Skip to content",
  collapsed: controlledCollapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  autoCollapse = false,
  storageKey = DEFAULT_STORAGE_KEY,
  searchSlot,
  themeSwitchSlot,
  topBarStart,
  staff,
  onNavigate,
  children,
}: BackofficeShellProps) {
  const isDesktop = useMediaQuery("(min-width: 1024px)", { defaultMatches: true });
  const isWide = useMediaQuery("(min-width: 1280px)", { defaultMatches: true });

  const [persistedCollapsed, setPersistedCollapsed] = useState(() =>
    readCollapsedPreference(storageKey, defaultCollapsed),
  );
  const [workspaceOverride, setWorkspaceOverride] = useState<boolean | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileAnchor, setProfileAnchor] = useState<HTMLElement | null>(null);

  const drawerNavId = useId();
  const profileButtonId = useId();
  const mainId = useId();
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setWorkspaceOverride(null);
  }, [autoCollapse]);

  const effectiveCollapsed = useMemo(() => {
    if (controlledCollapsed !== undefined) return controlledCollapsed;
    if (autoCollapse) return workspaceOverride ?? true;
    if (!isWide) return workspaceOverride ?? true;
    return persistedCollapsed;
  }, [controlledCollapsed, autoCollapse, workspaceOverride, isWide, persistedCollapsed]);

  function toggleCollapsed() {
    const next = !effectiveCollapsed;
    if (controlledCollapsed === undefined) {
      if (autoCollapse || !isWide) {
        setWorkspaceOverride(next);
      } else {
        setPersistedCollapsed(next);
        writeCollapsedPreference(storageKey, next);
      }
    }
    onCollapsedChange?.(next);
  }

  function renderNavList(railOnly: boolean, inDrawer: boolean) {
    return (
      <Stack
        component="nav"
        aria-label={navLabel}
        spacing={2}
        sx={{ flex: 1, overflowY: "auto", overflowX: "hidden", px: railOnly ? 1 : 1.5, py: 1.5 }}
      >
        {navGroups.map((group, groupIndex) => {
          if (group.items.length === 0) return null;
          return (
            <Box key={group.id ?? `${group.label}-${groupIndex}`}>
              {!railOnly && (
                <Typography
                  component="div"
                  variant="caption"
                  sx={{
                    px: 1.25,
                    pb: 0.75,
                    color: cssVar("fx-text-tertiary"),
                    fontWeight: 600,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    display: "block",
                  }}
                >
                  {group.label}
                </Typography>
              )}
              <Stack component="ul" spacing={0.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
                {group.items.map((item, itemIndex) => {
                  const itemKey = item.id ?? `${item.href}-${itemIndex}`;
                  const hasBadge = item.badge !== undefined && item.badge > 0;
                  const linkNode = (
                    <Box
                      component="a"
                      href={item.href}
                      aria-current={item.active ? "page" : undefined}
                      aria-label={
                        railOnly && hasBadge
                          ? `${item.label} (${item.badge})`
                          : railOnly
                            ? item.label
                            : undefined
                      }
                      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                        item.onClick?.(event);
                        onNavigate?.(item.href, event);
                        if (inDrawer) setDrawerOpen(false);
                      }}
                      sx={{
                        position: "relative",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: railOnly ? "center" : "flex-start",
                        gap: 1.25,
                        minHeight: 40,
                        px: railOnly ? 0 : 1.25,
                        borderRadius: cssVar("fx-radius-control"),
                        textDecoration: "none",
                        color: item.active ? cssVar("fx-brand-text") : cssVar("fx-muted"),
                        bgcolor: item.active ? cssVar("fx-brand-soft") : "transparent",
                        fontWeight: item.active ? 600 : 500,
                        fontSize: cssVar("fx-type-body"),
                        transition: "background-color 120ms ease, color 120ms ease",
                        "&:hover": {
                          bgcolor: item.active
                            ? cssVar("fx-brand-soft")
                            : cssVar("fx-surface-raised"),
                          color: item.active ? cssVar("fx-brand-text") : cssVar("fx-foreground"),
                        },
                        "&:focus-visible": focusRing,
                      }}
                    >
                      <Box
                        component="span"
                        aria-hidden="true"
                        sx={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          fontSize: 20,
                        }}
                      >
                        {item.icon}
                      </Box>
                      {!railOnly && (
                        <>
                          <Box
                            component="span"
                            sx={{
                              flex: 1,
                              minWidth: 0,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.label}
                          </Box>
                          {hasBadge && (
                            <Box
                              component="span"
                              sx={{
                                ...tabularNumerals,
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                minWidth: 20,
                                height: 20,
                                px: 0.75,
                                borderRadius: cssVar("fx-radius-pill"),
                                bgcolor: item.active
                                  ? cssVar("fx-primary")
                                  : cssVar("fx-surface-raised"),
                                color: item.active
                                  ? cssVar("fx-primary-foreground")
                                  : cssVar("fx-foreground"),
                                border: item.active ? "none" : `1px solid ${cssVar("fx-border")}`,
                                fontSize: cssVar("fx-type-caption"),
                                fontWeight: 600,
                                flexShrink: 0,
                              }}
                            >
                              {item.badge}
                            </Box>
                          )}
                        </>
                      )}
                      {railOnly && hasBadge && (
                        <Box
                          component="span"
                          aria-hidden="true"
                          sx={{
                            position: "absolute",
                            top: 6,
                            right: 8,
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            bgcolor: cssVar("fx-primary"),
                          }}
                        />
                      )}
                    </Box>
                  );

                  return (
                    <li key={itemKey}>
                      {railOnly ? (
                        <Tooltip
                          title={hasBadge ? `${item.label} (${item.badge})` : item.label}
                          placement="right"
                        >
                          {linkNode}
                        </Tooltip>
                      ) : (
                        linkNode
                      )}
                    </li>
                  );
                })}
              </Stack>
            </Box>
          );
        })}
      </Stack>
    );
  }

  const sidebarWidth = effectiveCollapsed ? RAIL_WIDTH : EXPANDED_WIDTH;

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: cssVar("fx-background"),
        color: cssVar("fx-foreground"),
      }}
    >
      <Link
        data-testid="backoffice-skip-link"
        href={`#${mainId}`}
        onClick={() => mainRef.current?.focus()}
        sx={{
          position: "fixed",
          insetInlineStart: 16,
          top: 8,
          zIndex: "tooltip",
          px: 2,
          minHeight: 44,
          alignItems: "center",
          display: "inline-flex",
          bgcolor: cssVar("fx-surface"),
          color: cssVar("fx-foreground"),
          border: `1px solid ${cssVar("fx-border")}`,
          borderRadius: cssVar("fx-radius-control"),
          fontWeight: 600,
          textDecoration: "none",
          ...focusRing,
          "&:not(:focus-visible)": {
            clipPath: "inset(50%)",
            overflow: "hidden",
            width: 1,
            height: 1,
            p: 0,
          },
        }}
      >
        {skipLinkLabel}
      </Link>
      {/* 52px utility top bar */}
      <Box
        component="header"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: (theme) => theme.zIndex.appBar,
          height: TOPBAR_HEIGHT,
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          px: { xs: 1.5, sm: 2 },
          bgcolor: cssVar("fx-surface"),
          borderBottom: `1px solid ${cssVar("fx-border")}`,
        }}
      >
        {!isDesktop && (
          <IconButton
            size="small"
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            aria-controls={drawerOpen ? drawerNavId : undefined}
            onClick={() => setDrawerOpen(true)}
            sx={{ color: cssVar("fx-foreground") }}
          >
            <MenuIcon fontSize="small" />
          </IconButton>
        )}

        <BrandIdentity productName={productName} environment={environment} />

        {topBarStart && (
          <Box
            sx={{ display: { xs: "none", sm: "flex" }, alignItems: "center", minWidth: 0, ml: 1 }}
          >
            {topBarStart}
          </Box>
        )}

        <Stack direction="row" alignItems="center" spacing={1} sx={{ ml: "auto", flexShrink: 0 }}>
          {searchSlot}
          {themeSwitchSlot}
          {staff && (
            <>
              <Button
                id={profileButtonId}
                size="small"
                variant="text"
                aria-haspopup="menu"
                aria-expanded={Boolean(profileAnchor)}
                onClick={(event) => setProfileAnchor(event.currentTarget)}
                endIcon={<ExpandMoreOutlined fontSize="small" />}
                sx={{
                  px: 1,
                  gap: 1,
                  color: cssVar("fx-foreground"),
                  "&:hover": { bgcolor: cssVar("fx-surface-raised") },
                }}
              >
                <Avatar
                  sx={{
                    width: 26,
                    height: 26,
                    fontSize: cssVar("fx-type-caption"),
                    fontWeight: 600,
                    bgcolor: cssVar("fx-brand-soft"),
                    color: cssVar("fx-brand-text"),
                  }}
                >
                  {initialsFor(staff.name)}
                </Avatar>
                <Box
                  component="span"
                  sx={{
                    display: { xs: "none", sm: "inline" },
                    maxWidth: 160,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    fontWeight: 500,
                  }}
                >
                  {staff.name}
                </Box>
              </Button>
              <Menu
                anchorEl={profileAnchor}
                open={Boolean(profileAnchor)}
                onClose={() => setProfileAnchor(null)}
                MenuListProps={{ "aria-labelledby": profileButtonId }}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
                disableScrollLock
              >
                <Box sx={{ px: 2, py: 1, minWidth: 200 }}>
                  <Typography variant="body2" fontWeight={600} noWrap>
                    {staff.name}
                  </Typography>
                  {staff.role && (
                    <Typography variant="caption" color="text.secondary" display="block" noWrap>
                      {staff.role}
                    </Typography>
                  )}
                  {staff.email && (
                    <Typography variant="caption" color="text.secondary" display="block" noWrap>
                      {staff.email}
                    </Typography>
                  )}
                </Box>
                <Divider />
                {staff.menuItems}
                {staff.onSignOut && (
                  <MenuItem
                    disabled={staff.signingOut}
                    onClick={() => {
                      setProfileAnchor(null);
                      staff.onSignOut?.();
                    }}
                    sx={{ gap: 1.25 }}
                  >
                    <LogoutOutlined fontSize="small" />
                    {staff.signOutLabel ?? "Sign out"}
                  </MenuItem>
                )}
              </Menu>
            </>
          )}
        </Stack>
      </Box>

      {/* Body: collapsible desktop sidebar + main workspace */}
      <Box sx={{ flex: 1, display: "flex", minHeight: 0 }}>
        {isDesktop && (
          <Box
            component="aside"
            aria-label="Sidebar"
            data-collapsed={effectiveCollapsed ? "true" : "false"}
            sx={{
              width: sidebarWidth,
              flexShrink: 0,
              display: "flex",
              flexDirection: "column",
              position: "sticky",
              top: TOPBAR_HEIGHT,
              height: `calc(100dvh - ${TOPBAR_HEIGHT}px)`,
              bgcolor: cssVar("fx-surface"),
              borderRight: `1px solid ${cssVar("fx-border")}`,
              transition: "width 160ms ease",
            }}
          >
            {renderNavList(effectiveCollapsed, false)}
            <Box
              sx={{
                p: 1,
                borderTop: `1px solid ${cssVar("fx-border")}`,
                display: "flex",
                justifyContent: effectiveCollapsed ? "center" : "flex-end",
              }}
            >
              <Tooltip
                title={effectiveCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                placement="right"
              >
                <IconButton
                  size="small"
                  aria-label={effectiveCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  aria-expanded={!effectiveCollapsed}
                  onClick={toggleCollapsed}
                  sx={{ color: cssVar("fx-muted") }}
                >
                  {effectiveCollapsed ? (
                    <ChevronRight fontSize="small" />
                  ) : (
                    <ChevronLeft fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
            </Box>
          </Box>
        )}

        {/* Mobile/tablet (<1024px) slide-over drawer */}
        {!isDesktop && (
          <Drawer
            id={drawerNavId}
            anchor="left"
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            PaperProps={{
              sx: {
                width: DRAWER_WIDTH,
                bgcolor: cssVar("fx-surface"),
                borderRight: `1px solid ${cssVar("fx-border")}`,
                display: "flex",
                flexDirection: "column",
              },
            }}
          >
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              sx={{
                height: TOPBAR_HEIGHT,
                px: 2,
                borderBottom: `1px solid ${cssVar("fx-border")}`,
              }}
            >
              <BrandIdentity productName={productName} environment={environment} />
              <IconButton
                size="small"
                aria-label="Close navigation"
                onClick={() => setDrawerOpen(false)}
              >
                <Close fontSize="small" />
              </IconButton>
            </Stack>
            {renderNavList(false, true)}
          </Drawer>
        )}

        <Box
          component="main"
          id={mainId}
          ref={mainRef}
          tabIndex={-1}
          sx={{
            flex: 1,
            minWidth: 0,
            px: { xs: 2, sm: 3, lg: 4 },
            py: { xs: 2, sm: 3 },
            "&:focus": { outline: "none" },
          }}
        >
          <Box sx={{ width: "100%", maxWidth: 1440, mx: "auto" }}>{children}</Box>
        </Box>
      </Box>
    </Box>
  );
}
