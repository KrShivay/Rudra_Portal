import { useEffect, useRef, useState } from "react";
import { TextField } from "@mui/material";
import { useDispatch } from "react-redux";
import type {
  createApiStore,
  ProveAepsIntentApiArg,
  StartAepsIntentApiResponse,
} from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage } from "@rd/platform";
import { Alert, Button, Stack, Typography, useFieldErrors, useRemainingSeconds } from "@rd/ui";
import CustomerFingerprint from "./CustomerFingerprint";
import { problemCode } from "./aeps";
import { proveIntent, type BiometricProof } from "./api";
import { aepsMessages } from "./messages";

export function AepsProofs({
  intent,
  authenticated,
  onAuthenticationRequired,
  onBusyChange,
  onCapture,
}: {
  intent?: StartAepsIntentApiResponse;
  authenticated: boolean;
  onAuthenticationRequired: () => void;
  onBusyChange: (busy: boolean) => void;
  onCapture: (customer: BiometricProof, agent?: BiometricProof) => void;
}) {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const { language } = useLanguage();
  const msg = aepsMessages[language];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [ekycDone, setEkycDone] = useState(false);
  const [sent, setSent] = useState(false);
  const [verified, setVerified] = useState(false);
  const [otp, setOtp] = useState("");
  const fields = useFieldErrors<"otp">();
  const [agentReady, setAgentReady] = useState(false);
  const agent = useRef<BiometricProof>();
  const inFlight = useRef(false);
  const remaining = useRemainingSeconds(intent ? Date.parse(intent.expiresAt) : 0);
  useEffect(
    () => () => {
      agent.current = undefined;
    },
    [],
  );
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  async function prove(body: ProveAepsIntentApiArg["body"], onAccepted: () => void) {
    if (!intent || inFlight.current) return;
    if (!authenticated) {
      onAuthenticationRequired();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await dispatch(proveIntent({ intentId: intent.intentId, body }));
      onAccepted();
    } catch (failure) {
      const mapped = extractFieldErrors(failure)?.otp;
      if (problemCode(failure) === "AGENT_AUTH_REQUIRED") onAuthenticationRequired();
      else if (body.action === "verify_otp")
        fields.showErrors({ otp: mapped ?? describeApiError(failure).message });
      else setError(describeApiError(failure).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const expired = intent && remaining === 0;
  return (
    <Stack spacing={1.5} data-testid="aeps-proofs">
      {error && (
        <Alert severity="error" data-testid="aeps-proof-error">
          {error}
        </Alert>
      )}
      {expired ? (
        <Alert severity="warning" data-testid="aeps-proof-expired">
          {msg.expired}
        </Alert>
      ) : intent?.ekycRequired && !ekycDone ? (
        <>
          <Typography component="h3" variant="subtitle2">
            {msg.ekyc}
          </Typography>
          {!busy && (
            <CustomerFingerprint
              key="ekyc"
              testId="aeps-ekyc-proof-fingerprint"
              onCapture={(proof) =>
                void prove({ action: "ekyc", ...proof }, () => setEkycDone(true))
              }
            />
          )}
        </>
      ) : intent?.customerOtpRequired && !verified ? (
        sent ? (
          <Stack
            spacing={1.5}
            ref={fields.formRef}
            component="form"
            data-testid="aeps-proof-otp-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (
                fields.validate(() => ({ otp: /^\d{6}$/.test(otp) ? undefined : msg.otpRequired }))
              )
                void prove({ action: "verify_otp", otp }, () => {
                  setOtp("");
                  setVerified(true);
                });
            }}
          >
            <TextField
              data-testid="aeps-proof-otp-field"
              name="otp"
              label={msg.otp}
              value={otp}
              disabled={busy}
              inputProps={{
                inputMode: "numeric",
                maxLength: 6,
                "data-testid": "aeps-proof-otp",
                autoComplete: "off",
              }}
              error={fields.errorFor("otp")}
              helperText={fields.helperFor("otp")}
              onChange={(event) => {
                setOtp(event.target.value.replace(/\D/g, "").slice(0, 6));
                fields.clearError("otp");
              }}
            />
            <Button
              testId="aeps-proof-verify-otp"
              type="submit"
              variant="contained"
              disabled={busy}
            >
              {msg.verifyOtp}
            </Button>
          </Stack>
        ) : (
          <Button
            variant="contained"
            disabled={busy}
            testId="aeps-proof-send-otp"
            onClick={() => void prove({ action: "send_otp" }, () => setSent(true))}
          >
            {msg.sendOtp}
          </Button>
        )
      ) : intent?.perTxn2faRequired && !agentReady ? (
        <>
          <Typography component="h3" variant="subtitle2">
            {msg.agentCapture}
          </Typography>
          <CustomerFingerprint
            key="agent"
            testId="aeps-agent-proof-fingerprint"
            onCapture={(proof) => {
              agent.current = proof;
              setAgentReady(true);
            }}
          />
        </>
      ) : (
        <>
          {intent?.perTxn2faRequired && (
            <Typography component="h3" variant="subtitle2">
              {msg.customerCapture}
            </Typography>
          )}
          <CustomerFingerprint
            key="customer"
            testId="aeps-customer-proof-fingerprint"
            onCapture={(proof) => {
              if (!authenticated) {
                onAuthenticationRequired();
                return;
              }
              onCapture(proof, agent.current);
            }}
          />
        </>
      )}
    </Stack>
  );
}
