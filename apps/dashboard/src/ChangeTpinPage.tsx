import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  changeCredential,
  useIssueTpinChangeOtpMutation,
  type IssueTpinChangeOtpApiResponse,
} from "@rd/api-client";
import { useLanguage, useSession, useSessionActions } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  FlowStepper,
  OtpInput,
  PinInput,
  ResendTimer,
  Stack,
  Typography,
  useFieldErrors,
  useRemainingSeconds,
} from "@rd/ui";
import {
  CredentialError,
  credentialFields,
  CredentialFrame,
  CredentialSuccess,
  useCredentialTask,
  weakPinHint,
} from "./credential-change";
import { formatDateTime } from "./ist";
import { dashboardMessages } from "./messages";

const steps = ["Send OTP", "Verify and change TPIN", "Done"] as const;
type Challenge = IssueTpinChangeOtpApiResponse & { issuedAt: number };

export function Component() {
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const { refresh } = useSessionActions();
  const session = useSession();
  const { dispatch, run, busy, feedback, remaining, clearFeedback } = useCredentialTask();
  const [issueOtp] = useIssueTpinChangeOtpMutation();
  const [challenge, setChallenge] = useState<Challenge>();
  const [otp, setOtp] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [used, setUsed] = useState(false);
  const [done, setDone] = useState(false);
  const fields = useFieldErrors<"otp" | "next" | "confirmation">();
  const otpInput = useRef<HTMLInputElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  const expiry = useRemainingSeconds(
    challenge ? challenge.issuedAt + challenge.expiresIn * 1000 : 0,
  );
  const activeStep = done ? 2 : challenge ? 1 : 0;
  const locked = feedback?.code === "TPIN_LOCKED";
  const setup = feedback?.code === "TPIN_SETUP_REQUIRED" || feedback?.code === "SETUP_REQUIRED";
  const exhausted =
    feedback?.code === "OTP_LIMIT_REACHED" ||
    Boolean(challenge && (used || !expiry) && challenge.sendsLeft === 0);
  const blocked = busy || remaining > 0 || locked || setup;
  const until = session.status === "active" ? session.moneyBlockedUntil : null;

  useEffect(() => {
    if (challenge) otpInput.current?.focus();
    else sendButton.current?.focus();
  }, [challenge]);

  function send() {
    if (blocked || exhausted) return;
    void run(async () => {
      const result = await issueOtp().unwrap();
      setOtp("");
      setUsed(false);
      setChallenge({ ...result, issuedAt: Date.now() });
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!challenge || blocked || exhausted || used || !expiry) return;
    const ok = fields.validate(() => ({
      otp: otp.length === 6 ? undefined : msg.otpRequired,
      next: next.length === 6 ? undefined : msg.tpinRequired,
      confirmation:
        confirmation.length === 6 && confirmation === next ? undefined : msg.codeMismatch,
    }));
    if (!ok) return;
    void run(
      async () => {
        const request = dispatch(
          changeCredential("changeTpin", {
            id: challenge.id,
            code: otp,
            newTpin: next,
          }),
        );
        setOtp("");
        setNext("");
        setConfirmation("");
        await request;
        await refresh(undefined, { background: true });
        setDone(true);
      },
      ({ code, attempts }) => {
        // The server consumes a correct OTP before checking the new TPIN.
        if (
          code === "PIN_TOO_WEAK" ||
          code === "TPIN_SAME_AS_PIN" ||
          code === "OTP_EXPIRED" ||
          (code === "OTP_INVALID" && attempts === 0)
        )
          setUsed(true);
      },
    );
  }

  function restart() {
    clearFeedback();
    setChallenge(undefined);
    setOtp("");
    setNext("");
    setConfirmation("");
    setUsed(false);
    if (!challenge) sendButton.current?.focus();
  }

  return (
    <CredentialFrame title="Change TPIN">
      <FlowStepper steps={steps} activeStep={activeStep} />
      <CredentialError feedback={feedback} remaining={remaining}>
        {setup && ( // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
          <Button href="/setup">Go to setup</Button>
        )}
      </CredentialError>
      {done ? (
        <>
          <CredentialSuccess>Your TPIN has been changed.</CredentialSuccess>
          {until && (
            <Alert severity="warning" variant="outlined">
              Money transactions are paused until {formatDateTime(until)}.
            </Alert>
          )}
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button component={Link} to="/dashboard" sx={{ alignSelf: "flex-start" }}>
            Go to dashboard
          </Button>
        </>
      ) : challenge ? (
        <Stack
          ref={fields.formRef}
          component="form"
          autoComplete="off"
          noValidate
          onSubmit={submit}
          spacing={1.5}
        >
          <Typography variant="body2">
            Enter the OTP sent to your registered mobile and choose a new TPIN.
          </Typography>
          {(!expiry || used) && !exhausted && (
            <Typography variant="body2" role="status">
              {expiry
                ? "Request a new OTP to continue."
                : "This OTP has expired. Request a new code."}
            </Typography>
          )}
          <Box sx={{ width: "100%", maxWidth: 420 }}>
            <OtpInput
              testId="profile-tpin-otp"
              label="OTP"
              value={otp}
              onChange={(value) => {
                setOtp(value);
                fields.clearError("otp");
              }}
              error={fields.helperFor("otp")}
              inputRef={otpInput}
              readOnly={blocked || exhausted || used || !expiry}
            />
          </Box>
          <Stack alignItems="flex-start">
            <ResendTimer {...challenge} disabled={blocked || exhausted} onResend={send} />
          </Stack>
          <Box sx={{ ...credentialFields, "& > *": { width: "100%", maxWidth: 420 } }}>
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <PinInput
              testId="profile-tpin-next"
              label="New TPIN"
              value={next}
              onChange={(value) => {
                setNext(value);
                fields.clearError("next");
              }}
              error={fields.helperFor("next")}
              readOnly={blocked || exhausted}
              helperText={weakPinHint + " Your TPIN must differ from your PIN."}
            />
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <PinInput
              testId="profile-tpin-confirm"
              label="Confirm TPIN"
              value={confirmation}
              onChange={(value) => {
                setConfirmation(value);
                fields.clearError("confirmation");
              }}
              readOnly={blocked || exhausted}
              error={fields.helperFor("confirmation")}
            />
          </Box>
          {exhausted ? (
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button
              type="button"
              variant="outlined"
              onClick={restart}
              disabled={busy || remaining > 0}
              sx={{ alignSelf: { md: "flex-start" } }}
            >
              Start again
            </Button>
          ) : (
            <Button
              data-testid="profile-tpin-submit"
              type="submit"
              variant="contained"
              disabled={blocked || used || !expiry}
              sx={{ alignSelf: { md: "flex-start" } }}
            >
              Change TPIN
            </Button>
          )}
        </Stack>
      ) : (
        <>
          <Typography variant="body2">
            Send an OTP to your registered mobile to confirm this change.
          </Typography>
          {exhausted ? (
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button
              type="button"
              variant="outlined"
              onClick={restart}
              disabled={busy || remaining > 0}
              sx={{ alignSelf: { md: "flex-start" } }}
            >
              Start again
            </Button>
          ) : (
            <Button
              data-testid="profile-tpin-send-otp"
              ref={sendButton}
              variant="contained"
              onClick={send}
              disabled={blocked}
              sx={{ alignSelf: { md: "flex-start" } }}
            >
              Send OTP
            </Button>
          )}
        </>
      )}
    </CredentialFrame>
  );
}
