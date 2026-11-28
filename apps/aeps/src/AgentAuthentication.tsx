import { useId, useState, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import {
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormHelperText,
} from "@mui/material";
import { reportApiError, type createApiStore } from "@rd/api-client";
import { describeApiError, isInlineApiError, useBiometricCapture } from "@rd/platform";
import { formColumnSx, Button, Paper, Stack, Typography } from "@rd/ui";
import { authenticateAgent } from "./api";
import { agentConsent } from "./aeps";
import { biometricProof, FingerprintCapture } from "./biometric";

function useAgentAuthenticationForm(onAuthenticated: () => void) {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const biometric = useBiometricCapture();
  const [consent, setConsent] = useState(false);
  const [showConsentError, setShowConsentError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setShowConsentError(!consent);
    const proof = biometricProof(biometric);
    if (!consent || !proof) return;
    setBusy(true);
    setError(undefined);
    biometric.reset();
    try {
      await dispatch(authenticateAgent(proof));
      onAuthenticated();
    } catch (failure) {
      if (isInlineApiError(failure)) {
        setError(describeApiError(failure).message);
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
    setConsent,
    showConsentError,
    busy,
    error,
    submit,
    ready: Boolean(biometricProof(biometric)),
  };
}

function AgentAuthenticationFields({
  state,
  autoFocusConsent = false,
}: {
  state: ReturnType<typeof useAgentAuthenticationForm>;
  autoFocusConsent?: boolean;
}) {
  const { biometric, consent, setConsent, showConsentError, busy, error } = state;
  return (
    <>
      <Typography color="text.secondary">
        Use your own fingerprint to activate AePS until midnight IST.
      </Typography>
      <div>
        <FormControlLabel
          control={
            <Checkbox
              autoFocus={autoFocusConsent}
              checked={consent}
              disabled={busy}
              onChange={(event) => setConsent(event.target.checked)}
            />
          }
          label={agentConsent}
        />
        {showConsentError && !consent && (
          <FormHelperText error>Consent is required to continue.</FormHelperText>
        )}
      </div>
      {!busy && (
        <div
          role="group"
          aria-label="Agent fingerprint"
          aria-describedby={error ? "aeps-agent-capture-error" : undefined}
        >
          <FingerprintCapture biometric={biometric} />
          {error && (
            <FormHelperText id="aeps-agent-capture-error" error>
              {error}
            </FormHelperText>
          )}
        </div>
      )}
    </>
  );
}

export function AgentAuthentication({ onAuthenticated }: { onAuthenticated: () => void }) {
  const state = useAgentAuthenticationForm(onAuthenticated);

  return (
    <Paper
      component="section"
      aria-labelledby="aeps-agent-title"
      variant="outlined"
      sx={{
        p: { xs: 2, sm: 3 },
        "& .rd-biometric-actions > :is(button, a)": { width: { xs: "100%", sm: "auto" } },
      }}
    >
      <Stack
        component="form"
        autoComplete="off"
        spacing={2}
        sx={{ ...formColumnSx, display: "flex" }}
        onSubmit={(event) => void state.submit(event)}
        noValidate
      >
        <Typography id="aeps-agent-title" component="h2" variant="h5">
          Authenticate for today
        </Typography>
        <AgentAuthenticationFields state={state} />
        <Button
          type="submit"
          variant="contained"
          disabled={!state.ready || state.busy}
          sx={{ alignSelf: { sm: "flex-start" } }}
        >
          {state.busy ? "Authenticating…" : "Authenticate"}
        </Button>
      </Stack>
    </Paper>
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
    <Dialog open onClose={cancel} fullWidth maxWidth="sm" aria-labelledby={titleId}>
      <form autoComplete="off" onSubmit={(event) => void state.submit(event)} noValidate>
        <DialogTitle id={titleId}>Authenticate for today</DialogTitle>
        <DialogContent>
          <Stack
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
          <Button onClick={cancel} disabled={state.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={!state.ready || state.busy}>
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
