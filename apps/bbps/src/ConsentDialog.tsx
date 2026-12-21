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
import { describeApiError } from "@rd/platform";
import { Alert, Button, Dialog, Stack, Typography } from "@rd/ui";

export function ConsentDialog({
  open,
  message,
  onAccepted,
}: {
  open: boolean;
  message: string;
  onAccepted: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [validationError, setValidationError] = useState<string>();
  const [submitConsent, state] = useSubmitBbpsConsentMutation();

  async function accept() {
    if (!checked) {
      setValidationError("Confirm the BBPS terms before continuing.");
      return;
    }
    setValidationError(undefined);
    try {
      await submitConsent({ body: { accepted: true } }).unwrap();
      onAccepted();
    } catch {
      // Displayed below via state.error.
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
        <Stack spacing={2}>
          <Typography variant="body2">{message}</Typography>
          <Stack>
            <FormControlLabel
              control={
                <Checkbox
                  data-testid="bbps-consent-control"
                  checked={checked}
                  inputProps={{ "data-testid": "bbps-consent-checkbox" } as object}
                  onChange={(event) => {
                    setChecked(event.target.checked);
                    if (event.target.checked) setValidationError(undefined);
                  }}
                />
              }
              label="I accept the BBPS operating terms"
            />
            {validationError && (
              <FormHelperText error data-testid="bbps-consent-validation-error">
                {validationError}
              </FormHelperText>
            )}
          </Stack>
          {state.isError && (
            <Alert severity="error" data-testid="bbps-consent-error">
              {describeApiError(state.error).message}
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
