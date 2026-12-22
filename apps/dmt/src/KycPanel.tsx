import { useEffect, useState, type FormEvent } from "react";
import { useStore } from "react-redux";
import { Checkbox, FormControlLabel, FormHelperText, Tab, Tabs } from "@mui/material";
import { reportApiError, useVerifyDmtKycOtpMutation, type createApiStore } from "@rd/api-client";
import {
  BiometricCapturePanel,
  isInlineApiError,
  kycCaptureOptions,
  kycDeviceInfo,
  rdServiceGuide,
  useBiometricCapture,
  useLanguage,
} from "@rd/platform";
import {
  AadhaarField,
  aadhaarError,
  formColumnSx,
  Box,
  Button,
  Stack,
  Typography,
  useFieldErrors,
  useToast,
} from "@rd/ui";
import { dmtErrorMessage, KYC_CONSENT, type Sender } from "./dmt";
import { startKycOtp, submitKycBiometric } from "./kyc-requests";
import { dmtMessages } from "./messages";
import { OtpStep } from "./OtpStep";

type Store = ReturnType<typeof createApiStore>;
const maxSends = 3;
const identityGrid = {
  ...formColumnSx,
  alignItems: "start",
  gap: 2,
};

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
    <div data-field="consent">
      <FormControlLabel
        control={
          <Checkbox
            data-testid="dmt-kyc-consent-control"
            inputProps={
              {
                "data-testid": "dmt-kyc-consent",
                "aria-invalid": error ? true : undefined,
              } as import("react").InputHTMLAttributes<HTMLInputElement>
            }
            checked={checked}
            onChange={(event) => onChange(event.target.checked)}
          />
        }
        label={KYC_CONSENT}
      />
      {error && (
        <FormHelperText error data-testid="dmt-kyc-consent-error">
          {error}
        </FormHelperText>
      )}
    </div>
  );
}

function OtpTab({ mobile, onVerified }: { mobile: string; onVerified: (sender: Sender) => void }) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const store = useStore() as Store;
  const [aadhaar, setAadhaar] = useState("");
  const [consent, setConsent] = useState(false);
  const fields = useFieldErrors<"aadhaar" | "consent">();
  const [kycRef, setKycRef] = useState<string>();
  const [issuedAt, setIssuedAt] = useState(0);
  const [sends, setSends] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifyError, setVerifyError] = useState<string>();
  const [verify, verifying] = useVerifyDmtKycOtpMutation();

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const valid = fields.validate(() => ({
      aadhaar: aadhaarError(aadhaar),
      consent: consent ? undefined : msg.consentRequired,
    }));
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
      if (isInlineApiError(failure)) {
        if (!fields.applyServerErrors(failure)) {
          fields.setFieldError("aadhaar", dmtErrorMessage(failure));
        }
      } else reportApiError(failure);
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
          testId="dmt-kyc-otp"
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
    <Stack
      ref={fields.formRef}
      component="form"
      data-testid="dmt-kyc-otp-form"
      spacing={2}
      onSubmit={(event) => void send(event)}
      noValidate
    >
      {sends > 0 && (
        <Typography variant="body2">Enter the Aadhaar number again to send a new OTP.</Typography>
      )}
      <Box sx={identityGrid}>
        <AadhaarField
          testId="dmt-kyc-aadhaar"
          value={aadhaar}
          onChange={(value) => {
            setAadhaar(value);
            fields.clearError("aadhaar");
          }}
          error={fields.helperFor("aadhaar")}
        />
        <Consent
          checked={consent}
          onChange={(checked) => {
            setConsent(checked);
            fields.clearError("consent");
          }}
          error={fields.helperFor("consent")}
        />
      </Box>
      <Button
        type="submit"
        variant="contained"
        testId="dmt-kyc-send-otp"
        disabled={sending || sends >= maxSends}
        sx={{ alignSelf: { sm: "flex-start" } }}
      >
        {sending ? "Sending OTP…" : "Send Aadhaar OTP"}
      </Button>
    </Stack>
  );
}

function FingerprintTab({
  mobile,
  onVerified,
}: {
  mobile: string;
  onVerified: (sender: Sender) => void;
}) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const store = useStore() as Store;
  const biometric = useBiometricCapture();
  const { notify } = useToast();
  const [aadhaar, setAadhaar] = useState("");
  const [consent, setConsent] = useState(false);
  const fields = useFieldErrors<"aadhaar" | "consent" | "capture">();
  const [submitting, setSubmitting] = useState(false);
  const { pidData, device } = biometric;
  const captured = biometric.status === "captured" && Boolean(pidData);

  useEffect(() => {
    if (captured) fields.clearError("capture");
  }, [captured, fields.clearError]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const valid = fields.validate(() => ({
      aadhaar: aadhaarError(aadhaar),
      consent: consent ? undefined : msg.consentRequired,
      capture: pidData ? undefined : msg.fingerprintRequired,
    }));
    const info = kycDeviceInfo(device);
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
      if (isInlineApiError(failure)) {
        if (!fields.applyServerErrors(failure)) {
          fields.setFieldError("aadhaar", dmtErrorMessage(failure));
        }
      } else reportApiError(failure);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Stack
      ref={fields.formRef}
      component="form"
      data-testid="dmt-kyc-fingerprint-form"
      spacing={2}
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <Box sx={identityGrid}>
        <AadhaarField
          testId="dmt-kyc-aadhaar"
          value={aadhaar}
          onChange={(value) => {
            setAadhaar(value);
            fields.clearError("aadhaar");
          }}
          error={fields.helperFor("aadhaar")}
        />
        <Consent
          checked={consent}
          onChange={(checked) => {
            setConsent(checked);
            fields.clearError("consent");
          }}
          error={fields.helperFor("consent")}
        />
      </Box>
      <div data-field="capture" aria-invalid={fields.errorFor("capture") || undefined}>
        <BiometricCapturePanel
          testId="dmt-kyc-fingerprint"
          biometric={biometric}
          options={kycCaptureOptions}
          installHref={rdServiceGuide}
        />
        {fields.helperFor("capture") && (
          <FormHelperText error data-testid="dmt-kyc-fingerprint-error">
            {fields.helperFor("capture")}
          </FormHelperText>
        )}
      </div>
      <Button
        type="submit"
        variant="contained"
        testId="dmt-kyc-verify-fingerprint"
        disabled={submitting}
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
    <Stack
      component="section"
      aria-label="Aadhaar KYC"
      data-testid="dmt-kyc"
      spacing={2}
      sx={{ width: "100%" }}
    >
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
        <Tab data-testid="dmt-kyc-tab-otp" value="otp" label="Aadhaar OTP" />
        <Tab data-testid="dmt-kyc-tab-fingerprint" value="fingerprint" label="Fingerprint" />
      </Tabs>
      {tab === "otp" ? (
        <OtpTab mobile={mobile} onVerified={onVerified} />
      ) : (
        <FingerprintTab mobile={mobile} onVerified={onVerified} />
      )}
    </Stack>
  );
}
