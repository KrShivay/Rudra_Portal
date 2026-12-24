import { Skeleton } from "@mui/material";
import { useGetAgentKycQuery, type GetAgentKycApiResponse } from "@rd/api-client";
import { Alert, Button, PageHeader, Panel, Stack, StatusBadge, Typography } from "@rd/ui";
import { formatDateTime } from "./ist";
import { KycFlow } from "./KycFlow";
import { KycOwnRecord } from "./KycRecord";
import { KycPartners } from "./KycPartners";

type Kyc = GetAgentKycApiResponse;
const badge = {
  not_started: ["neutral", "Not started"],
  in_progress: ["pending", "In progress"],
  verified: ["success", "Verified"],
  rejected: ["failed", "Rejected"],
  rekyc_due: ["pending", "Re-KYC due"],
} as const;

function Summary({ kyc }: { kyc: Kyc }) {
  const [tone, label] = badge[kyc.status];
  return (
    <Stack spacing={1}>
      <StatusBadge status={tone} label={label} />
      {kyc.verifiedAt && (
        <Typography color="text.secondary">
          Verified on {formatDateTime(kyc.verifiedAt)}.
        </Typography>
      )}
      {kyc.rekycDueAt && (
        <Typography color="text.secondary">
          {kyc.status === "rekyc_due" ? "Re-KYC was due on" : "Next re-KYC due on"}{" "}
          {formatDateTime(kyc.rekycDueAt)}.
        </Typography>
      )}
      {kyc.reason && <Alert severity="error">{kyc.reason.message}</Alert>}
      {kyc.partners.length > 1 && (
        <Stack component="ul" sx={{ m: 0, pl: 2 }}>
          {kyc.partners.map((partner) => (
            <li key={partner.code}>
              {partner.name}: {badge[partner.status][1]}
            </li>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

export function Component() {
  const kyc = useGetAgentKycQuery();
  const data = kyc.data;
  const needsFlow = data && data.status !== "verified";
  return (
    <Stack sx={{ gap: 2 }}>
      <PageHeader title="KYC" />
      {kyc.isError && (
        <Alert
          severity="error"
          action={
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button onClick={() => void kyc.refetch()}>Retry</Button>
          }
        >
          KYC status is unavailable. Try again.
        </Alert>
      )}
      {!data && !kyc.isError && <Skeleton role="status" aria-label="Loading KYC" height={96} />}
      {data && (
        <Panel title="KYC status" description="Identity verification with Aadhaar">
          <Summary kyc={data} />
        </Panel>
      )}
      {data && needsFlow && (
        <Panel
          title={data.status === "rekyc_due" ? "Renew your KYC" : "Verify with Aadhaar"}
          description="Step 1: Aadhaar OTP. Step 2: fingerprint."
        >
          <KycFlow
            key={data.session?.sessionRef ?? data.status}
            status={data}
            onFinished={() => void kyc.refetch()}
          />
        </Panel>
      )}
      {data?.status === "verified" && (
        <Alert severity="success" variant="outlined">
          Your KYC is complete. Nothing more to do.
        </Alert>
      )}
      {data && ["verified", "rejected", "rekyc_due"].includes(data.status) && <KycOwnRecord />}
      <KycPartners />
    </Stack>
  );
}
