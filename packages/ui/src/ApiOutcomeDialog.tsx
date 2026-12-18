import { Typography } from "@mui/material";
import { useUiMessages } from "./messages";
import { useRemainingSeconds } from "./ResendTimer";
import { ResultDialog, type ResultDialogProps } from "./ResultDialog";
import type { OutcomeSupport } from "./SupportStrip";

export type ApiOutcomeDialogProps = {
  open: boolean;
  testId?: string;
  severity: "error" | "pending" | "success";
  title: string;
  message: string;
  support: OutcomeSupport;
  actions?: ResultDialogProps["actions"];
  retryAt?: number;
  onRetry?: () => void;
  onClose: () => void;
};

export function ApiOutcomeDialog({
  open,
  testId,
  severity,
  title,
  message,
  support,
  actions = [],
  retryAt,
  onRetry,
  onClose,
}: ApiOutcomeDialogProps) {
  const msg = useUiMessages();
  const remaining = useRemainingSeconds(retryAt ?? 0);

  const retryLabel = remaining > 0 ? msg.retryIn(remaining) : msg.retry;
  return (
    <ResultDialog
      open={open}
      testId={testId}
      status={severity === "error" ? "failed" : severity}
      title={title}
      message={message}
      support={support}
      alert
      actions={[
        ...(onRetry && remaining === 0
          ? [{ id: "retry", label: retryLabel, onClick: onRetry }]
          : []),
        ...(testId
          ? actions.map((action, index) => ({ ...action, id: action.id ?? `action-${index}` }))
          : actions),
        { id: "close", label: msg.close, onClick: onClose },
        ...(onRetry && remaining > 0
          ? [{ id: "retry", label: retryLabel, onClick: onRetry, disabled: true }]
          : []),
      ]}
      onClose={onClose}
    >
      {!onRetry && remaining > 0 && <Typography variant="body2">{retryLabel}</Typography>}
    </ResultDialog>
  );
}
