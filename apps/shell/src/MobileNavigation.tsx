import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { IconButton, ListSubheader, MenuItem, MenuList } from "@mui/material";
import PersonOutline from "@mui/icons-material/PersonOutline";
import BarChartOutlined from "@mui/icons-material/BarChartOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import StarBorderOutlined from "@mui/icons-material/StarBorderOutlined";
import StarOutlined from "@mui/icons-material/StarOutlined";
import { matchPath, NavLink } from "react-router-dom";
import { orderServices, type ServiceUsage } from "@rd/platform";
import {
  Box,
  Button,
  Dialog,
  GridViewOutlined,
  ServiceIcon,
  Stack,
  ThemeModeSwitch,
  useLanguage,
  Typography,
} from "@rd/ui";
import { languageMenuItems, useLanguageChoices } from "./LanguageSwitch";
import { languageSwitchMessages, useChromeText } from "./messages";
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
  fontSize: "var(--rd-fx-type-caption)",
  fontWeight: 500,
  "& .MuiSvgIcon-root": { fontSize: 22 },
  "&[aria-current=page]": { color: "var(--rd-fx-brand-text)", fontWeight: 600 },
} as const;

export function MobileNavigation({
  pathname,
  balanceChip,
  onSearch,
  services,
  favourites = [],
  serviceMix = [],
  onToggleFavourite,
  currentPath,
  showSubagents = false,
  onLogout,
}: {
  pathname: string;
  balanceChip: ReactNode;
  onSearch: () => void;
  services: ShellService[];
  favourites?: readonly string[];
  serviceMix?: readonly ServiceUsage[];
  onToggleFavourite?: (code: string) => void;
  currentPath?: string;
  showSubagents?: boolean;
  onLogout: () => void;
}) {
  const { language } = useLanguage();
  const text = useChromeText(language);
  const choices = useLanguageChoices();
  const navigation = useRef<HTMLElement>(null);
  const servicesMenuRef = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    if (open && sheet === "services") {
      servicesMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }
  }, [open, sheet]);
  const titleId = useId();
  const title = text(sheet === "services" ? "Services" : "Account");
  const accountCurrent = ["/profile", "/statement", downloadsPage.path, "/subagents", "/kyc"].some(
    (path) => matchPath({ path, end: false }, pathname),
  );
  const close = () => setState({ sheet, open: false });

  const ordered = orderServices(services, (service) => service.code, { favourites, serviceMix });
  const favouriteSet = new Set(favourites);
  const hasGroups = ordered.favourites.length > 0 || ordered.mostUsed.length > 0;
  const sections = hasGroups
    ? [
        ...(ordered.favourites.length ? [{ label: "Favourites", items: ordered.favourites }] : []),
        ...(ordered.mostUsed.length ? [{ label: "Most used", items: ordered.mostUsed }] : []),
        ...(ordered.other.length ? [{ label: "More services", items: ordered.other }] : []),
      ]
    : [{ label: undefined, items: ordered.ordered }];

  function handleServicesKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (current === -1) return;
    let next: HTMLElement | undefined;
    if (event.key === "ArrowDown") next = items[(current + 1) % items.length];
    else if (event.key === "ArrowUp") next = items[current <= 0 ? items.length - 1 : current - 1];
    else if (event.key === "Home") next = items[0];
    else if (event.key === "End") next = items.at(-1);
    else return;
    event.preventDefault();
    next?.focus();
  }

  return (
    <>
      <Stack
        component="nav"
        ref={navigation}
        data-portal-chrome
        data-testid="mobile-nav"
        aria-label={text("Bottom navigation")}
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
        <Button component={NavLink} to="/dashboard" end sx={navItem} data-testid="mobile-nav-home">
          <HomeOutlined />
          {text("Home")}
        </Button>
        <Button
          data-testid="mobile-nav-services"
          data-home-services-trigger
          aria-haspopup="dialog"
          aria-expanded={open && sheet === "services"}
          onClick={() => setState({ sheet: "services", open: true })}
          aria-current={currentPath ? "page" : undefined}
          sx={navItem}
        >
          <GridViewOutlined />
          {text("Services")}
        </Button>
        <Button
          aria-haspopup="dialog"
          onClick={onSearch}
          sx={navItem}
          data-testid="mobile-nav-search"
        >
          <SearchOutlined />
          {text("Search")}
        </Button>
        <Button component={NavLink} to="/reports" sx={navItem} data-testid="mobile-nav-reports">
          <BarChartOutlined />
          {text("Reports")}
        </Button>
        <Button
          data-testid="mobile-nav-account"
          aria-haspopup="dialog"
          aria-expanded={open && sheet === "account"}
          onClick={() => setState({ sheet: "account", open: true })}
          aria-current={accountCurrent ? "page" : undefined}
          sx={navItem}
        >
          <PersonOutline />
          {text("Account")}
        </Button>
      </Stack>
      <Dialog
        dismissible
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
          <IconButton
            aria-label={`Close ${title.toLowerCase()}`}
            onClick={close}
            data-testid="mobile-sheet-close"
          >
            <CloseOutlined />
          </IconButton>
        </Stack>
        {sheet === "services" ? (
          <Box
            ref={servicesMenuRef}
            role="menu"
            data-testid="mobile-services-menu"
            aria-labelledby={titleId}
            onKeyDown={handleServicesKeyDown}
            sx={{ px: 1, pb: 1, overflowY: "auto" }}
          >
            {ordered.ordered.length ? (
              sections.map((section, sectionIndex) => {
                const groupId = `${titleId}-section-${sectionIndex}`;
                return (
                  <Box
                    key={sectionIndex}
                    role={section.label ? "group" : undefined}
                    aria-labelledby={section.label ? groupId : undefined}
                    sx={{ "& + &": { mt: 1 } }}
                  >
                    {section.label && (
                      <Typography
                        key="heading"
                        id={groupId}
                        component="div"
                        variant="caption"
                        color="text.secondary"
                        fontWeight={600}
                        sx={{ px: 1.5, py: 0.5 }}
                      >
                        {section.label}
                      </Typography>
                    )}
                    <Box
                      key="grid"
                      sx={{
                        display: "grid",
                        gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                        gap: 0.5,
                      }}
                    >
                      {section.items.map(({ code, path, icon, name, availability }) => {
                        const isFavourite = favouriteSet.has(code);
                        return (
                          <Box
                            key={path}
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              minWidth: 0,
                              borderRadius: 1,
                            }}
                          >
                            <MenuItem
                              data-testid={`mobile-service-${code}`}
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
                              sx={{
                                flex: 1,
                                minWidth: 0,
                                whiteSpace: "normal",
                                gap: 1,
                                borderRadius: 1,
                                px: 1,
                              }}
                            >
                              <Box
                                sx={{
                                  color:
                                    availability !== "available"
                                      ? "text.secondary"
                                      : "primary.main",
                                  display: "flex",
                                }}
                              >
                                <ServiceIcon name={icon} />
                              </Box>
                              <Box
                                sx={{
                                  minWidth: 0,
                                  overflowWrap: "anywhere",
                                  color:
                                    availability !== "available" ? "text.secondary" : undefined,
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
                            {onToggleFavourite && (
                              <IconButton
                                data-testid={`mobile-service-favourite-${code}`}
                                size="small"
                                aria-label={
                                  isFavourite ? "Remove from favourites" : "Add to favourites"
                                }
                                aria-pressed={isFavourite}
                                onClick={() => onToggleFavourite(code)}
                                sx={{
                                  flexShrink: 0,
                                  color: isFavourite
                                    ? "var(--rd-fx-brand-text)"
                                    : "var(--rd-fx-text-tertiary)",
                                  "&:hover": { color: "var(--rd-fx-brand-text)" },
                                }}
                              >
                                {isFavourite ? (
                                  <StarOutlined fontSize="small" />
                                ) : (
                                  <StarBorderOutlined fontSize="small" />
                                )}
                              </IconButton>
                            )}
                          </Box>
                        );
                      })}
                    </Box>
                  </Box>
                );
              })
            ) : (
              <MenuItem disabled data-testid="mobile-services-empty">
                No services available
              </MenuItem>
            )}
          </Box>
        ) : (
          <MenuList
            aria-labelledby={titleId}
            autoFocusItem={open}
            data-testid="mobile-account-menu"
          >
            {[...accountPages, ...(showSubagents ? [subagentsPage] : [])].map(({ label, path }) => (
              <MenuItem
                key={path}
                data-testid={`mobile-account-${path.slice(1).replaceAll("/", "-")}`}
                component={NavLink}
                to={path}
                end
                onClick={close}
                sx={{ "&[aria-current=page]": activeTint }}
              >
                {text(label)}
              </MenuItem>
            ))}
            <ListSubheader component="li">{languageSwitchMessages.label[language]}</ListSubheader>
            {languageMenuItems("shell-language", choices, close)}
            <MenuItem
              data-testid="mobile-account-sign-out"
              onClick={() => {
                close();
                onLogout();
              }}
            >
              {text("Sign out")}
            </MenuItem>
          </MenuList>
        )}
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
