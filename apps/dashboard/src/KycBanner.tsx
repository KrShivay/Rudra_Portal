import { Link as RouterLink } from "react-router-dom";
import { useGetAgentKycQuery } from "@rd/api-client";
import { Alert, Button } from "@rd/ui";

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
  return (
    <Alert
      severity="warning"
      variant="outlined"
      sx={{ py: 0.25 }}
      action={
        <Button component={RouterLink} to="/kyc" size="small">
          {data.status === "in_progress" ? "Continue" : "Verify now"}
        </Button>
      }
    >
      {text[data.status]}
    </Alert>
  );
}
