import { useEffect, useId, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { useDispatch } from "react-redux";
import {
  Checkbox,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormHelperText,
} from "@mui/material";
import { reportApiError, type createApiStore } from "@rd/api-client";
import { describeApiError, isInlineApiError, useBiometricCapture, useLanguage } from "@rd/platform";
import { Button, Dialog, Stack, Typography, useFieldErrors } from "@rd/ui";
import { authenticateAgent } from "./api";
import { agentConsent } from "./aeps";
import { biometricProof, FingerprintCapture } from "./biometric";
import { aepsMessages } from "./messages";

function useAgentAuthenticationForm(onAuthenticated: () => void) {
  const { language } = useLanguage();
  const msg = aepsMessages[language];
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const biometric = useBiometricCapture();
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const fields = useFieldErrors<"consent" | "capture">();
  const proof = biometricProof(biometric);

  useEffect(() => {
    if (proof) fields.clearError("capture");
  }, [proof, fields.clearError]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const ok = fields.validate(() => ({
      consent: consent ? undefined : msg.consentRequired,
      capture: proof ? undefined : msg.captureRequired,
    }));
    if (!ok || !proof) return;
    setBusy(true);
    fields.clearAll();
    biometric.reset();
    try {
      await dispatch(authenticateAgent(proof));
      onAuthenticated();
    } catch (failure) {
      if (isInlineApiError(failure)) {
        if (!fields.applyServerErrors(failure)) {
          fields.setFieldError("capture", describeApiError(failure, language).message);
        }
      } else {
        reportApiError(failure, { endpointName: "authenticateAepsAgent" });
      }
    } finally {
      setBusy(false);
    }
  }

  return {
    biometric,
    consent,
    setConsent: (checked: boolean) => {
      setConsent(checked);
      if (checked) fields.clearError("consent");
    },
    fields,
    busy,
    submit,
    ready: Boolean(proof),
  };
}

function AgentAuthenticationFields({
  state,
  autoFocusConsent = false,
}: {
  state: ReturnType<typeof useAgentAuthenticationForm>;
  autoFocusConsent?: boolean;
}) {
  const { biometric, consent, setConsent, fields, busy } = state;
  const consentError = fields.helperFor("consent");
  const captureError = fields.helperFor("capture");
  return (
    <>
      <Typography color="text.secondary">
        Use your own fingerprint to activate AePS until midnight IST.
      </Typography>
      <div data-field="consent">
        <FormControlLabel
          control={
            <Checkbox
              data-testid="aeps-auth-consent-control"
              autoFocus={autoFocusConsent}
              inputProps={
                {
                  "data-testid": "aeps-auth-consent",
                  "aria-invalid": fields.errorFor("consent") || undefined,
                } as InputHTMLAttributes<HTMLInputElement>
              }
              checked={consent}
              disabled={busy}
              onChange={(event) => setConsent(event.target.checked)}
            />
          }
          label={agentConsent}
        />
        {consentError && (
          <FormHelperText error data-testid="aeps-auth-consent-error">
            {consentError}
          </FormHelperText>
        )}
      </div>
      {!busy && (
        <div
          role="group"
          data-field="capture"
          data-testid="aeps-auth-capture"
          aria-label="Agent fingerprint"
          aria-invalid={fields.errorFor("capture") || undefined}
          aria-describedby={captureError ? "aeps-agent-capture-error" : undefined}
        >
          <FingerprintCapture testId="aeps-agent-fingerprint" biometric={biometric} />
          {captureError && (
            <FormHelperText
              id="aeps-agent-capture-error"
              data-testid="aeps-auth-capture-error"
              error
            >
              {captureError}
            </FormHelperText>
          )}
        </div>
      )}
    </>
  );
}

function AgentAuthenticationDialogBody({
  titleId,
  onAuthenticated,
  onCancel,
}: {
  titleId: string;
  onAuthenticated: () => void;
  onCancel: () => void;
}) {
  const state = useAgentAuthenticationForm(onAuthenticated);

  function cancel() {
    if (state.busy) return;
    state.biometric.reset();
    onCancel();
  }

  return (
    <Dialog
      testId="aeps-auth-dialog"
      open
      onClose={cancel}
      fullWidth
      maxWidth="sm"
      aria-labelledby={titleId}
    >
      <form
        data-testid="aeps-auth-form"
        autoComplete="off"
        onSubmit={(event) => void state.submit(event)}
        noValidate
      >
        <DialogTitle id={titleId}>Authenticate for today</DialogTitle>
        <DialogContent>
          <Stack
            ref={state.fields.formRef}
            spacing={2}
            sx={{
              pt: 0.5,
              "& .rd-biometric-actions > :is(button, a)": { width: { xs: "100%", sm: "auto" } },
            }}
          >
            <AgentAuthenticationFields state={state} autoFocusConsent />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
          <Button testId="aeps-auth-cancel" onClick={cancel} disabled={state.busy}>
            Cancel
          </Button>
          <Button testId="aeps-auth-submit" type="submit" variant="contained" disabled={state.busy}>
            {state.busy ? "Authenticating…" : "Authenticate"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function AgentAuthenticationDialog({
  open,
  onAuthenticated,
  onCancel,
}: {
  open: boolean;
  onAuthenticated: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  if (!open) return null;
  return (
    <AgentAuthenticationDialogBody
      titleId={titleId}
      onAuthenticated={onAuthenticated}
      onCancel={onCancel}
    />
  );
}
