import { Alert, Card, Typography } from "@mui/material";
import { Button } from "@rd/ui";
import type { SalesError } from "../api";
import type { Messages } from "../messages";

export function formatErrorText(error: SalesError, m: Messages): string {
  if (error.code === "SALES_LEAD_TAIL_READ_ONLY" && error.detail) return error.detail;
  if (error.status === 403) return m.forbidden;
  if (error.status === 404) return m.notFound;
  if (error.status === 409)
    return error.code !== "VERSION_CONFLICT" && error.detail ? error.detail : m.conflict;
  return error.detail || m.error;
}

export function LoadingState({ testId, m }: { testId: string; m: Messages }) {
  return (
    <Card data-testid={testId} role="status" sx={{ p: 3 }}>
      <Typography>{m.loading}</Typography>
    </Card>
  );
}

export function EmptyState({ testId, text }: { testId: string; text: string }) {
  return (
    <Card data-testid={testId} sx={{ p: 3 }}>
      <Typography color="text.secondary">{text}</Typography>
    </Card>
  );
}

export function NoPermissionState({ testId, m }: { testId: string; m: Messages }) {
  return (
    <Alert data-testid={testId} severity="warning" role="alert">
      {m.noPermission}
    </Alert>
  );
}

export function ErrorState({
  testId,
  retryTestId,
  error,
  m,
  onRetry,
}: {
  testId: string;
  retryTestId: string;
  error: SalesError;
  m: Messages;
  onRetry: () => void;
}) {
  const message = formatErrorText(error, m);
  return (
    <Alert
      data-testid={testId}
      severity={error.status === 403 || error.status === 404 ? "warning" : "error"}
      action={
        <Button testId={retryTestId} onClick={onRetry} sx={{ minHeight: 44, minWidth: 44 }}>
          {m.retry}
        </Button>
      }
    >
      {message}
      {error.requestId ? ` (${m.reference}: ${error.requestId})` : ""}
    </Alert>
  );
}

export function ProblemAlert({
  testId,
  error,
  m,
}: {
  testId: string;
  error: SalesError;
  m: Messages;
}) {
  return (
    <Alert data-testid={testId} severity={error.status === 409 ? "warning" : "error"} role="alert">
      {formatErrorText(error, m)}
      {error.requestId ? ` (${m.reference}: ${error.requestId})` : ""}
    </Alert>
  );
}
