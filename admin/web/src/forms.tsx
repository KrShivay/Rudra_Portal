import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  focusFirstError,
  formatDateTime,
  Alert,
  Button,
  Dialog,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { DialogActions, DialogContent, DialogTitle, type FormHelperTextProps } from "@mui/material";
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

export type FieldHelp = (name: string) => {
  error: boolean;
  helperText?: string;
  FormHelperTextProps?: Partial<FormHelperTextProps>;
};

/** Checks every named control at once so each bad field gets its own message. */
function collectInvalid(form: HTMLFormElement) {
  const found: Record<string, string> = {};
  for (const element of Array.from(form.elements)) {
    const control = element as HTMLInputElement;
    if (!control.name || control.disabled || control.willValidate === false) continue;
    if (control.checkValidity() || control.name in found) continue;
    found[control.name] = control.validity.valueMissing ? m.requiredField : m.invalidField;
  }
  return found;
}

export function ActionDialog({
  testId,
  title,
  children,
  close,
  submit,
  label = m.save,
  cancelLabel = m.cancel,
  validate = true,
  twoColumns = false,
  destructive = false,
}: {
  testId?: string;
  title: string;
  children?: (fields: string[], help: FieldHelp) => ReactNode;
  close: () => void;
  submit: (data: FormData) => Promise<void>;
  label?: string;
  cancelLabel?: string;
  validate?: boolean;
  twoColumns?: boolean;
  destructive?: boolean;
}) {
  const { busy, error, run } = useSubmission();
  const formRef = useRef<HTMLFormElement>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const invalidFields = [...new Set([...(error?.fields ?? []), ...Object.keys(local)])];
  const invalidKey = invalidFields.join("|");
  useEffect(() => {
    if (invalidKey) focusFirstError(formRef.current, invalidKey.split("|"));
  }, [invalidKey, error]);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (validate) {
      const found = collectInvalid(form);
      setLocal(found);
      if (Object.keys(found).length) return;
    }
    const data = new FormData(form);
    void run(() => submit(data));
  }
  function help(name: string) {
    const bad = invalidFields.includes(name);
    return {
      error: bad,
      helperText: bad ? (local[name] ?? m.invalidField) : undefined,
      ...(bad
        ? {
            FormHelperTextProps: { "data-testid": `${name}-error` } as Partial<FormHelperTextProps>,
          }
        : {}),
    };
  }
  function clearLocal(event: FormEvent<HTMLFormElement>) {
    const name = (event.target as HTMLInputElement).name;
    if (name && name in local) {
      setLocal(({ [name]: _removed, ...rest }) => rest);
    }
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
      <form
        ref={formRef}
        autoComplete="off"
        onSubmit={handleSubmit}
        onChange={clearLocal}
        noValidate
      >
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
              {children?.(invalidFields, help)}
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
            {cancelLabel}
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

export type TemporaryPasswordDeliveryResult = {
  email: "sent" | "failed" | "none";
  sms: "sent" | "failed" | "none";
  emailMasked: string | null;
  smsMasked: string | null;
};

export function TemporaryPasswordDelivery({
  delivery,
  close,
  onRetryReset,
  retrying,
}: {
  delivery: TemporaryPasswordDeliveryResult;
  close: () => void;
  onRetryReset?: () => void;
  retrying?: boolean;
}) {
  const emailSent = delivery.email === "sent";
  const smsSent = delivery.sms === "sent";
  const anySent = emailSent || smsSent;
  const anyFailed = delivery.email === "failed" || delivery.sms === "failed";
  const summary =
    emailSent && smsSent
      ? m.tempDeliveryEmailAndSms
      : emailSent
        ? m.tempDeliveryEmailOnly
        : smsSent
          ? m.tempDeliverySmsOnly
          : m.tempDeliveryFailed;
  const severity = !anySent ? "error" : anyFailed ? "warning" : "success";

  return (
    <Dialog
      open
      testId="admin-temp-password-delivery-dialog"
      onClose={close}
      fullWidth
      maxWidth="sm"
      aria-labelledby="temporary-delivery-title"
    >
      <DialogTitle id="temporary-delivery-title">{m.tempPassword}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Alert severity={severity} data-testid="admin-temp-password-delivery-status">
            {summary}
          </Alert>
          {delivery.emailMasked && (
            <Typography variant="body2" data-testid="admin-temp-password-delivery-email">
              {`${m.email}: ${delivery.emailMasked}`}
              {delivery.email === "failed" ? ` (${m.tempDeliveryEmailFailedNote})` : ""}
            </Typography>
          )}
          {delivery.smsMasked && (
            <Typography variant="body2" data-testid="admin-temp-password-delivery-sms">
              {`${m.mobile}: ${delivery.smsMasked}`}
              {delivery.sms === "failed" ? ` (${m.tempDeliverySmsFailedNote})` : ""}
            </Typography>
          )}
          {anySent && <Typography variant="body2">{m.tempDeliveryExpiryHint}</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
        {anyFailed && onRetryReset && (
          <Button
            testId="admin-temp-password-retry-reset"
            variant="outlined"
            onClick={onRetryReset}
            disabled={retrying}
          >
            {m.retryReset}
          </Button>
        )}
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
