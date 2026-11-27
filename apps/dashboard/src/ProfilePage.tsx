import { useState } from "react";
import { Link } from "react-router-dom";
import { useGetProfileQuery, type GetProfileApiResponse } from "@rd/api-client";
import {
  Box,
  Button,
  Chip,
  ErrorState,
  KeyValueList,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  StatusBadge,
} from "@rd/ui";
import { NetworkConsent } from "./NetworkConsent";
import { formatIst } from "./ist";
import { serviceLabel } from "./service-labels";

function ProfileDetails({ profile }: { profile: GetProfileApiResponse }) {
  const [revealMobile, setRevealMobile] = useState(false);
  return (
    <Stack spacing={2}>
      <Panel title={profile.name}>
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
                    justifyContent: "end",
                  }}
                >
                  <span>{revealMobile ? profile.mobile : `••••••${profile.mobile.slice(-4)}`}</span>
                  <Button onClick={() => setRevealMobile(!revealMobile)} size="small">
                    {revealMobile ? "Hide mobile" : "Reveal mobile"}
                  </Button>
                </Box>
              ),
            },
            {
              label: "Account status",
              value: (
                <StatusBadge
                  status={profile.status === "active" ? "success" : "neutral"}
                  label={profile.status}
                />
              ),
            },
            {
              label: "Services",
              value: (
                <Box
                  component="span"
                  sx={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "end", gap: 0.5 }}
                >
                  {profile.entitlements.length
                    ? profile.entitlements.map((item) => (
                        <Chip
                          key={item}
                          label={serviceLabel(item)}
                          size="small"
                          variant="outlined"
                        />
                      ))
                    : "None"}
                </Box>
              ),
            },
          ]}
        />
      </Panel>
      <Panel title="Profile sections">
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap flexWrap="wrap">
          <Button component={Link} to="/profile/details" variant="outlined">
            My details
          </Button>
          <Button component={Link} to="/profile/iibf" variant="outlined">
            IIBF certificate
          </Button>
          <Button component={Link} to="/profile/referrals" variant="outlined">
            Referrals
          </Button>
          <Button component={Link} to="/profile/terms" variant="outlined">
            Terms and conditions
          </Button>
          <Button component={Link} to="/profile/print" variant="outlined">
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
                ? `Until ${formatIst(profile.moneyBlockedUntil)}`
                : "None",
            },
            { label: "PIN", value: profile.factors.pinSet ? "Set" : "Not set" },
            { label: "TPIN", value: profile.factors.tpinSet ? "Set" : "Not set" },
            {
              label: "TPIN last changed",
              value: profile.factors.tpinChangedAt ? formatIst(profile.factors.tpinChangedAt) : "—",
            },
          ]}
        />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 2 }}>
          <Button component={Link} to="/profile/security" variant="outlined">
            Login history and sessions
          </Button>
          <Button component={Link} to="/profile/pin" variant="outlined">
            Change PIN
          </Button>
          <Button component={Link} to="/profile/tpin" variant="outlined">
            Change TPIN
          </Button>
          <Button component={Link} to="/profile/password" variant="outlined">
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
    <Stack spacing={3}>
      <PageHeader
        title="Profile"
        description="Your account details, services and security settings."
      />
      {isError ? (
        <ErrorState title="Profile could not load" onRetry={refetch} />
      ) : data ? (
        <ProfileDetails key={data.id} profile={data} />
      ) : (
        <Box role="status" aria-label="Loading profile">
          <Skeleton sx={{ height: 224 }} />
        </Box>
      )}
    </Stack>
  );
}
