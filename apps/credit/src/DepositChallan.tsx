import { useRef, useState } from "react";
import { DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { api } from "@rd/api-client";
import { Alert, Box, Button, Dialog, KeyValueList, Skeleton, Stack, Typography } from "@rd/ui";
import type { DepositBank } from "./DepositBanksPage";

type Details = NonNullable<DepositBank["depositDetails"]>;
const templates = {
  pnb: {
    name: "Punjab National Bank",
    heading: "Cash pay-in slip",
    fields: [
      "Amount in figures (₹)",
      "Amount in words",
      "Cash denominations",
      "Depositor signature",
    ],
    bankField: "Cashier signature",
    filename: "pnb-cash-challan.pdf",
  },
  indian_bank: {
    name: "Indian Bank",
    heading: "Cash remittance challan",
    fields: ["Total cash remitted (₹)", "Amount in words", "Contact signature"],
    bankField: "Receiving official signature",
    filename: "indian-bank-cash-challan.pdf",
  },
};

export function DepositChallan({
  bank,
  details,
  close,
}: {
  bank: DepositBank;
  details: Details & { challanTemplate: keyof typeof templates };
  close: () => void;
}) {
  const profile = api.endpoints.getMe.useQuery();
  const form = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const template = templates[details.challanTemplate];

  async function download() {
    const element = form.current;
    if (saving || !element) return;
    setSaving(true);
    setFailed(false);
    try {
      const { saveChallan } = await import("./save-challan");
      if (element.isConnected) await saveChallan(element, template.filename);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      testId="credit-challan-dialog"
      open
      onClose={saving ? undefined : close}
      fullWidth
      maxWidth="sm"
      aria-labelledby="cash-challan-title"
    >
      <DialogTitle id="cash-challan-title">{template.name} deposit challan</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {profile.isError ? (
            <Alert
              data-testid="credit-challan-agent-error"
              severity="error"
              action={
                <Button data-testid="credit-challan-retry" onClick={() => void profile.refetch()}>
                  Retry
                </Button>
              }
            >
              Could not load your agent details.
            </Alert>
          ) : profile.currentData ? (
            <Box
              ref={form}
              sx={{
                p: 2,
                bgcolor: "var(--rd-fx-surface)",
                color: "var(--rd-fx-foreground)",
                border: "1px solid var(--rd-fx-border)",
                overflowWrap: "anywhere",
              }}
            >
              <Typography variant="h6" component="h3">
                {template.name}
              </Typography>
              <Typography fontWeight={600} sx={{ mb: 1.5 }}>
                {template.heading}
              </Typography>
              <KeyValueList
                rows={[
                  { label: "Beneficiary", value: details.accountHolder },
                  { label: "Account number", value: details.accountNumber },
                  { label: "Branch", value: details.accountBranch },
                  { label: "IFSC", value: bank.ifsc },
                  { label: "Depositor", value: profile.currentData.name },
                  { label: "Mobile", value: profile.currentData.mobile },
                  { label: "Agent ID", value: profile.currentData.id },
                ]}
              />
              <Box sx={{ mt: 2 }}>
                {["Deposit date", ...template.fields].map((label) => (
                  <Typography
                    key={label}
                    variant="body2"
                    sx={{ borderBottom: "1px solid var(--rd-fx-border)", mt: 1, pb: 1 }}
                  >
                    {label}
                  </Typography>
                ))}
              </Box>
              <Typography fontWeight={600} sx={{ mt: 2 }}>
                For bank use
              </Typography>
              <Typography variant="body2">Deposit reference</Typography>
              <Typography variant="body2" sx={{ mt: 1 }}>
                {template.bankField}
              </Typography>
            </Box>
          ) : (
            <Box
              data-testid="credit-challan-loading"
              role="status"
              aria-label="Loading agent details"
            >
              <Skeleton sx={{ height: 200 }} />
            </Box>
          )}
          {failed && (
            <Alert data-testid="credit-challan-download-error" severity="error">
              Could not download the challan. Try again.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-testid="credit-challan-close" onClick={close} disabled={saving}>
          Close
        </Button>
        <Button
          data-testid="credit-challan-download"
          variant="contained"
          disabled={saving || !profile.currentData || profile.isError}
          onClick={() => void download()}
        >
          {saving ? "Preparing PDF…" : "Download PDF"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
