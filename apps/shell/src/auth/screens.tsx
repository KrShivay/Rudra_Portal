import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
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
import { TextField } from "@mui/material";
import {
  clearUnauthorizedReason,
  getUnauthorizedReason,
  useLoginMutation,
  useIssueFactorOtpMutation,
  type IssueFactorOtpApiResponse,
  useVerifyFactorOtpMutation,
  useVerifyFactorPinMutation,
  useSetupPinMutation,
  useChangePasswordMutation,
  useSetupTpinMutation,
} from "@rd/api-client";
import {
  isInlineApiError,
  RequireActive,
  useLanguage,
  useSession,
  useSessionActions,
  type SetupItem,
} from "@rd/platform";
import { shellMessages } from "../messages";
import {
  authFeedback,
  fieldMessage,
  isPinPolicyError,
  messageWithAttempts,
  problemCode,
  retryLabel,
} from "./feedback";
import { credentialMessages, messages as m, signInMessages } from "./messages";
import { AuthFrame } from "./AuthFrame";
import { SupportFooter } from "../support/SupportFooter";
import { useLoginCaptcha } from "./useLoginCaptcha";

export function LoginPage() {
  const session = useSession();
  const { refresh } = useSessionActions();
  const [login, loginState] = useLoginMutation();
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [answer, setAnswer] = useState("");
  const clearAnswer = useCallback(() => setAnswer(""), []);
  const {
    data: captcha,
    isError: captchaFailed,
    refresh: refreshCaptcha,
    refreshAt,
    isFetching,
  } = useLoginCaptcha(clearAnswer, true, loginState.isLoading);
  const { language } = useLanguage();
  const msg = shellMessages[language];
  const copy = signInMessages[language];
  const notices = {
    expired: copy.expired,
    logged_out: copy.loggedOut,
    otp_limit: copy.otpLimit,
    pending_timeout: copy.pendingTimeout,
  };
  const { formRef, errorFor, helperFor, validate, clearError, clearAll } = useFieldErrors<
    "mobile" | "password" | "answer"
  >();
  const [error, setError] = useState<unknown>();
  const [retryUntil, setRetryUntil] = useState(0);
  const credentialId = useId();
  const retryRemaining = useRemainingSeconds(retryUntil);
  const captchaReady = !captchaFailed && !isFetching ? captcha : undefined;
  const feedback = error === undefined ? undefined : authFeedback(error);
  const mobileError = helperFor("mobile") ?? fieldMessage(error, "mobile");
  const passwordError =
    helperFor("password") ??
    fieldMessage(error, "password") ??
    (feedback?.code === "TEMPORARY_PASSWORD_EXPIRED" ? feedback.message : undefined);
  const answerError =
    helperFor("answer") ??
    fieldMessage(error, "answer") ??
    fieldMessage(error, "captcha.answer") ??
    fieldMessage(error, "captcha") ??
    (feedback?.code === "CAPTCHA_INVALID" ? messageWithAttempts(feedback) : undefined);
  const credentialsError =
    feedback?.code === "INVALID_CREDENTIALS" && !mobileError && !passwordError
      ? messageWithAttempts(feedback)
      : undefined;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!captchaReady || loginState.isLoading || retryRemaining) return;
    if (Date.now() >= refreshAt) {
      refreshCaptcha();
      return;
    }
    const ok = validate(() => ({
      mobile: /^\d{10}$/.test(mobile.trim()) ? undefined : msg.mobileRequired,
      password: password ? undefined : msg.passwordRequired,
      answer: answer.trim() ? undefined : msg.captchaRequired,
    }));
    if (!ok) return;
    setError(undefined);
    try {
      await login({
        body: { mobile, password, captcha: { id: captchaReady.id, answer } },
      }).unwrap();
      clearUnauthorizedReason();
      setPassword("");
      await refresh();
    } catch (e) {
      if (problemCode(e) === "TWO_FACTOR_REQUIRED") {
        setPassword("");
        await refresh();
        return;
      }
      if (isInlineApiError(e)) setError(e);
      setRetryUntil(authFeedback(e).retryUntil);
      refreshCaptcha();
    }
  }
  return (
    <AuthFrame title={copy.login} description={copy.description} testId="signin-page">
      {session.status === "anonymous" && session.notice && (
        <Alert
          severity={session.notice === "logged_out" ? "success" : "info"}
          role="status"
          data-testid="signin-notice"
        >
          {session.notice === "expired" && getUnauthorizedReason() === "SESSION_REPLACED"
            ? copy.sessionReplaced
            : notices[session.notice]}
        </Alert>
      )}
      <Box
        ref={formRef}
        component="form"
        noValidate
        autoComplete="off"
        data-testid="signin-form"
        onSubmit={(e: FormEvent) => void submit(e)}
      >
        <Stack spacing={2} sx={{ maxWidth: formColumnSx.maxWidth }}>
          <TextField
            data-testid="signin-mobile-field"
            label={copy.mobile}
            name={`${credentialId}-1`}
            value={mobile}
            error={errorFor("mobile") || Boolean(mobileError)}
            helperText={mobileError}
            FormHelperTextProps={{ "aria-live": "polite" }}
            onChange={(e) => {
              setMobile(e.target.value);
              clearError("mobile");
            }}
            required
            autoComplete="off"
            inputProps={{ inputMode: "numeric", "data-testid": "signin-mobile-input" }}
          />
          <SensitiveInput
            testId="signin-password-input"
            blockPaste
            label={copy.password}
            showLabel={copy.showPassword}
            hideLabel={copy.hidePassword}
            name={`${credentialId}-2`}
            value={password}
            error={errorFor("password") || Boolean(passwordError)}
            helperText={passwordError}
            FormHelperTextProps={{ "aria-live": "polite" }}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError("password");
            }}
            required
            autoComplete="new-password"
          />
          {credentialsError && (
            <Typography
              variant="body2"
              color="error.main"
              role="alert"
              data-testid="signin-credentials-error"
            >
              {credentialsError}
            </Typography>
          )}
          <Stack
            direction="row"
            useFlexGap
            flexWrap="wrap"
            spacing={1}
            alignItems="center"
            justifyContent="space-between"
            sx={{ px: 2, py: 0.5, borderRadius: 1, bgcolor: "background.default" }}
          >
            {captchaReady && (
              <Box
                component="img"
                src={captchaReady.image}
                alt={copy.captchaImageAlt}
                data-testid="login-captcha-image"
                data-captcha-id={captchaReady.id}
                sx={{ height: 52, width: 160, borderRadius: 1, display: "block" }}
              />
            )}
            <Button
              data-testid="login-captcha-refresh"
              size="small"
              type="button"
              onClick={refreshCaptcha}
              disabled={isFetching || loginState.isLoading}
            >
              {captchaFailed ? copy.reloadQuestion : copy.refreshCaptcha}
            </Button>
          </Stack>
          <TextField
            data-testid="signin-captcha-field"
            label={copy.captcha}
            value={answer}
            error={errorFor("answer") || Boolean(answerError)}
            helperText={answerError}
            FormHelperTextProps={{ "aria-live": "polite" }}
            onChange={(e) => {
              const limit = captchaReady?.length ?? 5;
              setAnswer(e.target.value.replace(/\D/g, "").slice(0, limit));
              clearError("answer");
              clearAll();
            }}
            required
            autoComplete="off"
            inputProps={{
              "data-testid": "signin-captcha-input",
              inputMode: "numeric",
              maxLength: captchaReady?.length ?? 5,
              pattern: "[0-9]*",
            }}
          />
          <Button
            data-testid="signin-submit"
            type="submit"
            variant="contained"
            disabled={!captchaReady || loginState.isLoading || retryRemaining > 0}
          >
            {retryLabel(copy.login, retryRemaining)}
          </Button>
          <Button
            data-testid="signin-forgot-password"
            component={Link}
            sx={{ alignSelf: "center" }}
            to="/recover/password"
          >
            {copy.forgotPassword}
          </Button>
        </Stack>
      </Box>
      <SupportFooter />
    </AuthFrame>
  );
}

type Factor = "otp" | "pin";
type FactorChallenge = IssueFactorOtpApiResponse & { issuedAt: number };
const otpExpired = "This code has expired.";

export function FactorPage() {
  const { language } = useLanguage();
  const session = useSession();
  const { refresh, logout } = useSessionActions();
  const location = useLocation();
  const navigate = useNavigate();
  // A reload of this route should keep the last issued challenge and its send budget.
  const savedChallenge = (location.state as { factorOtp?: FactorChallenge } | null)?.factorOtp;
  const [issue] = useIssueFactorOtpMutation();
  const [verifyOtp] = useVerifyFactorOtpMutation();
  const [verifyPin] = useVerifyFactorPinMutation();
  const [chosen, setChosen] = useState<Factor>();
  const [challenge, setChallenge] = useState(savedChallenge);
  const [issueStatus, setIssueStatus] = useState<"idle" | "sending" | "failed">("idle");
  const issuing = issueStatus === "sending";
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [pinLocked, setPinLocked] = useState(false);
  const [invalidChallenge, setInvalidChallenge] = useState(false);
  const [serverExpired, setServerExpired] = useState<string>();
  const [attemptedExpired, setAttemptedExpired] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const started = useRef(Boolean(savedChallenge));
  const methods = session.status === "pending_2fa" ? session.methods : [];
  const usableMethods = methods.filter((option) => option !== "pin" || !pinLocked);
  // With one offered factor, the agent can proceed directly.
  const method = chosen ?? (usableMethods.length === 1 ? usableMethods[0] : undefined);
  const expiresAt = challenge ? challenge.issuedAt + challenge.expiresIn * 1000 : 0;
  const expiry = useRemainingSeconds(expiresAt);
  const expired = Boolean(serverExpired || (challenge && !expiry));
  const canResend = challenge
    ? challenge.sendsLeft > 0 && challenge.resendIn !== null
    : issueStatus === "failed";
  const expiredMessage = canResend ? `${otpExpired} Tap Resend OTP to get a new one.` : otpExpired;
  const retryRemaining = useRemainingSeconds(retryUntil);

  const handle = useCallback(
    (error: unknown, verifying = false) => {
      const next = authFeedback(error);
      if (next.code === "OTP_LIMIT_REACHED") {
        void refresh("otp_limit");
        return;
      }
      if (next.code === "OTP_EXPIRED" && verifying) {
        setServerExpired(fieldMessage(error, "code") ?? next.message);
        return;
      }
      if (verifying && isInlineApiError(error)) {
        setCodeError(fieldMessage(error, "code") ?? messageWithAttempts(next));
      }
      if (next.retryUntil) setRetryUntil(next.retryUntil);
      if (next.code === "PIN_LOCKED") setPinLocked(true);
      if (next.code === "OTP_INVALID" && next.attemptsLeft === 0) setInvalidChallenge(true);
    },
    [refresh],
  );

  const sendCode = useCallback(async () => {
    setIssueStatus("sending");
    setCodeError(undefined);
    try {
      const next = { ...(await issue().unwrap()), issuedAt: Date.now() };
      setChallenge(next);
      setInvalidChallenge(false);
      setServerExpired(undefined);
      setAttemptedExpired(false);
      setIssueStatus("idle");
    } catch (error) {
      handle(error);
      setIssueStatus("failed");
    }
  }, [issue, handle]);

  useEffect(() => {
    if (challenge && challenge.id !== savedChallenge?.id)
      void navigate(".", { replace: true, state: { factorOtp: challenge } });
  }, [challenge, navigate, savedChallenge?.id]);

  useEffect(() => {
    if (method !== "otp" || started.current) return;
    started.current = true;
    void sendCode();
  }, [method, sendCode]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (method === "otp" && challenge && (expired || Date.now() >= expiresAt)) {
      setAttemptedExpired(true);
      return;
    }
    if (
      busy ||
      retryRemaining ||
      (method === "otp" && (!challenge || invalidChallenge || issuing)) ||
      (method === "pin" && pinLocked)
    )
      return;
    setBusy(true);
    setCodeError(undefined);
    try {
      if (method === "otp" && challenge)
        await verifyOtp({ body: { id: challenge.id, code } }).unwrap();
      if (method === "pin") await verifyPin({ body: { code } }).unwrap();
      setCode("");
      await refresh();
    } catch (error) {
      handle(error, true);
    } finally {
      setBusy(false);
    }
  }

  function select(option?: Factor) {
    setChosen(option);
    setCode("");
    setCodeError(undefined);
  }

  if (!method)
    return (
      <AuthFrame title={m.chooseTitle} testId="factor-choose-page">
        <Typography>{m.chooseMethod}</Typography>
        <Stack spacing={2}>
          {usableMethods.map((option) => (
            <Button
              key={option}
              data-testid={`factor-choose-${option}`}
              variant="contained"
              onClick={() => select(option)}
            >
              {option === "otp" ? m.useOtp : m.usePin}
            </Button>
          ))}
        </Stack>
      </AuthFrame>
    );

  const blocked = busy || issuing || retryRemaining > 0;
  return (
    <AuthFrame title={m[method]} testId={method === "otp" ? "otp-page" : "pin-page"}>
      <Box
        component="form"
        autoComplete="off"
        data-testid={method === "otp" ? "otp-form" : "pin-form"}
        onSubmit={(e: FormEvent) => void submit(e)}
        onKeyDown={(event) => {
          // A disabled submit button prevents the browser's implicit Enter submission.
          if (
            method === "otp" &&
            challenge &&
            (expired || Date.now() >= expiresAt) &&
            event.key === "Enter" &&
            event.target instanceof HTMLInputElement &&
            code
          ) {
            event.preventDefault();
            setAttemptedExpired(true);
          }
        }}
      >
        <Stack spacing={2}>
          {method === "otp" ? (
            <OtpInput
              testId="otp-input"
              label={m.otpCode}
              value={code}
              onChange={setCode}
              autoFocus
              readOnly={busy}
              error={
                serverExpired ??
                (attemptedExpired ? expiredMessage : expired ? undefined : codeError)
              }
              helperText={expired ? otpExpired : undefined}
            />
          ) : (
            <PinInput
              testId="pin-input"
              label={m.pinCode}
              value={code}
              onChange={setCode}
              autoFocus
              readOnly={busy || pinLocked}
              error={codeError}
            />
          )}
          <Button
            data-testid={method === "otp" ? "otp-submit" : "pin-submit"}
            type="submit"
            variant="contained"
            disabled={
              blocked ||
              (method === "otp" && (!challenge || expired || invalidChallenge)) ||
              (method === "pin" && pinLocked)
            }
          >
            {retryLabel(m.verify, retryRemaining)}
          </Button>
          {method === "otp" && (challenge || issueStatus === "failed") && (
            <ResendTimer
              issuedAt={challenge?.issuedAt}
              resendIn={challenge && !(expired && canResend) ? challenge.resendIn : 0}
              sendsLeft={challenge?.sendsLeft ?? 1}
              onResend={() => {
                setCode("");
                void sendCode();
              }}
              disabled={blocked}
            />
          )}
          {(usableMethods.length > 1 ||
            (pinLocked && method === "pin" && usableMethods.includes("otp"))) && (
            <Button
              data-testid="factor-change-method"
              type="button"
              onClick={() => select(pinLocked ? "otp" : undefined)}
              disabled={busy || issuing}
            >
              {pinLocked ? m.useOtp : m.changeMethod}
            </Button>
          )}
        </Stack>
      </Box>
      {method === "pin" && (
        <Button data-testid="pin-forgot" component={Link} to="/recover/pin">
          {m.forgotPin}
        </Button>
      )}
      {method === "otp" &&
        challenge &&
        !canResend &&
        (expired || invalidChallenge) &&
        usableMethods.length === 1 && (
          <Button
            data-testid="factor-sign-in-again"
            disabled={busy}
            onClick={() => void logout().catch(() => {})}
          >
            {signInMessages[language].signInAgain}
          </Button>
        )}
    </AuthFrame>
  );
}

const setupOrder = ["password_change", "pin_setup", "tpin_setup"] as const;

export function SetupPage() {
  const session = useSession();
  const [plan, setPlan] = useState<SetupItem[]>();
  const required = session.status === "active" ? session.required : undefined;
  useEffect(() => {
    if (!plan && required?.length) setPlan(setupOrder.filter((step) => required.includes(step)));
  }, [plan, required]);
  const steps = plan ?? setupOrder.filter((step) => required?.includes(step));
  const next = setupOrder.find((step) => required?.includes(step));
  return (
    <RequireActive>
      {next ? <SetupStep key={next} next={next} steps={steps} /> : <Navigate to="/" replace />}
    </RequireActive>
  );
}

function SetupStep({ next, steps }: { next: SetupItem; steps: SetupItem[] }) {
  const { language } = useLanguage();
  const copy = credentialMessages[language];
  const { refresh, logout } = useSessionActions();
  const [changePassword, passwordChangeState] = useChangePasswordMutation();
  const [setupPin] = useSetupPinMutation();
  const [setupTpin] = useSetupTpinMutation();
  const [currentPassword, setCurrentPassword] = useState("");
  const [value, setValue] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<unknown>();
  const [retryUntil, setRetryUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const password = next === "password_change";
  const pin = next === "pin_setup";
  const title = password ? m.setup : pin ? m.setPin : m.setTpin;
  const mismatch = confirmation.length === 6 && value !== confirmation;
  const retryRemaining = useRemainingSeconds(retryUntil);
  const feedback = error === undefined ? undefined : authFeedback(error);
  const weakPassword = password && feedback?.code === "WEAK_PASSWORD";
  const [ruleFailed, setRuleFailed] = useState(false);
  const fieldError =
    (ruleFailed ? shellMessages[language].newPasswordRequired : undefined) ??
    fieldMessage(error, password ? "newPassword" : pin ? "pin" : "tpin") ??
    (weakPassword || isPinPolicyError(feedback?.code) ? feedback?.message : undefined);
  const currentPasswordError =
    fieldMessage(error, "currentPassword") ??
    (feedback?.code === "INVALID_CREDENTIALS" ? messageWithAttempts(feedback) : undefined);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || retryRemaining || (!password && (value.length !== 6 || value !== confirmation)))
      return;
    if (password && !isValidNewPassword(value)) {
      setRuleFailed(true);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (password)
        await changePassword({ body: { currentPassword, newPassword: value } }).unwrap();
      else if (pin) await setupPin({ body: { pin: value } }).unwrap();
      else await setupTpin({ body: { tpin: value } }).unwrap();
      setValue("");
      setConfirmation("");
      setCurrentPassword("");
      await refresh();
    } catch (error) {
      if (isInlineApiError(error)) setError(error);
      setRetryUntil(authFeedback(error).retryUntil);
    } finally {
      passwordChangeState.reset();
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title={title}
      description={password ? undefined : pin ? m.pinHelp : m.tpinHelp}
      testId="setup-page"
    >
      <FlowStepper
        steps={steps.map((step) => copy.setupLabels[step])}
        activeStep={steps.indexOf(next)}
      />
      <Box
        component="form"
        autoComplete="off"
        data-testid="setup-form"
        onSubmit={(e: FormEvent) => void submit(e)}
      >
        <Stack spacing={2} sx={{ maxWidth: formColumnSx.maxWidth }}>
          {password ? (
            <>
              <SensitiveInput
                testId="setup-current-password-input"
                blockPaste
                label={m.currentPassword}
                autoComplete="new-password"
                value={currentPassword}
                error={Boolean(currentPasswordError)}
                helperText={currentPasswordError}
                FormHelperTextProps={{ "aria-live": "polite" }}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoFocus
                required
                inputProps={{ maxLength: 1024 }}
              />
              <Stack>
                <SensitiveInput
                  testId="setup-new-password-input"
                  blockPaste
                  label={m.newPassword}
                  autoComplete="new-password"
                  value={value}
                  error={Boolean(fieldError)}
                  helperText={fieldError}
                  FormHelperTextProps={{ "aria-live": "polite" }}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setRuleFailed(false);
                    if (weakPassword) setError(undefined);
                  }}
                  required
                  inputProps={{ minLength: 8, maxLength: 20 }}
                />
                <PasswordStrengthHint testId="setup-new-password-hint" value={value} />
              </Stack>
            </>
          ) : (
            <>
              <PinInput
                testId={pin ? "setup-new-pin-input" : "setup-new-tpin-input"}
                label={pin ? m.newPin : m.newTpin}
                value={value}
                onChange={(nextValue) => {
                  setValue(nextValue);
                  if (fieldError) setError(undefined);
                }}
                error={fieldError}
                helperText={m.weakPinHint}
                autoFocus
                readOnly={busy}
              />
              <PinInput
                testId={pin ? "setup-confirm-pin-input" : "setup-confirm-tpin-input"}
                label={pin ? copy.confirmPin : copy.confirmTpin}
                value={confirmation}
                onChange={setConfirmation}
                error={mismatch ? shellMessages[language].codeMismatch : undefined}
                readOnly={busy}
              />
            </>
          )}
          <Button
            data-testid="setup-submit"
            type="submit"
            variant="contained"
            disabled={
              busy ||
              retryRemaining > 0 ||
              (!password && (value.length !== 6 || value !== confirmation))
            }
          >
            {retryLabel(password ? m.passwordChange : title, retryRemaining)}
          </Button>
        </Stack>
      </Box>
      {password && (
        <Button data-testid="setup-logout" onClick={() => void logout().catch(() => {})}>
          {m.logout}
        </Button>
      )}
    </AuthFrame>
  );
}
