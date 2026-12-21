import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { useDispatch } from "react-redux";
import { Link } from "react-router-dom";
import type { createApiStore } from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import { Alert, Button, PageHeader, Panel, Stack, useRemainingSeconds } from "@rd/ui";

export const weakPinHint = "Avoid repeated or consecutive digits such as 111111 or 123456.";
export const confirmationError = "Enter the same code in both fields.";

const messages: Partial<Record<string, string>> = {
  PIN_INVALID: "The current PIN is incorrect.",
  PIN_LOCKED:
    "Your PIN is locked. Contact support to unlock it. Sign out and use SMS OTP to sign in.",
  OTP_INVALID: "The OTP is incorrect.",
  OTP_EXPIRED: "This OTP has expired. Request a new code when available.",
  OTP_LIMIT_REACHED:
    "The OTP limit for this verification has been reached. Start again when available.",
  TPIN_LOCKED: "Your TPIN is locked. Contact support to unlock it.",
  TPIN_SETUP_REQUIRED: "Set up your TPIN before changing it.",
  INVALID_CREDENTIALS:
    "The current password is incorrect or your account is locked. Wrong attempts count towards a temporary login lock.",
  ACCOUNT_LOCKED: "Your account is temporarily locked. Try again after it unlocks.",
  RATE_LIMITED: "Too many attempts.",
};
function getFeedback(error: unknown) {
  const problem = (error as { data?: { code?: unknown; attemptsLeft?: unknown } } | null)?.data;
  const code = typeof problem?.code === "string" ? problem.code : undefined;
  const attempts = typeof problem?.attemptsLeft === "number" ? problem.attemptsLeft : undefined;
  const { message, retryAfter } = describeApiError(error);
  return {
    code,
    attempts,
    message: (code && Object.hasOwn(messages, code) ? messages[code] : undefined) ?? message,
    retryUntil: retryAfter ? Date.now() + retryAfter * 1000 : 0,
  };
}
type Feedback = ReturnType<typeof getFeedback>;
type CredentialTask = {
  dispatch: ReturnType<typeof createApiStore>["dispatch"];
  run(task: () => Promise<void>, onError?: (feedback: Feedback) => void): Promise<void>;
  busy: boolean;
  feedback?: Feedback;
  remaining: number;
  clearFeedback(): void;
};

export function useCredentialTask(): CredentialTask {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const remaining = useRemainingSeconds(feedback?.retryUntil ?? 0);

  async function run(task: () => Promise<void>, onError?: (feedback: Feedback) => void) {
    if (inFlight.current || remaining) return;
    inFlight.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      await task();
    } catch (error) {
      const failure = getFeedback(error);
      setFeedback(failure);
      onError?.(failure);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return { dispatch, run, busy, feedback, remaining, clearFeedback: () => setFeedback(undefined) };
}

export const credentialFields = {
  display: "grid",
  gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
  alignItems: "start",
  gap: 2,
};

export function CredentialFrame({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <Stack spacing={3}>
      <PageHeader title={title} />
      <Panel title="Security">
        <Stack spacing={2}>{children}</Stack>
      </Panel>
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <Button component={Link} to="/profile" sx={{ alignSelf: "flex-start" }}>
        Back to profile
      </Button>
    </Stack>
  );
}

export function CredentialError({
  feedback,
  remaining,
  children,
}: PropsWithChildren<{ feedback?: Feedback; remaining: number }>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (feedback) ref.current?.focus();
  }, [feedback]);
  if (!feedback) return null;
  const { message, attempts } = feedback;
  return (
    <Alert severity="error" variant="outlined" tabIndex={-1} ref={ref}>
      {message}
      {attempts !== undefined && ` ${attempts} ${attempts === 1 ? "attempt" : "attempts"} left.`}
      {remaining > 0 && (
        <span role="timer">
          {` Try again in ${remaining} ${remaining === 1 ? "second" : "seconds"}.`}
        </span>
      )}
      {children && (
        <Stack alignItems="flex-start" sx={{ mt: 0.5 }}>
          {children}
        </Stack>
      )}
    </Alert>
  );
}

export function CredentialSuccess({ children }: PropsWithChildren) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Alert severity="success" role="status" tabIndex={-1} ref={ref}>
      {children}
    </Alert>
  );
}
