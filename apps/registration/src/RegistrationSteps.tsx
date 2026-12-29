import { useEffect, useMemo, useRef, useState } from "react";
import { BiometricCapturePanel, useBiometricCapture } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  OtpInput,
  Stack,
  StatusBadge,
  Typography,
  useLanguage,
  useRemainingSeconds,
} from "@rd/ui";
import type { RegistrationStep } from "./form-schema";
import { parseServerPidOptions } from "./pid-options";
import { registrationMessages, resolveRegistrationCode } from "./messages";

type SubmitFn = (payload: Record<string, unknown>) => void;

const rdServiceGuide =
  "https://www.uidai.gov.in/en/ecosystem/authentication-devices-documents/biometric-devices.html";

export function OtpStepView({
  option,
  step,
  busy,
  inlineError,
  onSubmit,
}: {
  option: string;
  step: Extract<RegistrationStep, { kind: "otp" }>;
  busy: boolean;
  inlineError?: string;
  onSubmit: SubmitFn;
}) {
  const { language } = useLanguage();
  const msg = registrationMessages[language];
  const [otp, setOtp] = useState("");
  const otpInputRef = useRef<HTMLInputElement>(null);
  const resendDeadline = useMemo(() => Date.parse(step.resendAfter) || 0, [step.resendAfter]);
  const expiryDeadline = useMemo(() => Date.parse(step.expiresAt) || 0, [step.expiresAt]);
  const resendRemaining = useRemainingSeconds(resendDeadline);
  const expiryRemaining = useRemainingSeconds(expiryDeadline);
  const expired = expiryRemaining === 0;

  useEffect(() => {
    setOtp("");
    otpInputRef.current?.focus();
  }, [step.stepId, step.challengeId, step.expiresAt]);

  const canVerify = otp.length === 6 && !busy && !expired;

  return (
    <Stack
      component="form"
      spacing={2}
      data-testid={`registration-${option}-otp-form`}
      onSubmit={(e) => {
        e.preventDefault();
        if (canVerify) onSubmit({ action: "verify", challengeId: step.challengeId, otp });
      }}
      noValidate
    >
      {expired && (
        <Alert severity="warning" data-testid={`registration-${option}-otp-expired`}>
          {msg.otpExpired}
        </Alert>
      )}
      <Box sx={{ width: "100%", maxWidth: 420 }}>
        <OtpInput
          testId={`registration-${option}-otp`}
          digitTestId={`registration-${option}-otp`}
          label={msg.otpLabel}
          value={otp}
          readOnly={busy || expired}
          inputRef={otpInputRef}
          onChange={(next) => {
            if (!busy && !expired) setOtp(next);
          }}
          error={inlineError}
          autoFocus
        />
      </Box>
      {!expired && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ fontVariantNumeric: "tabular-nums" }}
        >
          {msg.expiresIn(expiryRemaining)}
        </Typography>
      )}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        alignItems={{ xs: "stretch", sm: "center" }}
      >
        <Button
          type="submit"
          variant={expired ? "outlined" : "contained"}
          disabled={!canVerify}
          data-testid={`registration-${option}-submit`}
        >
          {busy ? msg.verifying : msg.verifyOtp}
        </Button>
        <Button
          type="button"
          variant={expired ? "contained" : "outlined"}
          disabled={busy || resendRemaining > 0}
          data-testid={`registration-${option}-resend`}
          onClick={() => onSubmit({ action: "resend", challengeId: step.challengeId })}
        >
          {resendRemaining > 0 ? msg.resendIn(resendRemaining) : msg.resendOtp}
        </Button>
      </Stack>
    </Stack>
  );
}

export function BiometricStepView({
  option,
  step,
  busy,
  hasSubmitError,
  onSubmit,
}: {
  option: string;
  step: Extract<RegistrationStep, { kind: "biometric" }>;
  busy: boolean;
  hasSubmitError: boolean;
  onSubmit: SubmitFn;
}) {
  const { language } = useLanguage();
  const msg = registrationMessages[language];
  const biometric = useBiometricCapture();
  const reportedKey = useRef<string | null>(null);
  const captureOptions = useMemo(
    () => parseServerPidOptions(step.capture.pidOptions, step.capture.modality),
    [step.capture.pidOptions, step.capture.modality],
  );

  useEffect(() => {
    reportedKey.current = null;
    biometric.reset();
    // Reset only when stepId changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.stepId]);

  useEffect(() => {
    if (busy) return;
    if (biometric.status === "captured" && biometric.pidData) {
      const key = `${step.stepId}:captured`;
      if (reportedKey.current === key) return;
      reportedKey.current = key;
      onSubmit({ outcome: "captured", pidData: biometric.pidData });
      return;
    }
    if (biometric.status === "error" && biometric.error) {
      const outcome =
        biometric.error.code === "DEVICE_NOT_FOUND" || biometric.error.code === "RD_NOT_READY"
          ? "rd_missing"
          : "capture_failed";
      const key = `${step.stepId}:error:${biometric.error.code}`;
      if (reportedKey.current === key) return;
      reportedKey.current = key;
      onSubmit({ outcome });
    }
  }, [biometric.status, biometric.pidData, biometric.error, busy, onSubmit, step.stepId]);

  return (
    <Stack spacing={2}>
      <Typography variant="subtitle1" fontWeight={700}>
        {msg.biometricHeading}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {msg.biometricSubheading}
      </Typography>
      <BiometricCapturePanel
        testId={`registration-${option}`}
        biometric={biometric}
        options={captureOptions}
        installHref={rdServiceGuide}
      />
      {hasSubmitError && biometric.status === "captured" && biometric.pidData && (
        <Button
          variant="contained"
          disabled={busy}
          data-testid={`registration-${option}-submit`}
          onClick={() => onSubmit({ outcome: "captured", pidData: biometric.pidData })}
          sx={{ alignSelf: "flex-start" }}
        >
          {busy ? msg.submitting : msg.biometricSubmit}
        </Button>
      )}
    </Stack>
  );
}

export function InfoStepView({
  option,
  step,
  busy,
  onSubmit,
}: {
  option: string;
  step: Extract<RegistrationStep, { kind: "info" }>;
  busy: boolean;
  onSubmit: SubmitFn;
}) {
  const { language } = useLanguage();
  const msg = registrationMessages[language];
  const text =
    step.message?.[language] ??
    resolveRegistrationCode(step.messageCode, language) ??
    step.messageCode;

  return (
    <Stack spacing={2} alignItems="flex-start">
      <Alert severity={step.action === "retry" ? "warning" : "info"} sx={{ width: "100%" }}>
        {text}
      </Alert>
      {step.action && (
        <Button
          variant="contained"
          disabled={busy}
          data-testid={`registration-${option}-${step.action}`}
          onClick={() => onSubmit({ action: step.action })}
        >
          {step.action === "retry" ? msg.retry : msg.continue}
        </Button>
      )}
    </Stack>
  );
}

const doneTone = {
  active: "success",
  pending_review: "pending",
  rejected: "failed",
} as const;

export function DoneStepView({
  step,
  onBack,
}: {
  step: Extract<RegistrationStep, { kind: "done" }>;
  onBack: () => void;
}) {
  const { language } = useLanguage();
  const msg = registrationMessages[language];
  const reasonText = step.reasonCode
    ? resolveRegistrationCode(step.reasonCode, language)
    : undefined;
  const customMessage = step.message?.[language];

  return (
    <Stack spacing={2} alignItems="flex-start">
      <Typography variant="subtitle1" fontWeight={700}>
        {msg.doneHeading}
      </Typography>
      <StatusBadge status={doneTone[step.status]} label={msg.statuses[step.status]} />
      {customMessage && <Typography variant="body1">{customMessage}</Typography>}
      {reasonText && reasonText !== customMessage && (
        <Alert severity={step.status === "rejected" ? "error" : "info"} sx={{ width: "100%" }}>
          {reasonText}
        </Alert>
      )}
      <Button variant="outlined" data-testid="registration-done-back" onClick={onBack}>
        {msg.backToList}
      </Button>
    </Stack>
  );
}
