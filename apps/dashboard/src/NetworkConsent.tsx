import { useState } from "react";
import { useGetNetworkConsentQuery, useSetNetworkConsentMutation } from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import { Alert, Box, Button, formatIst, Panel, Stack, Typography } from "@rd/ui";

export function NetworkConsent() {
  const query = useGetNetworkConsentQuery(undefined, { refetchOnMountOrArgChange: true });
  const [save, saving] = useSetNetworkConsentMutation();
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState("");
  const consent = query.data;

  async function toggle() {
    if (!consent?.managerId) return;
    setError("");
    setUpdated("");
    try {
      const result = await save({
        body: {
          accepted: !consent.accepted,
          managerId: consent.managerId,
          termsVersion: consent.termsVersion,
        },
      }).unwrap();
      setUpdated(result.accepted ? "Credit consent accepted." : "Credit consent withdrawn.");
    } catch (failure) {
      setError(describeApiError(failure).message);
      void query.refetch();
    }
  }

  return (
    <Box id="network-credit-consent" sx={{ scrollMarginTop: 80 }}>
      <Panel title="Network credit consent">
        <Stack spacing={1} alignItems="flex-start">
          {query.isError && (
            <Alert
              severity="error"
              action={<Button onClick={() => void query.refetch()}>Retry</Button>}
            >
              Credit consent is unavailable.
            </Alert>
          )}
          {query.isLoading && <Typography role="status">Loading credit consent…</Typography>}
          {consent && !consent.managerId && (
            <Typography>This account has no distributor for network credit.</Typography>
          )}
          {consent?.managerId && (
            <>
              <Typography>{consent.terms}</Typography>
              <Typography variant="body2">
                Consent {consent.accepted ? "accepted" : "not accepted"}
                {consent.updatedAt && ` · ${formatIst(consent.updatedAt)}`}
              </Typography>
              <Button
                variant="outlined"
                disabled={saving.isLoading || query.isFetching}
                onClick={() => void toggle()}
              >
                {consent.accepted ? "Withdraw consent" : "Accept consent"}
              </Button>
            </>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {updated && <Alert severity="success">{updated}</Alert>}
        </Stack>
      </Panel>
    </Box>
  );
}
