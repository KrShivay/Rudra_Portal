import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { IconButton, MenuItem, MenuList } from "@mui/material";
import PersonOutline from "@mui/icons-material/PersonOutline";
import BarChartOutlined from "@mui/icons-material/BarChartOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import GridViewOutlined from "@mui/icons-material/GridViewOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import { matchPath, NavLink } from "react-router-dom";
import { Box, Button, Dialog, ServiceIcon, Stack, ThemeModeSwitch, Typography } from "@rd/ui";
import {
  activeTint,
  downloadsPage,
  profilePages,
  subagentsPage,
  type ShellService,
} from "./navigation";

const accountPages = [
  ...profilePages,
  downloadsPage,
  { path: "/statement", label: "Statement" },
  { path: "/credit", label: "Load wallet" },
];
const bottomInset = "max(18px, env(safe-area-inset-bottom, 0px))";
export const mobileNavigationHeight = `calc(62px + ${bottomInset})`;

const navItem = {
  color: "var(--rd-fx-text-tertiary)",
  minHeight: 44,
  minWidth: 44,
  flex: "1 1 0",
  flexDirection: "column",
  justifyContent: "flex-start",
  gap: "3px",
  px: 0,
  pt: "10px",
  pb: 0,
  lineHeight: 1.3,
  whiteSpace: "normal",
  overflowWrap: "anywhere",
  fontSize: "0.6875rem",
  fontWeight: 500,
  "& .MuiSvgIcon-root": { fontSize: 22 },
  "&[aria-current=page]": { color: "var(--rd-fx-brand-text)", fontWeight: 600 },
} as const;

export function MobileNavigation({
  pathname,
  balanceChip,
  onSearch,
  services,
  currentPath,
  showSubagents = false,
  onLogout,
}: {
  pathname: string;
  balanceChip: ReactNode;
  onSearch: () => void;
  services: ShellService[];
  currentPath?: string;
  showSubagents?: boolean;
  onLogout: () => void;
}) {
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = navigation.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const update = () =>
      document.documentElement.style.setProperty(
        "--rd-mobile-navigation-height",
        element.getBoundingClientRect().height + "px",
      );
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--rd-mobile-navigation-height");
    };
  }, []);
  const [state, setState] = useState<{ sheet: "services" | "account"; open: boolean }>({
    sheet: "services",
    open: false,
  });
  const { open, sheet } = state;
  const titleId = useId();
  const title = sheet === "services" ? "Services" : "Account";
  const accountCurrent = ["/profile/*", "/statement", downloadsPage.path, "/subagents/*"].some(
    (path) => matchPath(path, pathname),
  );
  const close = () => setState({ sheet, open: false });

  return (
    <>
      <Stack
        component="nav"
        ref={navigation}
        data-portal-chrome
        aria-label="Bottom navigation"
        direction="row"
        sx={{
          position: "fixed",
          insetInline: 0,
          bottom: 0,
          zIndex: "appBar",
          boxSizing: "border-box",
          minHeight: mobileNavigationHeight,
          pb: bottomInset,
          px: "8px",
          bgcolor: "var(--rd-fx-surface)",
          borderTop: "1px solid var(--rd-fx-border)",
          "body:has(.MuiDialog-paperFullScreen) &": { visibility: "hidden" },
        }}
      >
        <Button component={NavLink} to="/dashboard" end sx={navItem}>
          <HomeOutlined />
          Home
        </Button>
        <Button
          data-home-services-trigger
          aria-haspopup="dialog"
          aria-expanded={open && sheet === "services"}
          onClick={() => setState({ sheet: "services", open: true })}
          aria-current={currentPath ? "page" : undefined}
          sx={navItem}
        >
          <GridViewOutlined />
          Services
        </Button>
        <Button aria-haspopup="dialog" onClick={onSearch} sx={navItem}>
          <SearchOutlined />
          Search
        </Button>
        <Button component={NavLink} to="/reports" sx={navItem}>
          <BarChartOutlined />
          Reports
        </Button>
        <Button
          aria-haspopup="dialog"
          aria-expanded={open && sheet === "account"}
          onClick={() => setState({ sheet: "account", open: true })}
          aria-current={accountCurrent ? "page" : undefined}
          sx={navItem}
        >
          <PersonOutline />
          Account
        </Button>
      </Stack>
      <Dialog
        data-portal-chrome
        open={open}
        onClose={close}
        aria-labelledby={titleId}
        maxWidth={false}
        sx={{ "& .MuiDialog-container": { alignItems: "flex-end" } }}
        PaperProps={{
          sx: {
            m: 0,
            width: "100%",
            maxWidth: "100%",
            pb: "env(safe-area-inset-bottom, 0px)",
            maxHeight: "calc(100% - 24px)",
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
          },
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ px: 3, py: 2 }}
        >
          <Typography component="h2" variant="h6" id={titleId}>
            {title}
          </Typography>
          <IconButton aria-label={`Close ${title.toLowerCase()}`} onClick={close}>
            <CloseOutlined />
          </IconButton>
        </Stack>
        <MenuList
          aria-labelledby={titleId}
          autoFocusItem={open}
          sx={
            sheet === "services"
              ? {
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 0.5,
                  px: 1,
                  "& .MuiMenuItem-root": { whiteSpace: "normal", gap: 1, borderRadius: 1 },
                }
              : undefined
          }
        >
          {sheet === "services" ? (
            services.length ? (
              services.map(({ path, icon, name, availability }) => (
                <MenuItem
                  key={path}
                  component={NavLink}
                  to={path}
                  selected={currentPath === path}
                  onClick={(event) => {
                    if (availability === "not_enabled") event.preventDefault();
                    else close();
                  }}
                  aria-disabled={availability === "not_enabled" || undefined}
                  title={
                    availability === "not_enabled"
                      ? "Ask your distributor or support to enable it"
                      : undefined
                  }
                >
                  <Box
                    sx={{
                      color: availability !== "available" ? "text.secondary" : "primary.main",
                      display: "flex",
                    }}
                  >
                    <ServiceIcon name={icon} />
                  </Box>
                  <Box
                    sx={{
                      minWidth: 0,
                      overflowWrap: "anywhere",
                      color: availability !== "available" ? "text.secondary" : undefined,
                    }}
                  >
                    {name}
                    {availability !== "available" && (
                      <Typography component="span" variant="caption" display="block">
                        {availability === "not_enabled"
                          ? "Not enabled for your account"
                          : "Temporarily unavailable"}
                      </Typography>
                    )}
                  </Box>
                </MenuItem>
              ))
            ) : (
              <MenuItem disabled sx={{ gridColumn: "1 / -1" }}>
                No services available
              </MenuItem>
            )
          ) : (
            [...accountPages, ...(showSubagents ? [subagentsPage] : [])].map(({ label, path }) => (
              <MenuItem
                key={path}
                component={NavLink}
                to={path}
                end
                onClick={close}
                sx={{ "&[aria-current=page]": activeTint }}
              >
                {label}
              </MenuItem>
            ))
          )}
          {sheet === "account" && (
            <MenuItem
              onClick={() => {
                close();
                onLogout();
              }}
            >
              Sign out
            </MenuItem>
          )}
        </MenuList>
        {sheet === "account" && (
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ px: 2, pb: 1 }}
          >
            {balanceChip}
            <ThemeModeSwitch />
          </Stack>
        )}
      </Dialog>
    </>
  );
}
