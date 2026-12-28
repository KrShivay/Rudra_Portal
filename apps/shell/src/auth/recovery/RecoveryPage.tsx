import { useCallback, useState, type FormEvent } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  formColumnSx,
  FlowStepper,
  isValidNewPassword,
  PasswordStrengthHint,
  OtpInput,
  PinInput,
  ResendTimer,
  SensitiveInput,
  Stack,
  Typography,
  useFieldErrors,
  useRemainingSeconds,
} from "@rd/ui";
import { MenuItem, TextField } from "@mui/material";
import {
  useRecoverPasswordMutation,
  type RecoverPasswordApiResponse,
  useRecoverPinMutation,
  useVerifyRecoveryPasswordMutation,
  useVerifyRecoveryPinMutation,
  useResetPasswordMutation,
  useResetPinMutation,
} from "@rd/api-client";
import { isInlineApiError, RequirePending, useLanguage, useSessionActions } from "@rd/platform";
import {
  authFeedback,
  fieldMessage,
  isPinPolicyError,
  messageWithAttempts,
  problemCode,
  retryLabel,
} from "../feedback";
import { credentialMessages, messages as m } from "../messages";
import { shellMessages } from "../../messages";
import { AuthFrame } from "../AuthFrame";
import { useLoginCaptcha } from "../useLoginCaptcha";
import { legalPages } from "../../support/links";

type Kind = "password" | "pin";
type Step = "request" | "otp" | "resend" | "reset" | "success";
const stepLabels = {
  password: ["Mobile number", "Verify OTP", "Reset password"],
  pin: ["Send OTP", "Verify OTP", "Reset sign-in PIN"],
} as const;
const stepIndex = { request: 0, otp: 1, resend: 1, reset: 2, success: 2 };

function RecoveryPage({ kind }: { kind: Kind }) {
  const { language } = useLanguage();
  const copy = credentialMessages[language];
  const tpinLabel = copy.setupLabels.tpin_setup;
  const msg = shellMessages[language];
  const fields = useFieldErrors<"mobile" | "answer" | "code" | "currentPin" | "proof" | "secret">();
  const { refresh, logout } = useSessionActions();
  const [step, setStep] = useState<Step>("request");
  const [mobile, setMobile] = useState("");
  const [proofType, setProofType] = useState<"pan" | "dob" | "tpin">(
    kind === "pin" ? "tpin" : "pan",
  );
  const [proofValue, setProofValue] = useState("");
  const [answer, setAnswer] = useState("");
  const clearAnswer = useCallback(() => setAnswer(""), []);
  const [challenge, setChallenge] = useState<RecoverPasswordApiResponse & { issuedAt: number }>();
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [secret, setSecret] = useState("");
  const [pinType, setPinType] = useState<"pin" | "tpin">("tpin");
  const [currentPin, setCurrentPin] = useState("");
  const [error, setError] = useState<unknown>();
  const [retryUntil, setRetryUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const errorCode = problemCode(error);
  const exhausted = errorCode === "OTP_LIMIT_REACHED";
  const locked = errorCode === "PIN_LOCKED" || errorCode === "TPIN_LOCKED";
  const terminal = exhausted || locked;
  const inlineError = isInlineApiError(error) ? error : undefined;
  const feedback = inlineError ? authFeedback(inlineError) : undefined;
  const mobileError = fields.errors.mobile ?? fieldMessage(inlineError, "mobile");
  const answerError =
    fields.errors.answer ??
    fieldMessage(inlineError, "answer") ??
    fieldMessage(inlineError, "captcha.answer") ??
    fieldMessage(inlineError, "captcha") ??
    (feedback?.code === "CAPTCHA_INVALID" ? messageWithAttempts(feedback) : undefined);
  const otpError =
    fields.errors.code ??
    fieldMessage(inlineError, "code") ??
    (feedback && (feedback.code === "OTP_INVALID" || feedback.code === "OTP_EXPIRED")
      ? messageWithAttempts(feedback)
      : undefined);
  const currentPinError = fields.errors.currentPin ?? fieldMessage(inlineError, "secret.value");
  const proofError =
    fields.errors.proof ??
    fieldMessage(inlineError, "proof.value") ??
    fieldMessage(inlineError, "proof") ??
    (feedback?.code === "PROOF_INVALID" ? messageWithAttempts(feedback) : undefined);
  const weakPassword = kind === "password" && errorCode === "WEAK_PASSWORD";
  const secretError =
    fields.errors.secret ??
    fieldMessage(inlineError, kind === "pin" ? "newPin" : "newPassword") ??
    (feedback &&
    (weakPassword || isPinPolicyError(feedback.code) || feedback.code === "OTP_EXPIRED")
      ? messageWithAttempts(feedback)
      : undefined);
  const retryRemaining = useRemainingSeconds(retryUntil);
  const showCaptcha = kind === "password" && !terminal && (step === "request" || step === "resend");
  const captcha = useLoginCaptcha(clearAnswer, showCaptcha, busy);
  const captchaReady = !captcha.isError && !captcha.isFetching ? captcha.data : undefined;
  const [recoverPassword, passwordRequest] = useRecoverPasswordMutation();
  const [recoverPin, pinRequest] = useRecoverPinMutation();
  const [verifyPassword, passwordVerification] = useVerifyRecoveryPasswordMutation();
  const [verifyPin, pinVerification] = useVerifyRecoveryPinMutation();
  const [resetPassword, passwordReset] = useResetPasswordMutation();
  const [resetPin, pinReset] = useResetPinMutation();
  function showError(value: unknown) {
    const feedback = authFeedback(value);
    setError(value);
    setRetryUntil(feedback.retryUntil);
    if (
      feedback.code === "OTP_LIMIT_REACHED" ||
      feedback.code === "PIN_LOCKED" ||
      feedback.code === "TPIN_LOCKED"
    ) {
      setChallenge(undefined);
      setOtp("");
      setResetToken("");
      setProofValue("");
      setSecret("");
      setCurrentPin("");
    }
  }

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    if (
      (kind === "password" && !captchaReady) ||
      busy ||
      retryRemaining ||
      terminal ||
      ((step === "otp" || step === "resend") &&
        (!challenge ||
          challenge.resendIn === null ||
          challenge.sendsLeft <= 0 ||
          Date.now() < challenge.issuedAt + challenge.resendIn * 1000))
    )
      return;
    if (
      kind === "password" &&
      !fields.validate(() => ({
        mobile:
          step === "request" && !/^[6-9][0-9]{9}$/.test(mobile) ? msg.mobileRequired : undefined,
        answer: answer.trim() ? undefined : msg.captchaRequired,
      }))
    )
      return;
    if (kind === "password" && Date.now() >= captcha.refreshAt) {
      captcha.refresh();
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const result = await (
        kind === "password" && captchaReady
          ? recoverPassword({ body: { mobile, captcha: { id: captchaReady.id, answer } } })
          : recoverPin()
      ).unwrap();
      setChallenge({ ...result, issuedAt: Date.now() });
      setOtp("");
      setStep("otp");
    } catch (value) {
      showError(value);
      if (kind === "password") captcha.refresh();
    } finally {
      passwordRequest.reset();
      pinRequest.reset();
      clearAnswer();
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (busy || terminal || retryRemaining || !challenge) return;
    if (!fields.validate(() => ({ code: /^\d{6}$/.test(otp) ? undefined : msg.otpRequired })))
      return;
    setBusy(true);
    setError(undefined);
    try {
      const body = { id: challenge.id, code: otp };
      const result = await (
        kind === "password" ? verifyPassword({ body: { ...body, mobile } }) : verifyPin({ body })
      ).unwrap();
      setResetToken(result.resetToken);
      setOtp("");
      setStep("reset");
    } catch (value) {
      showError(value);
    } finally {
      passwordVerification.reset();
      pinVerification.reset();
      setBusy(false);
    }
  }

  async function submitReset(event: FormEvent) {
    event.preventDefault();
    if (busy || terminal || retryRemaining) return;
    const pinPattern = /^\d{6}$/;
    const proofMissing = proofType === "tpin" ? !pinPattern.test(proofValue) : !proofValue.trim();
    if (
      !fields.validate(() => ({
        currentPin:
          kind === "password" && !pinPattern.test(currentPin)
            ? pinType === "tpin"
              ? msg.tpinRequired
              : msg.pinRequired
            : undefined,
        proof: proofMissing ? msg.proofRequired : undefined,
        secret:
          kind === "pin"
            ? pinPattern.test(secret)
              ? undefined
              : msg.pinRequired
            : isValidNewPassword(secret)
              ? undefined
              : msg.newPasswordRequired,
      }))
    )
      return;
    setBusy(true);
    setError(undefined);
    try {
      const proof =
        proofType === "pan"
          ? { type: "pan" as const, value: proofValue }
          : proofType === "dob"
            ? { type: "dob" as const, value: proofValue }
            : { type: "tpin" as const, value: proofValue };
      if (kind === "password" && proof.type !== "tpin")
        await resetPassword({
          body: {
            resetToken,
            secret: { type: pinType, value: currentPin },
            proof,
            newPassword: secret,
          },
        }).unwrap();
      else await resetPin({ body: { resetToken, proof, newPin: secret } }).unwrap();
      setProofValue("");
      setResetToken("");
      setSecret("");
      setCurrentPin("");
      setStep("success");
      if (kind === "pin") await refresh();
    } catch (value) {
      showError(value);
    } finally {
      passwordReset.reset();
      pinReset.reset();
      setBusy(false);
    }
  }

  const captchaFields = (
    <>
      {captchaReady && (
        <Box
          component="img"
          src={captchaReady.image}
          alt={m.captchaImageAlt}
          data-testid="recovery-captcha-image"
          data-captcha-id={captchaReady.id}
          sx={{ height: 52, width: 160, borderRadius: 1, display: "block" }}
        />
      )}
      {captcha.isFetching && <Typography role="status">Loading captcha…</Typography>}
      <Button
        data-testid="recovery-captcha-refresh"
        type="button"
        size="small"
        sx={{ alignSelf: "flex-start" }}
        disabled={captcha.isFetching || busy}
        onClick={captcha.refresh}
      >
        {captcha.isError ? m.reloadQuestion : m.refreshCaptcha}
      </Button>
      <SensitiveInput
        testId="recovery-captcha-input"
        label="Security answer"
        value={answer}
        error={Boolean(answerError)}
        helperText={answerError}
        FormHelperTextProps={{ "aria-live": "polite" }}
        onChange={(event) => {
          const limit = captchaReady?.length ?? 5;
          setAnswer(event.target.value.replace(/\D/g, "").slice(0, limit));
          fields.clearError("answer");
        }}
        inputProps={{
          inputMode: "numeric",
          maxLength: captchaReady?.length ?? 5,
          pattern: "[0-9]*",
        }}
        required
        autoComplete="off"
      />
    </>
  );

  const frame = (
    <AuthFrame
      title={kind === "pin" ? "Recover sign-in PIN" : "Recover password"}
      testId="recovery-page"
    >
      {step !== "success" && !terminal && (
        <FlowStepper steps={stepLabels[kind]} activeStep={stepIndex[step]} />
      )}
      {exhausted && (
        <Button
          data-testid="recovery-start-again"
          variant="contained"
          onClick={() => {
            if (kind === "pin") void logout().catch(() => {});
            else {
              setMobile("");
              setStep("request");
              setError(undefined);
              setRetryUntil(0);
            }
          }}
        >
          Start again
        </Button>
      )}
      {step === "request" && !terminal && (
        <Box
          component="form"
          ref={fields.formRef}
          noValidate
          autoComplete="off"
          data-testid="recovery-request-form"
          onSubmit={(event) => void requestCode(event)}
        >
          <Stack spacing={2} sx={{ maxWidth: formColumnSx.maxWidth }}>
            <Typography>
              {kind === "password"
                ? copy.passwordRecoveryHint
                : "To reset your sign-in PIN after the OTP, you will need your transaction PIN (TPIN), PAN, or date of birth."}
            </Typography>
            {kind === "password" && (
              <>
                <TextField
                  data-testid="recovery-mobile-field"
                  label="Mobile number"
                  value={mobile}
                  error={Boolean(mobileError)}
                  helperText={mobileError}
                  FormHelperTextProps={{ "aria-live": "polite" }}
                  onChange={(event) => {
                    setMobile(event.target.value);
                    fields.clearError("mobile");
                  }}
                  required
                  autoFocus
                  inputProps={{
                    pattern: "[6-9][0-9]{9}",
                    inputMode: "numeric",
                    "data-testid": "recovery-mobile-input",
                  }}
                  autoComplete="off"
                />
                {captchaFields}
              </>
            )}
            <Button
              data-testid="recovery-send-otp"
              type="submit"
              variant="contained"
              disabled={busy || retryRemaining > 0 || (kind === "password" && !captchaReady)}
            >
              {retryLabel("Send OTP", retryRemaining)}
            </Button>
          </Stack>
        </Box>
      )}
      {step === "otp" && !terminal && (
        <>
          <Typography>
            {kind === "password"
              ? "If the mobile number is eligible, an OTP has been sent."
              : "We sent an OTP to your registered mobile number."}
          </Typography>
          <Box
            component="form"
            ref={fields.formRef}
            noValidate
            autoComplete="off"
            data-testid="recovery-otp-form"
            onSubmit={(event) => void verifyCode(event)}
          >
            <Stack spacing={2}>
              <OtpInput
                testId="recovery-otp-input"
                label="OTP"
                value={otp}
                onChange={(value) => {
                  setOtp(value);
                  fields.clearError("code");
                }}
                autoFocus
                readOnly={busy}
                error={otpError}
              />
              <Button
                data-testid="recovery-verify-otp"
                type="submit"
                variant="contained"
                disabled={busy || retryRemaining > 0}
              >
                {retryLabel("Verify OTP", retryRemaining)}
              </Button>
            </Stack>
          </Box>
          {challenge && kind === "password" && (
            <ResendTimer
              {...challenge}
              disabled={busy || retryRemaining > 0}
              onResend={() => {
                setError(undefined);
                setStep("resend");
              }}
            />
          )}
          {challenge && kind === "pin" && (
            <Box
              component="form"
              autoComplete="off"
              data-testid="recovery-resend-otp-form"
              onSubmit={(event) => void requestCode(event)}
            >
              <ResendTimer {...challenge} type="submit" disabled={busy || retryRemaining > 0} />
            </Box>
          )}
        </>
      )}
      {step === "resend" && !terminal && (
        <Box
          component="form"
          ref={fields.formRef}
          noValidate
          autoComplete="off"
          data-testid="recovery-resend-form"
          onSubmit={(event) => void requestCode(event)}
        >
          <Stack spacing={2} sx={{ maxWidth: formColumnSx.maxWidth }}>
            {captchaFields}
            <Button
              data-testid="recovery-resend-submit"
              type="submit"
              variant="contained"
              disabled={busy || retryRemaining > 0 || !captchaReady}
            >
              {retryLabel("Send new OTP", retryRemaining)}
            </Button>
            <Button
              data-testid="recovery-back-to-otp"
              type="button"
              disabled={busy}
              onClick={() => {
                clearAnswer();
                setError(undefined);
                setStep("otp");
              }}
            >
              Back to OTP verification
            </Button>
          </Stack>
        </Box>
      )}
      {step === "reset" && !terminal && (
        <Box
          component="form"
          ref={fields.formRef}
          noValidate
          autoComplete="off"
          data-testid="recovery-reset-form"
          onSubmit={(event) => void submitReset(event)}
        >
          <Stack spacing={2} sx={{ maxWidth: formColumnSx.maxWidth }}>
            {kind === "password" && (
              <>
                <TextField
                  select
                  label={copy.recoveryPinType}
                  value={pinType}
                  disabled={busy}
                  data-testid="recovery-secret-type"
                  onChange={(event) => {
                    setPinType(event.target.value as typeof pinType);
                    setCurrentPin("");
                  }}
                >
                  <MenuItem value="tpin" data-testid="recovery-secret-tpin">
                    {tpinLabel}
                  </MenuItem>
                  <MenuItem value="pin" data-testid="recovery-secret-pin">
                    {copy.webPin}
                  </MenuItem>
                </TextField>
                <PinInput
                  testId="recovery-secret-input"
                  label={pinType === "tpin" ? tpinLabel : copy.webPin}
                  value={currentPin}
                  onChange={(value) => {
                    setCurrentPin(value);
                    fields.clearError("currentPin");
                  }}
                  error={currentPinError}
                  readOnly={busy}
                />
              </>
            )}
            <TextField
              select
              data-testid="recovery-proof-type"
              label={copy.proofType}
              value={proofType}
              onChange={(event) => {
                const type = event.target.value;
                if (type === "pan" || type === "dob" || type === "tpin") {
                  setProofType(type);
                  setProofValue("");
                }
              }}
            >
              {kind === "pin" && (
                <MenuItem value="tpin" data-testid="recovery-proof-tpin">
                  {tpinLabel}
                </MenuItem>
              )}
              <MenuItem value="pan" data-testid="recovery-proof-pan">
                {copy.pan}
              </MenuItem>
              <MenuItem value="dob" data-testid="recovery-proof-dob">
                {copy.dateOfBirth}
              </MenuItem>
            </TextField>
            {proofType === "tpin" ? (
              <PinInput
                testId="recovery-proof-tpin-input"
                label={tpinLabel}
                value={proofValue}
                onChange={(value) => {
                  setProofValue(value);
                  fields.clearError("proof");
                }}
                error={proofError}
                readOnly={busy}
              />
            ) : (
              <TextField
                key={proofType}
                data-testid="recovery-proof-field"
                inputProps={{ "data-testid": "recovery-proof-input" }}
                label={proofType === "pan" ? copy.pan : copy.dateOfBirth}
                type={proofType === "dob" ? "date" : "password"}
                InputLabelProps={proofType === "dob" ? { shrink: true } : undefined}
                value={proofValue}
                error={Boolean(proofError)}
                helperText={proofError}
                FormHelperTextProps={{ "aria-live": "polite" }}
                onChange={(event) => {
                  setProofValue(event.target.value);
                  fields.clearError("proof");
                }}
                autoComplete={proofType === "pan" ? "new-password" : "off"}
                required
              />
            )}
            {kind === "pin" ? (
              <PinInput
                testId="recovery-new-pin-input"
                label="New sign-in PIN"
                value={secret}
                onChange={(value) => {
                  setSecret(value);
                  fields.clearError("secret");
                  if (secretError) setError(undefined);
                }}
                error={secretError}
                helperText={m.weakPinHint}
                readOnly={busy}
              />
            ) : (
              <Stack>
                <SensitiveInput
                  testId="recovery-new-password-input"
                  blockPaste
                  label="New password"
                  value={secret}
                  error={Boolean(secretError)}
                  helperText={secretError}
                  FormHelperTextProps={{ "aria-live": "polite" }}
                  onChange={(event) => {
                    setSecret(event.target.value);
                    fields.clearError("secret");
                    if (weakPassword) setError(undefined);
                  }}
                  required
                  autoComplete="new-password"
                  inputProps={{ minLength: 8, maxLength: 20 }}
                />
                <PasswordStrengthHint testId="recovery-new-password-hint" value={secret} />
              </Stack>
            )}
            <Button
              data-testid="recovery-reset-submit"
              type="submit"
              variant="contained"
              disabled={busy || retryRemaining > 0}
            >
              {retryLabel(kind === "pin" ? "Reset sign-in PIN" : "Reset password", retryRemaining)}
            </Button>
          </Stack>
        </Box>
      )}
      {(terminal || (kind === "password" && step === "reset")) && (
        <Button
          testId="recovery-contact-support"
          component={RouterLink}
          to={legalPages.grievance.path}
        >
          {copy.recoverySupport}
        </Button>
      )}
      {step !== "success" && (
        <Button
          data-testid="recovery-back"
          component={RouterLink}
          sx={{ alignSelf: "flex-start" }}
          to={kind === "pin" ? "/2fa" : "/login"}
        >
          {kind === "pin" ? "Back to verification" : "Back to sign-in"}
        </Button>
      )}
      {step === "success" && (
        <>
          <Alert severity="success" role="status" data-testid="recovery-success">
            Your {kind === "pin" ? "sign-in PIN" : "password"} has been reset. Please sign in again.
          </Alert>
          <Button
            data-testid="recovery-go-to-login"
            component={RouterLink}
            sx={{ alignSelf: "flex-start" }}
            to="/login"
          >
            Go to login
          </Button>
        </>
      )}
    </AuthFrame>
  );
  return kind === "pin" && step !== "success" ? <RequirePending>{frame}</RequirePending> : frame;
}

export function PasswordRecoveryPage() {
  return <RecoveryPage kind="password" />;
}
export function PinRecoveryPage() {
  return <RecoveryPage kind="pin" />;
}
