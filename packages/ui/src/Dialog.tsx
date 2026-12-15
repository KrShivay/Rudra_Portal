import { Dialog as MuiDialog, type DialogProps } from "@mui/material";

export type { DialogProps };

/** Modal dialog that closes only on an explicit user action, never backdrop click or Escape. */
export function Dialog({ onClose, ...props }: DialogProps) {
  return (
    <MuiDialog
      {...props}
      disableEscapeKeyDown
      onClose={(event, reason) => {
        if (reason === "backdropClick" || reason === "escapeKeyDown") return;
        onClose?.(event, reason);
      }}
    />
  );
}
