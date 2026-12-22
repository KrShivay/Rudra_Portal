import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Checkbox,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormHelperText,
} from "@mui/material";
import { useSubmitBbpsConsentMutation } from "@rd/api-client";
import { describeApiError, useLanguage } from "@rd/platform";
import { Alert, Button, Dialog, Stack, Typography, useFieldErrors } from "@rd/ui";
import { bbpsMessages } from "./messages";

export function ConsentDialog({
  open,
  message,
  onAccepted,
}: {
  open: boolean;
  message: string;
  onAccepted: () => void;
}) {
  const { language } = useLanguage();
  const msg = bbpsMessages[language];
  const [checked, setChecked] = useState(false);
  const fields = useFieldErrors<"consent">();
  const [submitConsent, state] = useSubmitBbpsConsentMutation();

  async function accept() {
    if (!fields.validate(() => ({ consent: checked ? undefined : msg.consentRequired }))) return;
    try {
      await submitConsent({ body: { accepted: true } }).unwrap();
      onAccepted();
    } catch (error) {
      fields.applyServerErrors(error);
    }
  }

  return (
    <Dialog
      open={open}
      disableEscapeKeyDown
      maxWidth="sm"
      fullWidth
      aria-labelledby="bbps-consent-title"
      testId="bbps-consent-dialog"
    >
      <DialogTitle id="bbps-consent-title">BBPS terms &amp; consent</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} ref={fields.formRef}>
          <Typography variant="body2">{message}</Typography>
          <Stack data-field="consent">
            <FormControlLabel
              control={
                <Checkbox
                  data-testid="bbps-consent-control"
                  checked={checked}
                  inputProps={
                    {
                      "data-testid": "bbps-consent-checkbox",
                      "aria-invalid": fields.errorFor("consent") || undefined,
                    } as object
                  }
                  onChange={(event) => {
                    setChecked(event.target.checked);
                    if (event.target.checked) fields.clearError("consent");
                  }}
                />
              }
              label="I accept the BBPS operating terms"
            />
            {fields.helperFor("consent") && (
              <FormHelperText error data-testid="bbps-consent-validation-error">
                {fields.helperFor("consent")}
              </FormHelperText>
            )}
          </Stack>
          {state.isError && !fields.hasErrors && (
            <Alert severity="error" data-testid="bbps-consent-error">
              {describeApiError(state.error, language).message}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button component={RouterLink} to="/" testId="bbps-consent-dashboard-link">
          Go to Dashboard
        </Button>
        <Button
          variant="contained"
          disabled={state.isLoading}
          onClick={() => void accept()}
          testId="bbps-consent-accept-button"
        >
          {state.isLoading ? "Submitting…" : "Accept & continue"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
