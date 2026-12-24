import { Checkbox, FormControlLabel, TextField } from "@mui/material";
import { Alert, Box, Stack, Typography, monoSx } from "@rd/ui";
import type { GetAdminCreditV1AccountsApiResponse } from "./api/generated-api";

type Account = GetAdminCreditV1AccountsApiResponse["items"][number];

export function DepositFields({
  account,
  error,
  fields,
  onFile,
}: {
  account?: Account;
  error?: string;
  fields: string[];
  onFile: (file?: File) => void;
}) {
  const details = account?.depositDetails;
  const invalidNumber =
    fields.includes("depositDetails.accountNumber") || fields.includes("accountNumber");
  const branchCount = account?.cashBranches?.length ?? 0;
  return (
    <>
      <Typography
        component="h3"
        variant="h6"
        sx={{ gridColumn: "1 / -1", pt: 2, borderTop: "1px solid var(--rd-fx-border)" }}
      >
        Deposit instructions
      </Typography>
      {error && (
        <Alert severity="error" sx={{ gridColumn: "1 / -1" }}>
          {error}
        </Alert>
      )}
      <TextField
        data-testid="admin-deposit-account-number-field"
        name="accountNumber"
        label="Company account number"
        defaultValue={details?.accountNumber}
        error={invalidNumber}
        helperText={
          invalidNumber
            ? "Enter 6 to 34 digits that match the stored last four."
            : "Must match the stored last four digits."
        }
        inputProps={{
          inputMode: "numeric",
          pattern: "[0-9]{6,34}",
          "data-testid": "admin-deposit-account-number",
        }}
        sx={{ "& input": monoSx }}
      />
      <TextField
        data-testid="admin-deposit-holder-field"
        name="accountHolder"
        label="Account holder"
        defaultValue={details?.accountHolder}
        inputProps={{ maxLength: 100, "data-testid": "admin-deposit-account-holder" }}
      />
      <TextField
        data-testid="admin-deposit-branch-field"
        name="accountBranch"
        label="Account branch"
        defaultValue={details?.accountBranch}
        inputProps={{ maxLength: 100, "data-testid": "admin-deposit-account-branch" }}
      />
      <TextField
        data-testid="admin-deposit-challan-field"
        select
        name="challanTemplate"
        label="Cash challan template"
        defaultValue={details?.challanTemplate ?? "none"}
        SelectProps={{ native: true }}
        inputProps={{ "data-testid": "admin-deposit-challan-template" }}
      >
        <option value="none">None</option>
        <option value="pnb">Punjab National Bank</option>
        <option value="indian_bank">Indian Bank</option>
      </TextField>
      <FormControlLabel
        control={
          <Checkbox
            data-testid="admin-deposit-accepts-cheque"
            name="acceptsCheque"
            defaultChecked={details?.acceptsCheque}
          />
        }
        label="Accepts cheque deposits"
      />
      <TextField
        data-testid="admin-deposit-instructions"
        name="instructions"
        label="Additional deposit instructions"
        defaultValue={details?.instructions}
        multiline
        minRows={2}
        inputProps={{ maxLength: 500 }}
        sx={{ gridColumn: "1 / -1" }}
      />
      <Stack
        gap={1}
        sx={{
          gridColumn: "1 / -1",
          p: 1.5,
          border: "1px solid var(--rd-fx-border)",
          borderRadius: "var(--rd-fx-radius-tile)",
          bgcolor: "var(--rd-fx-surface-raised)",
        }}
      >
        <Typography component="label" htmlFor="cash-branch-csv" variant="body2" fontWeight={600}>
          Cash branches CSV
        </Typography>
        <Box
          component="input"
          id="cash-branch-csv"
          data-testid="admin-deposit-branch-csv"
          name="branchCsv"
          type="file"
          accept=".csv,text/csv"
          aria-describedby="cash-branch-csv-help"
          onChange={(event) => onFile(event.target.files?.[0])}
          sx={{
            minWidth: 0,
            color: "text.primary",
            font: "inherit",
            fontSize: "var(--rd-fx-type-small)",
            "&::file-selector-button": {
              mr: 1,
              px: 1.5,
              minHeight: 36,
              cursor: "pointer",
              color: "var(--rd-fx-brand-text)",
              font: "inherit",
              fontWeight: 500,
              bgcolor: "var(--rd-fx-surface)",
              border: "1px solid var(--rd-fx-control-border)",
              borderRadius: "var(--rd-fx-radius-control)",
            },
            "&:focus-visible": { outline: "2px solid var(--rd-fx-brand-text)", outlineOffset: 2 },
          }}
        />
        <Typography id="cash-branch-csv-help" variant="caption" color="text.secondary">
          Upload to replace the branch list. Use name,city,state,address,pinCode as the header.
        </Typography>
        {branchCount > 0 && (
          <FormControlLabel
            control={<Checkbox data-testid="admin-deposit-remove-branches" name="removeBranches" />}
            label={`Remove all ${branchCount} saved cash branches`}
          />
        )}
      </Stack>
    </>
  );
}
