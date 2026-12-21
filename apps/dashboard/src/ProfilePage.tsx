import { useState } from "react";
import { Link } from "react-router-dom";
import { Avatar, IconButton, Tooltip } from "@mui/material";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import { useGetProfileQuery, type GetProfileApiResponse } from "@rd/api-client";
import {
  Box,
  Button,
  Chip,
  ErrorState,
  KeyValueList,
  PageHeader,
  Panel,
  Paper,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  formatDateTime,
  statusLabel,
} from "@rd/ui";
import { useLanguage, useSession } from "@rd/platform";
import { NetworkConsent } from "./NetworkConsent";
import { serviceLabel } from "./service-labels";

function initialsFor(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function ProfileDetails({ profile }: { profile: GetProfileApiResponse }) {
  const { language } = useLanguage();
  const session = useSession();
  const agentCode = session.status === "active" ? session.agent.agentCode : undefined;
  const [revealMobile, setRevealMobile] = useState(false);
  const statusTone = profile.status === "active" ? "success" : "neutral";
  return (
    <Stack spacing={2}>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          alignItems={{ xs: "flex-start", sm: "center" }}
          justifyContent="space-between"
        >
          <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
            <Avatar
              aria-hidden="true"
              sx={{
                width: 52,
                height: 52,
                bgcolor: "var(--rd-fx-brand-soft)",
                color: "var(--rd-fx-brand-text)",
                fontWeight: 700,
              }}
            >
              {initialsFor(profile.name)}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography component="h2" variant="h5" fontWeight={700} noWrap title={profile.name}>
                {profile.name}
              </Typography>
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                flexWrap="wrap"
                sx={{ mt: 0.5 }}
              >
                <StatusBadge status={statusTone} label={statusLabel(profile.status)} />
                {agentCode && (
                  <Typography variant="body2" color="text.secondary">
                    Agent {agentCode}
                  </Typography>
                )}
              </Stack>
            </Box>
          </Stack>
          <Button
            data-testid="profile-edit-details"
            component={Link}
            to="/profile/details"
            variant="outlined"
            size="small"
          >
            Edit details
          </Button>
        </Stack>
      </Paper>
      <Panel title="Account">
        <KeyValueList
          rows={[
            {
              label: "Mobile number",
              value: (
                <Box
                  component="span"
                  sx={{
                    display: "inline-flex",
                    flexWrap: "wrap",
                    gap: 0.5,
                    alignItems: "center",
                  }}
                >
                  <span>{revealMobile ? profile.mobile : `••••••${profile.mobile.slice(-4)}`}</span>
                  <Tooltip title={revealMobile ? "Hide mobile number" : "Show mobile number"}>
                    <IconButton
                      data-testid="profile-mobile-visibility"
                      size="small"
                      aria-label={revealMobile ? "Hide mobile number" : "Show mobile number"}
                      aria-pressed={revealMobile}
                      onClick={() => setRevealMobile(!revealMobile)}
                    >
                      {revealMobile ? (
                        <VisibilityOffOutlined fontSize="small" />
                      ) : (
                        <VisibilityOutlined fontSize="small" />
                      )}
                    </IconButton>
                  </Tooltip>
                </Box>
              ),
            },
            ...(agentCode ? [{ label: "Agent code", value: agentCode }] : []),
            {
              label: "Account status",
              value: <StatusBadge status={statusTone} label={statusLabel(profile.status)} />,
            },
          ]}
        />
      </Panel>
      <Panel title="Enabled services" description="Services active on your account.">
        {profile.entitlements.length ? (
          <Stack direction="row" flexWrap="wrap" gap={0.75}>
            {profile.entitlements.map((item) => (
              <Chip
                key={item}
                label={serviceLabel(item, undefined, language)}
                size="small"
                variant="outlined"
              />
            ))}
          </Stack>
        ) : (
          <Typography variant="body2" color="text.secondary">
            None
          </Typography>
        )}
      </Panel>
      <Panel title="Profile sections">
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap flexWrap="wrap">
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button component={Link} to="/profile/details" variant="outlined">
            My details
          </Button>
          <Button data-testid="profile-iibf" component={Link} to="/profile/iibf" variant="outlined">
            IIBF certificate
          </Button>
          <Button
            data-testid="profile-referrals"
            component={Link}
            to="/profile/referrals"
            variant="outlined"
          >
            Referrals
          </Button>
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button component={Link} to="/profile/terms" variant="outlined">
            Terms and conditions
          </Button>
          <Button
            data-testid="profile-print"
            component={Link}
            to="/profile/print"
            variant="outlined"
          >
            Print profile
          </Button>
        </Stack>
      </Panel>
      {profile.entitlements.includes("network") && <NetworkConsent />}
      <Panel title="Security">
        <KeyValueList
          rows={[
            {
              label: "Money cooldown",
              value: profile.moneyBlockedUntil
                ? `Until ${formatDateTime(profile.moneyBlockedUntil)}`
                : "None",
            },
            { label: "PIN", value: profile.factors.pinSet ? "Set" : "Not set" },
            { label: "TPIN", value: profile.factors.tpinSet ? "Set" : "Not set" },
            {
              label: "TPIN last changed",
              value: profile.factors.tpinChangedAt
                ? formatDateTime(profile.factors.tpinChangedAt)
                : "—",
            },
          ]}
        />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 2 }}>
          <Button
            data-testid="profile-security"
            component={Link}
            to="/profile/security"
            variant="outlined"
          >
            Login history and sessions
          </Button>
          <Button data-testid="profile-pin" component={Link} to="/profile/pin" variant="outlined">
            Change PIN
          </Button>
          <Button data-testid="profile-tpin" component={Link} to="/profile/tpin" variant="outlined">
            Change TPIN
          </Button>
          <Button
            data-testid="profile-password"
            component={Link}
            to="/profile/password"
            variant="outlined"
          >
            Change password
          </Button>
        </Stack>
      </Panel>
    </Stack>
  );
}

export function Component() {
  const { data, isError, refetch } = useGetProfileQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  return (
    <Stack spacing={3} data-testid="profile-screen">
      <PageHeader
        title="Profile"
        description="Your account details, services and security settings."
      />
      {isError ? (
        <ErrorState title="Profile could not load" onRetry={refetch} />
      ) : data ? (
        <ProfileDetails key={data.id} profile={data} />
      ) : (
        <Box role="status" aria-label="Loading profile" data-testid="profile-loading">
          <Skeleton sx={{ height: 224 }} />
        </Box>
      )}
    </Stack>
  );
}
