import { useState, type FormEvent, type ReactNode } from "react";
import {
  formatDateTime,
  Alert,
  Button,
  Dialog,
  Stack,
  StatusBadge,
  Typography,
  useToast,
} from "@rd/ui";
import { DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { describeError, messages as m } from "./messages";
import { isApiErrorObject, isInlineApiError } from "./outcome";

const twoColumnGrid = {
  display: "grid",
  gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
  gap: 2,
};

export const formatIstDateTime = formatDateTime;

export function toLocalDateInput(value: string, length: number) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, length);
}

export function decodeBase64Blob(encoded: string, type: string) {
  const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type });
}

export const field = (data: FormData, name: string) => String(data.get(name) ?? "");

export function useSubmission() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof describeError>>();
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (cause) {
      if (!isApiErrorObject(cause) || isInlineApiError(cause)) {
        setError(describeError(cause));
      }
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function ActionDialog({
  testId,
  title,
  children,
  close,
  submit,
  label = m.save,
  validate = true,
  twoColumns = false,
  destructive = false,
}: {
  testId?: string;
  title: string;
  children?: (fields: string[]) => ReactNode;
  close: () => void;
  submit: (data: FormData) => Promise<void>;
  label?: string;
  validate?: boolean;
  twoColumns?: boolean;
  destructive?: boolean;
}) {
  const { busy, error, run } = useSubmission();
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => submit(data));
  }
  return (
    <Dialog
      open
      testId={testId}
      onClose={busy ? undefined : close}
      fullWidth
      maxWidth="sm"
      aria-labelledby="action-title"
    >
      <form autoComplete="off" onSubmit={handleSubmit} noValidate={!validate}>
        <DialogTitle id="action-title">{title}</DialogTitle>
        {(children || error) && (
          <DialogContent>
            <Stack
              spacing={twoColumns ? 0 : 2}
              sx={{
                pt: 1,
                ...(twoColumns && { ...twoColumnGrid, alignItems: "start" }),
              }}
            >
              {error && (
                <Alert
                  severity="error"
                  data-testid={testId && `${testId}-error`}
                  sx={{ gridColumn: "1 / -1" }}
                >
                  {error.text}
                </Alert>
              )}
              {children?.(error?.fields ?? [])}
            </Stack>
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
          <Button
            variant="outlined"
            testId={testId && `${testId}-cancel`}
            onClick={close}
            disabled={busy}
          >
            {m.cancel}
          </Button>
          <Button
            type="submit"
            variant="contained"
            testId={testId && `${testId}-submit`}
            color={destructive ? "error" : "primary"}
            disabled={busy}
          >
            {label}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function TemporaryPasswordExpiry({ expiresAt }: { expiresAt: string }) {
  const expiry = new Date(expiresAt);
  return (
    <Stack
      component="span"
      direction="row"
      useFlexGap
      flexWrap="wrap"
      spacing={0.5}
      alignItems="center"
    >
      <time dateTime={expiresAt}>{formatDateTime(expiresAt)}</time>
      {expiry.getTime() <= Date.now() && <StatusBadge status="failed" label={m.expired} />}
    </Stack>
  );
}

export function TemporaryPassword({ password, close }: { password: string; close: () => void }) {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      toast.notify({ severity: "success", message: m.copied });
    } catch {
      toast.notify({ severity: "error", message: m.copyError });
    }
  }
  return (
    <Dialog
      open
      testId="admin-temp-password-dialog"
      onClose={close}
      fullWidth
      maxWidth="sm"
      aria-labelledby="temporary-title"
    >
      <DialogTitle id="temporary-title">{m.tempPassword}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Alert severity="warning">{m.tempWarning}</Alert>
          <Typography
            component="code"
            data-testid="admin-temp-password-value"
            sx={{ overflowWrap: "anywhere", userSelect: "all" }}
          >
            {password}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
        <Button testId="admin-temp-password-copy" onClick={() => void copy()}>
          {m.copy}
        </Button>
        <Button testId="admin-temp-password-close" onClick={close} autoFocus>
          {m.close}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function QueryError({
  error,
  retry,
  testId,
}: {
  error: unknown;
  retry: () => void;
  testId?: string;
}) {
  return (
    <Alert
      severity="error"
      data-testid={testId}
      action={
        <Button testId={testId && `${testId}-retry`} onClick={retry}>
          {m.retry}
        </Button>
      }
    >
      {describeError(error).text}
    </Alert>
  );
}
