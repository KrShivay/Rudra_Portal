import { Typography } from "@mui/material";
import { useRemainingSeconds } from "./ResendTimer";
import { ResultDialog, type ResultDialogProps } from "./ResultDialog";
import type { OutcomeSupport } from "./SupportStrip";

export type ApiOutcomeDialogProps = {
  open: boolean;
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
  severity,
  title,
  message,
  support,
  actions = [],
  retryAt,
  onRetry,
  onClose,
}: ApiOutcomeDialogProps) {
  const remaining = useRemainingSeconds(retryAt ?? 0);

  const retryLabel = remaining > 0 ? `Try again in ${remaining} s` : "Retry";
  return (
    <ResultDialog
      open={open}
      status={severity === "error" ? "failed" : severity}
      title={title}
      message={message}
      support={support}
      alert
      actions={[
        ...(onRetry && remaining === 0 ? [{ label: retryLabel, onClick: onRetry }] : []),
        ...actions,
        { label: "Close", onClick: onClose },
        ...(onRetry && remaining > 0
          ? [{ label: retryLabel, onClick: onRetry, disabled: true }]
          : []),
      ]}
      onClose={onClose}
    >
      {!onRetry && remaining > 0 && <Typography variant="body2">{retryLabel}</Typography>}
    </ResultDialog>
  );
}
