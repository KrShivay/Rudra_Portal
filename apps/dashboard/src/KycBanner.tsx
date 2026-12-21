import { Link as RouterLink } from "react-router-dom";
import { useGetAgentKycQuery } from "@rd/api-client";
import { Alert, Button } from "@rd/ui";
import { describeKycReason, formatKycSupport } from "./kyc-reasons";

const text = {
  not_started: "Complete your KYC to keep using all services.",
  in_progress: "Your KYC is not finished. Continue where you left off.",
  rejected: "Your KYC was rejected. Review the reason and verify again.",
  rekyc_due: "Your KYC is due for renewal.",
} as const;

// Hidden while KYC is fine, still loading or unavailable, so it never blocks the home page.
export function KycBanner() {
  const { data } = useGetAgentKycQuery();
  if (!data || data.status === "verified") return null;
  const rejectionDetail =
    data.status === "rejected" && data.reason
      ? describeKycReason(data.reason.code, data.reason.message)
      : text[data.status];
  const support = data.status === "rejected" ? formatKycSupport(data.support) : null;
  return (
    <Alert
      severity="warning"
      variant="outlined"
      sx={{ py: 0.25 }}
      action={
        <Button data-testid="kyc-banner-open" component={RouterLink} to="/kyc" size="small">
          {data.status === "in_progress" ? "Continue" : "Verify now"}
        </Button>
      }
    >
      {support ? `${rejectionDetail} ${support}` : rejectionDetail}
    </Alert>
  );
}
