import { useState, type FormEvent } from "react";
import { useStore } from "react-redux";
import { Checkbox, FormControlLabel, FormHelperText, Tab, Tabs } from "@mui/material";
import { reportApiError, useVerifyDmtKycOtpMutation, type createApiStore } from "@rd/api-client";
import { BiometricCapturePanel, isInlineApiError, useBiometricCapture } from "@rd/platform";
import { formColumnSx, Box, Button, Stack, Typography, useToast } from "@rd/ui";
import { AadhaarField } from "./AadhaarField";
import { aadhaarError, dmtErrorMessage, KYC_CONSENT, type Sender } from "./dmt";
import { startKycOtp, submitKycBiometric } from "./kyc-requests";
import { OtpStep } from "./OtpStep";

type Store = ReturnType<typeof createApiStore>;
const maxSends = 3;
const identityGrid = {
  ...formColumnSx,
  alignItems: "start",
  gap: 2,
};
const rdServiceGuide =
  "https://www.uidai.gov.in/en/ecosystem/authentication-devices-documents/biometric-devices.html";
const captureOptions = { fType: 2, fCount: 1, env: "P", timeoutMs: 15_000 } as const;

function Consent({
  checked,
  onChange,
  error,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
}) {
  return (
    <div>
      <FormControlLabel
        control={
          <Checkbox checked={checked} onChange={(event) => onChange(event.target.checked)} />
        }
        label={KYC_CONSENT}
      />
      {error && <FormHelperText error>{error}</FormHelperText>}
    </div>
  );
}

function validate(aadhaar: string, consent: boolean) {
  const fieldError = aadhaarError(aadhaar);
  const consentError = consent ? undefined : "Consent is required to continue.";
  return { fieldError, consentError, valid: !fieldError && !consentError };
}

function OtpTab({ mobile, onVerified }: { mobile: string; onVerified: (sender: Sender) => void }) {
  const store = useStore() as Store;
  const [aadhaar, setAadhaar] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ aadhaar?: string; consent?: string }>({});
  const [kycRef, setKycRef] = useState<string>();
  const [issuedAt, setIssuedAt] = useState(0);
  const [sends, setSends] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifyError, setVerifyError] = useState<string>();
  const [verify, verifying] = useVerifyDmtKycOtpMutation();

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const { fieldError, consentError, valid } = validate(aadhaar, consent);
    setErrors({ aadhaar: fieldError, consent: consentError });
    if (!valid) return;
    setSending(true);
    try {
      const body = { mobile, aadhaar, consent: true } as const;
      // The number is not kept after the request, so a new OTP needs it entered again.
      setAadhaar("");
      const result = await store.dispatch(startKycOtp({ body }));
      setKycRef(result.kycRef);
      setIssuedAt(Date.now());
      setSends((count) => count + 1);
      setVerifyError(undefined);
    } catch (failure) {
      if (isInlineApiError(failure)) setErrors({ aadhaar: dmtErrorMessage(failure) });
      else reportApiError(failure);
    } finally {
      setSending(false);
    }
  }

  async function check(otp: string) {
    if (!kycRef) return;
    setVerifyError(undefined);
    try {
      onVerified(await verify({ body: { mobile, kycRef, otp } }).unwrap());
    } catch (failure) {
      if (isInlineApiError(failure)) setVerifyError(dmtErrorMessage(failure));
    }
  }

  if (kycRef)
    return (
      <Stack spacing={2}>
        <Typography color="text.secondary">
          Enter the 6-digit OTP sent to the mobile number linked with the customer's Aadhaar.
        </Typography>
        <OtpStep
          label="Aadhaar OTP"
          submitLabel="Verify e-KYC"
          issuedAt={issuedAt}
          sendsLeft={maxSends - sends}
          busy={verifying.isLoading}
          error={verifyError}
          onVerify={(otp) => void check(otp)}
          onResend={() => setKycRef(undefined)}
        />
      </Stack>
    );
  return (
    <Stack component="form" spacing={2} onSubmit={(event) => void send(event)} noValidate>
      {sends > 0 && (
        <Typography variant="body2">Enter the Aadhaar number again to send a new OTP.</Typography>
      )}
      <Box sx={identityGrid}>
        <AadhaarField value={aadhaar} onChange={setAadhaar} error={errors.aadhaar} />
        <Consent checked={consent} onChange={setConsent} error={errors.consent} />
      </Box>
      <Button
        type="submit"
        variant="contained"
        disabled={sending || sends >= maxSends}
        sx={{ alignSelf: { sm: "flex-start" } }}
      >
        {sending ? "Sending OTP…" : "Send Aadhaar OTP"}
      </Button>
    </Stack>
  );
}

function deviceInfo(device: unknown) {
  const source = (device ?? {}) as Record<string, unknown>;
  const read = (key: string) => (typeof source[key] === "string" ? (source[key] as string) : "");
  const info = { dpId: read("dpId"), rdsId: read("rdsId"), mi: read("mi"), dc: read("dc") };
  return Object.values(info).every(Boolean) ? info : undefined;
}

function FingerprintTab({
  mobile,
  onVerified,
}: {
  mobile: string;
  onVerified: (sender: Sender) => void;
}) {
  const store = useStore() as Store;
  const biometric = useBiometricCapture();
  const { notify } = useToast();
  const [aadhaar, setAadhaar] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ aadhaar?: string; consent?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const { pidData, device } = biometric;
  const captured = biometric.status === "captured" && Boolean(pidData);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const { fieldError, consentError, valid } = validate(aadhaar, consent);
    setErrors({ aadhaar: fieldError, consent: consentError });
    const info = deviceInfo(device);
    if (!valid || !pidData) return;
    if (!info) {
      notify({ message: "The biometric device details are missing. Capture again." });
      return;
    }
    setSubmitting(true);
    try {
      const body = { mobile, aadhaar, consent: true, pidData, deviceInfo: info } as const;
      setAadhaar("");
      const sender = await store.dispatch(submitKycBiometric({ body }));
      biometric.reset();
      onVerified(sender);
    } catch (failure) {
      // A PID block is single use, so a failed attempt needs a new capture.
      biometric.reset();
      if (isInlineApiError(failure)) setErrors({ aadhaar: dmtErrorMessage(failure) });
      else reportApiError(failure);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Stack component="form" spacing={2} onSubmit={(event) => void submit(event)} noValidate>
      <Box sx={identityGrid}>
        <AadhaarField value={aadhaar} onChange={setAadhaar} error={errors.aadhaar} />
        <Consent checked={consent} onChange={setConsent} error={errors.consent} />
      </Box>
      <BiometricCapturePanel
        biometric={biometric}
        options={captureOptions}
        installHref={rdServiceGuide}
      />
      <Button
        type="submit"
        variant="contained"
        disabled={!captured || submitting}
        sx={{ alignSelf: { sm: "flex-start" } }}
      >
        {submitting ? "Verifying…" : "Verify with fingerprint"}
      </Button>
    </Stack>
  );
}

export function KycPanel({
  mobile,
  onVerified,
}: {
  mobile: string;
  onVerified: (sender: Sender) => void;
}) {
  const [tab, setTab] = useState<"otp" | "fingerprint">("otp");
  return (
    <Stack component="section" aria-label="Aadhaar KYC" spacing={2}>
      <Typography component="h2" variant="h5">
        Complete Aadhaar KYC
      </Typography>
      <Typography color="text.secondary">
        Verified customers get a higher monthly transfer limit.
      </Typography>
      <Tabs
        variant="scrollable"
        value={tab}
        onChange={(_, value: "otp" | "fingerprint") => setTab(value)}
        aria-label="Aadhaar KYC method"
      >
        <Tab value="otp" label="Aadhaar OTP" />
        <Tab value="fingerprint" label="Fingerprint" />
      </Tabs>
      {tab === "otp" ? (
        <OtpTab mobile={mobile} onVerified={onVerified} />
      ) : (
        <FingerprintTab mobile={mobile} onVerified={onVerified} />
      )}
    </Stack>
  );
}
