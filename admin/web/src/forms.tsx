import { useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, Dialog, Stack, StatusBadge, Typography } from "@rd/ui";
import { DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { describeError, messages as m } from "./messages";

const twoColumnGrid = {
  display: "grid",
  gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
  gap: 2,
};

const istDateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export const formatIstDateTime = (value: string) => istDateTime.format(new Date(value));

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
      setError(describeError(cause));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function ActionDialog({
  title,
  children,
  close,
  submit,
  label = m.save,
  validate = true,
  twoColumns = false,
}: {
  title: string;
  children?: (fields: string[]) => ReactNode;
  close: () => void;
  submit: (data: FormData) => Promise<void>;
  label?: string;
  validate?: boolean;
  twoColumns?: boolean;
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
                <Alert severity="error" sx={{ gridColumn: "1 / -1" }}>
                  {error.text}
                </Alert>
              )}
              {children?.(error?.fields ?? [])}
            </Stack>
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
          <Button variant="outlined" onClick={close} disabled={busy}>
            {m.cancel}
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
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
      <time dateTime={expiresAt}>{expiry.toLocaleString()}</time>
      {expiry.getTime() <= Date.now() && <StatusBadge status="failed" label={m.expired} />}
    </Stack>
  );
}

export function TemporaryPassword({ password, close }: { password: string; close: () => void }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setFeedback(m.copied);
    } catch {
      setFeedback(m.copyError);
    }
  }
  return (
    <Dialog open onClose={close} fullWidth maxWidth="sm" aria-labelledby="temporary-title">
      <DialogTitle id="temporary-title">{m.tempPassword}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Alert severity="warning">{m.tempWarning}</Alert>
          <Typography component="code" sx={{ overflowWrap: "anywhere", userSelect: "all" }}>
            {password}
          </Typography>
          {feedback && <Typography role="status">{feedback}</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
        <Button onClick={() => void copy()}>{m.copy}</Button>
        <Button onClick={close} autoFocus>
          {m.close}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function QueryError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Alert severity="error" action={<Button onClick={retry}>{m.retry}</Button>}>
      {describeError(error).text}
    </Alert>
  );
}
