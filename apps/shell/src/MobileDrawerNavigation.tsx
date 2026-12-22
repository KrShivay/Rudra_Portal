import { useId, type ReactNode } from "react";
import { Avatar, IconButton, Tooltip } from "@mui/material";
import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined";
import AssessmentOutlined from "@mui/icons-material/AssessmentOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import KeyOutlined from "@mui/icons-material/KeyOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import PasswordOutlined from "@mui/icons-material/PasswordOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import HowToRegOutlined from "@mui/icons-material/HowToRegOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import { NavLink } from "react-router-dom";
import {
  Box,
  Button,
  DownloadOutlined,
  PortalBrand,
  ServiceIcon,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { useLanguage } from "@rd/ui";
import { chromeText } from "./messages";
import {
  activeTint,
  downloadsPage,
  kycPage,
  registrationPage,
  overviewPages,
  profilePage,
  securityPage,
  securityPages,
  subagentsPage,
  type ShellService,
} from "./navigation";

const overviewIcons = [HomeOutlined, AssessmentOutlined, ReceiptLongOutlined];
const securityIcons = [LockOutlined, KeyOutlined, PasswordOutlined];

function DrawerGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <Stack role="group" aria-labelledby={id}>
      <Typography
        id={id}
        variant="caption"
        color="text.secondary"
        fontWeight={700}
        sx={{ px: 1, mb: 0.5 }}
      >
        {label}
      </Typography>
      {children}
    </Stack>
  );
}

function DrawerLink({
  path,
  label,
  icon,
  availability,
  current = true,
  onClose,
}: {
  path: string;
  label: string;
  icon: ReactNode;
  availability?: ShellService["availability"];
  current?: boolean;
  onClose: () => void;
}) {
  return (
    <Button
      data-testid={`mobile-drawer-link-${path.slice(1).replaceAll("/", "-")}`}
      component={NavLink}
      to={path}
      end={!current}
      onClick={(event) => {
        if (availability === "not_enabled") event.preventDefault();
        else onClose();
      }}
      aria-disabled={availability === "not_enabled" || undefined}
      title={
        availability === "not_enabled" ? "Ask your distributor or support to enable it" : undefined
      }
      color="inherit"
      sx={{
        minWidth: 44,
        width: "100%",
        px: 1,
        justifyContent: "flex-start",
        gap: 1,
        textAlign: "start",
        color: availability && availability !== "available" ? "text.secondary" : "text.primary",
        "&[aria-current=page]": activeTint,
      }}
    >
      {icon}
      <Box component="span">
        {label}
        {availability && availability !== "available" && (
          <Typography component="span" variant="caption" color="text.secondary" display="block">
            {availability === "not_enabled"
              ? "Not enabled for your account"
              : "Temporarily unavailable"}
          </Typography>
        )}
      </Box>
    </Button>
  );
}

export function MobileDrawerNavigation({
  services,
  currentPath,
  agent,
  showSubagents = false,
  onClose,
}: {
  services: ShellService[];
  currentPath?: string;
  agent?: { id: string; name: string; initials: string };
  showSubagents?: boolean;
  onClose: () => void;
}) {
  const { language } = useLanguage();
  const text = (label: string) => chromeText(label, language);
  return (
    <Stack sx={{ height: "100%", minHeight: 0, p: 1.5 }}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        gap={0.5}
        sx={{ mb: 1.5, px: 0.5 }}
      >
        <PortalBrand />
        <Tooltip title={text("Close navigation")} placement="bottom">
          <IconButton
            data-testid="mobile-drawer-close"
            aria-label={text("Close navigation")}
            autoFocus
            onClick={onClose}
            size="small"
          >
            <CloseOutlined />
          </IconButton>
        </Tooltip>
      </Stack>
      <Stack
        component="nav"
        data-testid="mobile-drawer-nav"
        aria-label={text("Main navigation")}
        gap={1.5}
        sx={{ overflowY: "auto", flex: 1, minHeight: 0, p: 0.5 }}
      >
        <DrawerGroup label={text("Overview")}>
          {overviewPages.map((page, index) => {
            const Icon = overviewIcons[index];
            return (
              <DrawerLink
                key={page.path}
                {...page}
                label={text(page.label)}
                current={page.path !== "/dashboard"}
                icon={<Icon fontSize="small" />}
                onClose={onClose}
              />
            );
          })}
          <DrawerLink
            {...registrationPage}
            label={text(registrationPage.label)}
            icon={<HowToRegOutlined fontSize="small" />}
            onClose={onClose}
          />
        </DrawerGroup>
        <DrawerGroup label={text("Services")}>
          {services.map(({ path, name, icon, availability }) => (
            <DrawerLink
              key={path}
              path={path}
              label={name}
              icon={<ServiceIcon name={icon} />}
              availability={availability}
              current={path === currentPath}
              onClose={onClose}
            />
          ))}
          {!services.length && (
            <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>
              No services available
            </Typography>
          )}
        </DrawerGroup>
        <DrawerGroup label={text("Account")}>
          <DrawerLink
            {...profilePage}
            icon={<AccountCircleOutlined fontSize="small" />}
            onClose={onClose}
          />
          <DrawerLink
            {...downloadsPage}
            icon={<DownloadOutlined fontSize="small" />}
            onClose={onClose}
          />
          <DrawerLink
            {...kycPage}
            icon={<VerifiedUserOutlined fontSize="small" />}
            onClose={onClose}
          />
          {showSubagents && (
            <DrawerLink
              {...subagentsPage}
              icon={<GroupsOutlined fontSize="small" />}
              onClose={onClose}
            />
          )}
          <Box sx={{ mt: 0.5, pl: 1 }}>
            <DrawerGroup label={text("Security")}>
              <DrawerLink
                {...securityPage}
                icon={<ShieldOutlined fontSize="small" />}
                onClose={onClose}
              />
              {securityPages.map((page, index) => {
                const Icon = securityIcons[index];
                return (
                  <DrawerLink
                    key={page.path}
                    {...page}
                    label={text(page.label)}
                    icon={<Icon fontSize="small" />}
                    onClose={onClose}
                  />
                );
              })}
            </DrawerGroup>
          </Box>
        </DrawerGroup>
      </Stack>
      {agent && (
        <Button
          data-testid="mobile-drawer-profile"
          component={NavLink}
          to={profilePage.path}
          end
          onClick={onClose}
          color="inherit"
          aria-label={`Profile for ${agent.name}, agent ID ${agent.id}, active`}
          sx={{
            minWidth: 44,
            mt: 1,
            p: 1,
            gap: 1,
            justifyContent: "flex-start",
            textAlign: "start",
            border: "1px solid",
            borderColor: "divider",
            bgcolor: "var(--rd-fx-surface-raised)",
            "&[aria-current=page]": activeTint,
          }}
        >
          <Avatar
            sx={{
              bgcolor: "primary.main",
              color: "primary.contrastText",
              width: 32,
              height: 32,
              fontSize: "var(--rd-fx-type-caption)",
            }}
          >
            {agent.initials}
          </Avatar>
          <Stack component="span" sx={{ minWidth: 0, overflow: "hidden" }}>
            <Typography component="span" variant="body2" fontWeight={700} noWrap title={agent.name}>
              {agent.name}
            </Typography>
            <Typography
              component="span"
              variant="caption"
              color="text.secondary"
              noWrap
              title={agent.id}
            >
              ID: {agent.id}
            </Typography>
            <StatusBadge status="success" label="Active" />
          </Stack>
        </Button>
      )}
    </Stack>
  );
}
