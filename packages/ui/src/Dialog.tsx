import { Dialog as MuiDialog, type DialogProps as MuiDialogProps } from "@mui/material";

export type DialogProps = MuiDialogProps & { testId?: string };

/** Modal dialog that closes only on an explicit user action, never backdrop click or Escape. */
export function Dialog({ onClose, PaperProps, testId, ...props }: DialogProps) {
  const paperProps = testId === undefined ? PaperProps : { ...PaperProps, "data-testid": testId };
  return (
    <MuiDialog
      {...props}
      PaperProps={paperProps}
      disableEscapeKeyDown
      onClose={(event, reason) => {
        if (reason === "backdropClick" || reason === "escapeKeyDown") return;
        onClose?.(event, reason);
      }}
    />
  );
}
