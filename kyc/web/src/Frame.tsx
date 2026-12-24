import { type PropsWithChildren, type ComponentType } from "react";
import AssessmentOutlined from "@mui/icons-material/AssessmentOutlined";
import BadgeOutlined from "@mui/icons-material/BadgeOutlined";
import DashboardOutlined from "@mui/icons-material/DashboardOutlined";
import EditNoteOutlined from "@mui/icons-material/EditNoteOutlined";
import FactCheckOutlined from "@mui/icons-material/FactCheckOutlined";
import FolderOpenOutlined from "@mui/icons-material/FolderOpenOutlined";
import InboxOutlined from "@mui/icons-material/InboxOutlined";
import PersonSearchOutlined from "@mui/icons-material/PersonSearchOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import {
  BackofficeShell,
  Box,
  Button,
  LanguageSwitch,
  Stack,
  ThemeModeSwitch,
  Typography,
  usePackMessages,
  type BackofficeNavGroup,
} from "@rd/ui";
import type { Staff } from "./api";
import { messages as bundledMessages } from "./messages";

export type PageLink = { path: string; label: string; tools?: boolean };

const navMeta: Record<
  string,
  { group: "Worklists" | "Reports" | "Tools"; icon: ComponentType<{ fontSize?: "small" }> }
> = {
  "/manager/dashboard": { group: "Worklists", icon: DashboardOutlined },
  "/officer/queue": { group: "Worklists", icon: InboxOutlined },
  "/manager/open": { group: "Worklists", icon: FolderOpenOutlined },
  "/officer/report": { group: "Reports", icon: AssessmentOutlined },
  "/manager/report": { group: "Reports", icon: AssessmentOutlined },
  "/manager/officers": { group: "Reports", icon: BadgeOutlined },
  "/agent-crm": { group: "Tools", icon: PersonSearchOutlined },
  "/agent-profile": { group: "Tools", icon: EditNoteOutlined },
  "/document-verification": { group: "Tools", icon: FactCheckOutlined },
};

const roleLabels: Partial<Record<Staff["role"], string>> = {
  kyc_officer: "KYC officer",
  kyc_manager: "KYC manager",
};

const groupOrder = ["Worklists", "Reports", "Tools"] as const;

const isCaseRoute = (path?: string) =>
  !!path && /^\/(?:officer|officer\/report|manager)\/cases\/[^/]+\/?$/.test(path);

export function Frame({
  pages = [],
  pathname,
  staff,
  signOut,
  signingOut,
  onNavigate,
  children,
}: PropsWithChildren<{
  pages?: PageLink[];
  pathname?: string;
  staff?: Staff | null;
  signOut?: () => void;
  signingOut?: boolean;
  onNavigate?: (path: string) => void;
}>) {
  const m = usePackMessages("kyc.messages", bundledMessages);
  if (!pages.length) {
    return (
      <Stack sx={{ bgcolor: "var(--rd-fx-background)", minHeight: "100dvh", pb: 7 }}>
        <Stack
          direction="row"
          justifyContent="flex-end"
          alignItems="center"
          gap={1}
          sx={{
            width: "100%",
            maxWidth: 1440,
            mx: "auto",
            px: { xs: 2, sm: 3, lg: 4 },
            height: 56,
          }}
        >
          <LanguageSwitch testId="kyc-language-switch" />
          <ThemeModeSwitch />
          {signOut && (
            <Button data-testid="kyc-sign-out" size="small" onClick={signOut} disabled={signingOut}>
              {m.signOut}
            </Button>
          )}
        </Stack>
        <Box
          component="main"
          sx={{
            width: "100%",
            maxWidth: 1440,
            mx: "auto",
            px: { xs: 2, sm: 3, lg: 4 },
            pt: { xs: 2, sm: 3 },
            pb: 3,
            minWidth: 0,
          }}
        >
          {children}
        </Box>
      </Stack>
    );
  }

  const isActive = (path: string) =>
    pathname === path || (pathname ? pathname.startsWith(path + "/") : false);
  const active = pages.find(({ path }) => isActive(path));
  const caseRoute = isCaseRoute(pathname);
  const topLabel = active?.label ?? (caseRoute ? "Case review" : undefined);

  const navGroups: BackofficeNavGroup[] = groupOrder
    .map((group) => ({
      id: group.toLowerCase(),
      label: group,
      items: pages
        .filter(
          (page) => (navMeta[page.path]?.group ?? (page.tools ? "Tools" : "Worklists")) === group,
        )
        .map(({ path, label }) => {
          const Icon = navMeta[path]?.icon ?? ShieldOutlined;
          return {
            id: path,
            label,
            icon: <Icon fontSize="small" />,
            href: path,
            active: isActive(path),
          };
        }),
    }))
    .filter((group) => group.items.length > 0);

  const environment = process.env.NODE_ENV !== "production" ? "local" : undefined;

  return (
    <BackofficeShell
      productName={m.app}
      environment={environment}
      navGroups={navGroups}
      navLabel="KYC navigation"
      autoCollapse={caseRoute}
      themeSwitchSlot={
        <Stack direction="row" alignItems="center" gap={0.5}>
          <LanguageSwitch testId="kyc-language-switch" />
          <ThemeModeSwitch />
        </Stack>
      }
      topBarStart={
        topLabel && (
          <Typography component="span" variant="body2" color="text.secondary" noWrap>
            {topLabel}
          </Typography>
        )
      }
      staff={
        staff
          ? {
              name: staff.name,
              role: roleLabels[staff.role],
              email: staff.email,
              onSignOut: signOut,
              signingOut,
              signOutLabel: m.signOut,
            }
          : undefined
      }
      onNavigate={(href, event) => {
        if (onNavigate) {
          event.preventDefault();
          onNavigate(href);
        }
      }}
    >
      {children}
    </BackofficeShell>
  );
}
