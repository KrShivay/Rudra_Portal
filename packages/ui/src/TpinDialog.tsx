import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Box, Button, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { Dialog } from "./Dialog";
import LockOutlined from "@mui/icons-material/LockOutlined";
import { cssVar } from "@rd/tokens";
import { PinInput } from "./DigitInput";
import { useUiPaymentMessages } from "./payment-messages";

export type TpinDialogProps = {
  open: boolean;
  onSubmit(tpin: string): void;
  onCancel(): void;
  attemptsLeft?: number;
  error?: string;
  busy: boolean;
  title?: string;
  amountLabel?: string;
  summary?: ReactNode;
  forgotTpinLink?: ReactNode;
  testId?: string;
};

export function TpinDialog({
  open,
  onSubmit,
  onCancel,
  attemptsLeft,
  error,
  busy,
  title,
  amountLabel,
  summary,
  forgotTpinLink,
  testId,
}: TpinDialogProps) {
  const msg = useUiPaymentMessages();
  const titleId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const attempts = attemptsLeft === undefined ? undefined : msg.tpinAttempts(attemptsLeft);
  const feedback = [error, attempts].filter(Boolean).join(" ");

  function clear() {
    setValue("");
  }

  useLayoutEffect(() => {
    if (!open) clear();
    else if (!busy) input.current?.focus();
  }, [open, busy]);

  function cancel() {
    if (busy) return;
    clear();
    onCancel();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open || busy || value.length !== 6) return;
    clear();
    onSubmit(value);
  }

  return (
    <Dialog
      open={open}
      testId={testId}
      onClose={cancel}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="xs"
      PaperProps={{
        sx: {
          borderRadius: cssVar("fx-radius-card"),
          maxWidth: 400,
          m: "16px",
          width: "calc(100% - 32px)",
        },
      }}
      slotProps={{ backdrop: { sx: { bgcolor: cssVar("fx-scrim") } } }}
    >
      <form autoComplete="off" onSubmit={submit}>
        <DialogTitle
          id={titleId}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            p: "20px 20px 0",
            fontSize: "1.0625rem",
          }}
        >
          <Box
            component="span"
            sx={{
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              width: 40,
              height: 40,
              borderRadius: cssVar("fx-radius-pill"),
              bgcolor: cssVar("fx-brand-soft"),
              color: cssVar("fx-brand-text"),
            }}
          >
            <LockOutlined sx={{ fontSize: 18 }} />
          </Box>
          {title ?? msg.confirmTpin}
        </DialogTitle>
        <DialogContent sx={{ "&&": { p: "18px 20px 0" } }}>
          {(summary ?? amountLabel) && (
            <Box
              sx={{
                p: "16px",
                mb: "12px",
                border: "1px solid",
                borderColor: cssVar("fx-border"),
                borderRadius: cssVar("fx-radius-card"),
                bgcolor: cssVar("fx-surface-raised"),
                fontWeight: 600,
              }}
            >
              {summary ?? amountLabel}
            </Box>
          )}
          <PinInput
            transaction
            label={msg.tpin}
            value={value}
            onChange={setValue}
            inputRef={input}
            testId={testId ? `${testId}-input` : undefined}
            autoFocus
            readOnly={busy}
            error={error ? feedback : undefined}
            helperText={attempts ?? msg.tpinHelp}
            trailing={forgotTpinLink}
          />
        </DialogContent>
        <DialogActions
          disableSpacing
          sx={{
            p: "20px",
            gap: 1.5,
            "& .MuiButton-root": { borderRadius: cssVar("fx-radius-control") },
          }}
        >
          <Button
            variant="outlined"
            onClick={cancel}
            disabled={busy}
            data-testid={testId ? `${testId}-cancel` : undefined}
            sx={{ flex: 1, color: cssVar("fx-foreground") }}
          >
            {msg.cancel}
          </Button>
          <Button
            type="submit"
            variant="contained"
            data-testid={testId ? `${testId}-confirm` : undefined}
            disabled={busy || value.length !== 6}
            aria-busy={busy || undefined}
            sx={{
              flex: 1.6,
              ...(busy && {
                "&.Mui-disabled": {
                  bgcolor: cssVar("fx-primary"),
                  color: cssVar("fx-primary-foreground"),
                },
              }),
            }}
          >
            {busy ? msg.sending : msg.confirm}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
