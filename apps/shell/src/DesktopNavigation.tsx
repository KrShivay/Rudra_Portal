import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { MenuItem, Popover } from "@mui/material";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import { NavLink, useLocation } from "react-router-dom";
import { Box, Button, ServiceIcon, Stack, Typography, useLanguage } from "@rd/ui";
import { chromeText } from "./messages";
import {
  activeTint,
  groupServices,
  overviewPages,
  registrationPage,
  type ShellService,
} from "./navigation";

const highlighted = {
  color: "var(--rd-p-navigation-active-text)",
  bgcolor: "var(--rd-p-navigation-active)",
};
const navItem = {
  borderRadius: "var(--rd-fx-radius-pill)",
  px: { md: 1.5, lg: 2 },
  minHeight: 48,
  fontSize: "var(--rd-fx-type-body)",
  fontWeight: 500,
  color: "var(--rd-p-navigation-text)",
  whiteSpace: "nowrap",
  "&:hover, &[aria-current=page], &[aria-expanded=true]": highlighted,
  "& .MuiButton-endIcon": { ml: 0.5 },
} as const;
const digitIndex = (key: string) => (/^[1-9]$/.test(key) ? Number(key) - 1 : -1);

export function DesktopNavigation({
  services,
  currentPath,
  isHome,
}: {
  services: ShellService[];
  currentPath?: string;
  isHome: boolean;
}) {
  const { language } = useLanguage();
  const text = (label: string) => chromeText(label, language);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const { key } = useLocation();
  const menuId = useId();
  const groups = groupServices(services);
  const ordered = groups.flatMap(([, entries]) => entries);
  const settlement = services.find(
    ({ code, availability }) => code === "settlement" && availability !== "not_enabled",
  );
  const servicesCurrent = Boolean(currentPath && currentPath !== settlement?.path);
  const close = () => setAnchor(null);

  useEffect(() => setAnchor(null), [key]);

  function handleMenuKey(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    const current = items.indexOf(document.activeElement as HTMLElement);
    const shortcut = items[digitIndex(event.key)];
    if (shortcut) {
      event.preventDefault();
      if (!event.repeat) shortcut.click();
      return;
    }

    let next: HTMLElement | undefined;
    switch (event.key) {
      case "ArrowDown":
        next = items[(current + 1) % items.length];
        break;
      case "ArrowUp":
        next = items[current <= 0 ? items.length - 1 : current - 1];
        break;
      case "ArrowLeft":
      case "ArrowRight": {
        const groups = Array.from(event.currentTarget.querySelectorAll('[role="group"]'));
        const group = items[current]?.closest('[role="group"]');
        const column = group ? groups.indexOf(group) : -1;
        const row = group
          ? Array.from(group.querySelectorAll('[role="menuitem"]')).indexOf(items[current])
          : 0;
        const offset = event.key === "ArrowRight" ? 1 : -1;
        const neighbours =
          groups[(column + offset + groups.length) % groups.length]?.querySelectorAll<HTMLElement>(
            '[role="menuitem"]',
          );
        next = neighbours?.[Math.min(row, neighbours.length - 1)];
        break;
      }
      case "Home":
        next = items[0];
        break;
      case "End":
        next = items.at(-1);
        break;
      case " ":
        event.preventDefault();
        if (!event.repeat) items[current]?.click();
        return;
      case "Tab":
        event.preventDefault();
        close();
        return;
      default:
        return;
    }
    event.preventDefault();
    next?.focus();
  }

  function openServices(button: HTMLButtonElement) {
    button.focus();
    setAnchor(button);
  }

  const [home, ...overview] = overviewPages;
  return (
    <Stack
      component="nav"
      data-testid="desktop-nav"
      aria-label={text("Main navigation")}
      direction="row"
      useFlexGap
      flexWrap="wrap"
      justifyContent="center"
      gap={0.5}
      sx={{ minWidth: 0 }}
    >
      <Button component={NavLink} to={home.path} end sx={navItem} data-testid="desktop-nav-home">
        {text(home.label)}
      </Button>
      <Button
        data-testid="desktop-nav-services"
        data-home-services-trigger={isHome || undefined}
        aria-haspopup="menu"
        aria-current={servicesCurrent ? "page" : undefined}
        aria-expanded={Boolean(anchor)}
        aria-controls={anchor ? menuId : undefined}
        endIcon={<ExpandMoreOutlined fontSize="small" />}
        onClick={(event) => openServices(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            openServices(event.currentTarget);
          }
        }}
        sx={navItem}
      >
        {text("Services")}
      </Button>
      {overview.map(({ path, label }) => (
        <Button
          key={path}
          component={NavLink}
          to={path}
          sx={navItem}
          data-testid={`desktop-nav-${path.slice(1).replaceAll("/", "-")}`}
        >
          {text(label)}
        </Button>
      ))}
      <Button
        component={NavLink}
        to={registrationPage.path}
        sx={navItem}
        data-testid="desktop-nav-registration"
      >
        {text(registrationPage.label)}
      </Button>
      {settlement && (
        <Button
          component={NavLink}
          to={settlement.path}
          sx={navItem}
          data-testid="desktop-nav-settlement"
        >
          {text("Settlement")}
        </Button>
      )}
      <Popover
        data-portal-chrome
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        disableScrollLock
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        transformOrigin={{ vertical: "top", horizontal: "center" }}
        TransitionProps={{
          onEntering: (paper) =>
            (
              paper.querySelector<HTMLElement>('[role="menuitem"]') ??
              paper.querySelector<HTMLElement>('[role="menu"]')
            )?.focus(),
        }}
        PaperProps={{
          sx: {
            mt: 1.5,
            width: 760,
            maxWidth: "calc(100vw - 32px)",
            p: 2,
            border: 1,
            borderColor: "divider",
            borderRadius: 2,
          },
        }}
      >
        <Box
          id={menuId}
          role="menu"
          data-testid="desktop-services-menu"
          tabIndex={-1}
          aria-label={text("Services")}
          onKeyDown={handleMenuKey}
          sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 1 }}
        >
          {groups.map(([label, entries], index) => (
            <Box key={text(label)} role="group" aria-labelledby={`${menuId}-${index}`}>
              <Typography
                id={`${menuId}-${index}`}
                component="div"
                variant="caption"
                color="text.secondary"
                sx={{ px: 1, mb: 0.5 }}
              >
                {text(label)}
              </Typography>
              {entries.map((service) => {
                const { path, icon, name, availability } = service;
                const current = currentPath === path;
                const shortcut = ordered.indexOf(service) + 1;
                return (
                  <MenuItem
                    key={path}
                    data-testid={`desktop-service-${service.code}`}
                    component={NavLink}
                    to={path}
                    end={!current}
                    tabIndex={-1}
                    aria-keyshortcuts={shortcut <= 9 ? String(shortcut) : undefined}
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
                    sx={{
                      gap: 1,
                      px: 1,
                      minHeight: 40,
                      borderRadius: 1,
                      whiteSpace: "normal",
                      color: availability !== "available" ? "text.secondary" : "text.primary",
                      "&[aria-current=page]": activeTint,
                      "&:focus-visible": { outlineOffset: -2 },
                    }}
                  >
                    <Box
                      sx={{
                        flex: "0 0 28px",
                        height: 28,
                        display: "grid",
                        placeItems: "center",
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 1,
                        bgcolor: "var(--rd-fx-surface-raised)",
                        color: "text.secondary",
                        "& svg": { fontSize: 16 },
                      }}
                    >
                      <ServiceIcon name={icon} />
                    </Box>
                    <Box component="span">
                      {name}
                      {availability !== "available" && (
                        <Typography
                          component="span"
                          variant="caption"
                          color="text.secondary"
                          display="block"
                        >
                          {availability === "not_enabled"
                            ? "Not enabled for your account"
                            : "Temporarily unavailable"}
                        </Typography>
                      )}
                    </Box>
                  </MenuItem>
                );
              })}
            </Box>
          ))}
        </Box>
        {!ordered.length && (
          <Typography variant="body2" color="text.secondary">
            No services available
          </Typography>
        )}
        <Stack
          direction="row"
          justifyContent="space-between"
          spacing={2}
          sx={{ mt: 1.5, pt: 1, borderTop: 1, borderColor: "divider", color: "text.secondary" }}
        >
          <Typography variant="caption">
            <kbd>1–9</kbd> open a service
          </Typography>
          <Typography variant="caption">Services and availability</Typography>
        </Stack>
      </Popover>
    </Stack>
  );
}
