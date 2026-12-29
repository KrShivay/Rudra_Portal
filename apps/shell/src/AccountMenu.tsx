import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  Avatar,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import ArrowBackOutlined from "@mui/icons-material/ArrowBackOutlined";
import ChevronRightOutlined from "@mui/icons-material/ChevronRightOutlined";
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import DescriptionOutlined from "@mui/icons-material/DescriptionOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import GroupOutlined from "@mui/icons-material/GroupOutlined";
import HelpOutlineOutlined from "@mui/icons-material/HelpOutlineOutlined";
import LanguageOutlined from "@mui/icons-material/LanguageOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import { Box, StatusBadge, Typography, useThemeMode, type ThemeMode } from "@rd/ui";
import { useLanguage } from "@rd/platform";
import { languageMenuItems, useLanguageChoices } from "./LanguageSwitch";
import { languageSwitchMessages, useChromeText } from "./messages";
import { legalPages, supportPage } from "./support/links";
import {
  activeTint,
  downloadsPage,
  kycPage,
  securityPage,
  securityPages,
  subagentsPage,
} from "./navigation";

const themeOptions = { light: "Light", dark: "Dark", system: "System" } as const;

type SubView = "security" | "legal" | "appearance" | "language";
type MenuView = "root" | SubView;

const itemMinHeight = { minHeight: 40 } as const;
const iconSx = { minWidth: 32, color: "text.secondary" } as const;

export function AccountMenu({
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
  const [view, setView] = useState<MenuView>("root");
  const { mode, setMode } = useThemeMode();
  const { language } = useLanguage();
  const text = useChromeText(language);
  const choices = useLanguageChoices();
  const id = useId();

  const triggerRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLLIElement>(null);
  const subTriggerRefs = useRef<Partial<Record<SubView, HTMLLIElement | null>>>({});
  const returnFocusTo = useRef<SubView | null>(null);

  const open = Boolean(anchor);

  const close = () => {
    setAnchor(null);
    setView("root");
    returnFocusTo.current = null;
  };

  const handleMenuClose = (_event?: unknown, reason?: string) => {
    close();
    if (reason === "escapeKeyDown") {
      triggerRef.current?.focus();
    }
  };

  const openView = (next: SubView) => {
    setView(next);
  };

  const goBack = () => {
    if (view !== "root") {
      returnFocusTo.current = view;
      setView("root");
    }
  };

  useEffect(() => {
    if (!open) return;
    if (view !== "root") {
      backRef.current?.focus();
      return;
    }
    const target = returnFocusTo.current;
    if (target) {
      returnFocusTo.current = null;
      subTriggerRefs.current[target]?.focus();
    }
  }, [open, view]);

  const menuLink = (
    path: string,
    label: string,
    opts?: { end?: boolean; active?: boolean; icon?: ReactNode },
  ) => (
    <MenuItem
      key={path}
      data-testid={`shell-account-${path.slice(1).replaceAll("/", "-")}`}
      component={NavLink}
      to={path}
      end={opts?.end}
      onClick={close}
      sx={{
        ...itemMinHeight,
        ...(opts?.active ? { "&[aria-current=page]": activeTint } : undefined),
      }}
    >
      {opts?.icon ? <ListItemIcon sx={iconSx}>{opts.icon}</ListItemIcon> : null}
      <ListItemText primary={label} />
    </MenuItem>
  );

  const subViewRow = (
    subView: SubView,
    testId: string,
    icon: ReactNode,
    label: string,
    currentValue?: string,
  ) => (
    <MenuItem
      ref={(el) => {
        subTriggerRefs.current[subView] = el;
      }}
      data-testid={testId}
      aria-haspopup="menu"
      onClick={() => openView(subView)}
      sx={itemMinHeight}
    >
      <ListItemIcon sx={iconSx}>{icon}</ListItemIcon>
      <ListItemText primary={label} />
      {currentValue ? (
        <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5, flexShrink: 0 }}>
          {currentValue}
        </Typography>
      ) : null}
      <ChevronRightOutlined fontSize="small" sx={{ color: "text.secondary", flexShrink: 0 }} />
    </MenuItem>
  );

  const subViewTitles: Record<SubView, string> = {
    security: text("Security"),
    legal: text("Legal & grievance"),
    appearance: text("Appearance"),
    language: languageSwitchMessages.label[language],
  };

  const shortLanguage =
    choices.locale === "en" || choices.locale === "hi"
      ? languageSwitchMessages.short[choices.locale]
      : choices.locale.toUpperCase();

  return (
    <>
      <Tooltip title={text("Account")}>
        <IconButton
          ref={triggerRef}
          data-testid="shell-account-menu-trigger"
          aria-label={
            agent.initials
              ? `${agent.initials}, Account menu for ${agent.name}`
              : `Account menu for ${agent.name}`
          }
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          color="inherit"
          onClick={(event) => {
            setView("root");
            setAnchor(event.currentTarget);
          }}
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
        open={open}
        onClose={handleMenuClose}
        disableScrollLock
        variant={mobile ? "selectedMenu" : "menu"}
        MenuListProps={{
          id,
          "aria-label": text("Account"),
          sx: { py: 0 },
          ...({ "data-testid": "shell-account-menu" } as Record<string, string>),
        }}
        PaperProps={{
          sx: {
            width: 280,
            maxWidth: "calc(100vw - 24px)",
            maxHeight: "calc(100dvh - 24px)",
            overflowY: "auto",
            bgcolor: "var(--rd-fx-surface)",
          },
        }}
      >
        {view === "root" ? (
          <MenuItem
            data-testid="shell-account-profile"
            component={NavLink}
            to="/profile"
            onClick={close}
            aria-label={`${agent.name}, ${text("View profile")}`}
            sx={{
              position: "sticky",
              top: 0,
              zIndex: 1,
              bgcolor: "var(--rd-fx-surface)",
              borderBottom: "1px solid var(--rd-fx-border)",
              py: 1,
              px: 2,
              display: "flex",
              flexDirection: "column",
              alignItems: "stretch",
              gap: 0.25,
              "&[aria-current=page]": activeTint,
            }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
                minWidth: 0,
              }}
            >
              <Typography
                variant="body2"
                fontWeight={700}
                noWrap
                title={agent.name}
                sx={{ minWidth: 0 }}
              >
                {agent.name}
              </Typography>
              <StatusBadge status="success" label="Active" />
            </Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
                minWidth: 0,
              }}
            >
              <Typography variant="caption" color="text.secondary" noWrap>
                {agent.agentCode ? `${text("Agent code")}: ${agent.agentCode}` : text("Profile")}
              </Typography>
              <Typography
                variant="caption"
                color="primary.main"
                fontWeight={600}
                sx={{ flexShrink: 0 }}
              >
                {text("View profile")}
              </Typography>
            </Box>
          </MenuItem>
        ) : (
          <MenuItem
            ref={backRef}
            data-testid="shell-account-back"
            onClick={goBack}
            sx={{
              position: "sticky",
              top: 0,
              zIndex: 1,
              bgcolor: "var(--rd-fx-surface)",
              borderBottom: "1px solid var(--rd-fx-border)",
              minHeight: 44,
            }}
          >
            <ListItemIcon sx={iconSx}>
              <ArrowBackOutlined fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary={text("Back")}
              secondary={subViewTitles[view]}
              primaryTypographyProps={{ variant: "body2", fontWeight: 600 }}
              secondaryTypographyProps={{ variant: "caption" }}
            />
          </MenuItem>
        )}

        {view === "root" &&
          !mobile &&
          menuLink(kycPage.path, text(kycPage.label), {
            active: true,
            icon: <VerifiedUserOutlined fontSize="small" />,
          })}
        {view === "root" &&
          !mobile &&
          menuLink(downloadsPage.path, text(downloadsPage.label), {
            active: true,
            icon: <DownloadOutlined fontSize="small" />,
          })}
        {view === "root" &&
          !mobile &&
          showSubagents &&
          menuLink(subagentsPage.path, text(subagentsPage.label), {
            active: true,
            icon: <GroupOutlined fontSize="small" />,
          })}
        {view === "root" && !mobile && <Divider component="li" />}
        {view === "root" &&
          subViewRow(
            "security",
            "shell-account-security-trigger",
            <ShieldOutlined fontSize="small" />,
            text("Security"),
          )}
        {view === "root" &&
          menuLink(supportPage.path, text(supportPage.label), {
            icon: <HelpOutlineOutlined fontSize="small" />,
          })}
        {view === "root" &&
          subViewRow(
            "legal",
            "shell-account-legal-trigger",
            <DescriptionOutlined fontSize="small" />,
            text("Legal & grievance"),
          )}
        {view === "root" &&
          !mobile &&
          subViewRow(
            "appearance",
            "shell-account-appearance-trigger",
            <DarkModeOutlined fontSize="small" />,
            text("Appearance"),
            text(themeOptions[mode]),
          )}
        {view === "root" &&
          mobile &&
          subViewRow(
            "language",
            "shell-account-language-trigger",
            <LanguageOutlined fontSize="small" />,
            languageSwitchMessages.label[language],
            shortLanguage,
          )}

        {view === "security" &&
          [securityPage, ...securityPages].map(({ label, path }) =>
            menuLink(path, text(label), { end: true, active: true }),
          )}

        {view === "legal" &&
          Object.values(legalPages).map(({ path, label }) => menuLink(path, text(label)))}

        {view === "appearance" &&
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
              sx={itemMinHeight}
            >
              {text(themeOptions[option])}
            </MenuItem>
          ))}

        {view === "language" && languageMenuItems("shell-language", choices, close)}

        <MenuItem
          data-testid="shell-account-sign-out"
          onClick={() => {
            close();
            onLogout();
          }}
          sx={{
            position: "sticky",
            bottom: 0,
            zIndex: 1,
            bgcolor: "var(--rd-fx-surface)",
            borderTop: "1px solid var(--rd-fx-border)",
            color: "error.main",
            minHeight: 44,
          }}
        >
          <ListItemIcon sx={{ minWidth: 32, color: "inherit" }}>
            <LogoutOutlined fontSize="small" />
          </ListItemIcon>
          {text("Sign out")}
        </MenuItem>
      </Menu>
    </>
  );
}
