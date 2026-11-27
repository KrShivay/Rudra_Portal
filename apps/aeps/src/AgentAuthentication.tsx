import { useState, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import { Checkbox, FormControlLabel, FormHelperText } from "@mui/material";
import { reportApiError, type createApiStore } from "@rd/api-client";
import { describeApiError, isInlineApiError, useBiometricCapture } from "@rd/platform";
import { formColumnSx, Button, Paper, Stack, Typography } from "@rd/ui";
import { authenticateAgent } from "./api";
import { agentConsent } from "./aeps";
import { biometricProof, FingerprintCapture } from "./biometric";

export function AgentAuthentication({ onAuthenticated }: { onAuthenticated: () => void }) {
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
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <Typography id="aeps-agent-title" component="h2" variant="h5">
          Authenticate for today
        </Typography>
        <Typography color="text.secondary">
          Use your own fingerprint to activate AePS until midnight IST.
        </Typography>
        <div>
          <FormControlLabel
            control={
              <Checkbox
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
        <Button
          type="submit"
          variant="contained"
          disabled={!biometricProof(biometric) || busy}
          sx={{ alignSelf: { sm: "flex-start" } }}
        >
          {busy ? "Authenticating…" : "Authenticate"}
        </Button>
      </Stack>
    </Paper>
  );
}
