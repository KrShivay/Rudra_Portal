import { Dialog as MuiDialog, type DialogProps as MuiDialogProps } from "@mui/material";

export type DialogProps = MuiDialogProps & {
  testId?: string;
  /** Navigation sheets and menus: Escape and backdrop click close it. Never for transactions. */
  dismissible?: boolean;
};

/** Modal dialog that closes only on an explicit user action, never backdrop click or Escape. */
export function Dialog({
  onClose,
  PaperProps,
  testId,
  dismissible = false,
  ...props
}: DialogProps) {
  const paperProps = testId === undefined ? PaperProps : { ...PaperProps, "data-testid": testId };
  return (
    <MuiDialog
      {...props}
      PaperProps={paperProps}
      disableEscapeKeyDown={!dismissible}
      onClose={(event, reason) => {
        if (!dismissible && (reason === "backdropClick" || reason === "escapeKeyDown")) return;
        onClose?.(event, reason);
      }}
    />
  );
}
