import { useEffect, useMemo, useState } from "react";
import { Button, Typography, type ButtonProps } from "@mui/material";
import { useUiMessages } from "./messages";

export function useRemainingSeconds(deadline: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline <= Date.now()) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= deadline) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  return Math.max(0, Math.ceil((deadline - Math.max(now, Date.now())) / 1000));
}

export function ResendTimer({
  resendIn,
  sendsLeft,
  issuedAt,
  disabled,
  onResend,
  type = "button",
}: Pick<ButtonProps, "disabled" | "type"> & {
  resendIn: number | null;
  sendsLeft: number | null;
  issuedAt?: number;
  onResend?: () => void;
}) {
  const msg = useUiMessages();
  const deadline = useMemo(
    () => (issuedAt ?? Date.now()) + (resendIn ?? 0) * 1000,
    [issuedAt, resendIn],
  );
  const remaining = useRemainingSeconds(deadline);
  if (sendsLeft === null || sendsLeft <= 0 || resendIn === null)
    return (
      <Typography variant="body2" role="status">
        {msg.otpLimitReached}
      </Typography>
    );

  if (remaining) {
    const time = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
    return (
      <Typography
        variant="body2"
        color="text.secondary"
        role="timer"
        sx={{ fontVariantNumeric: "tabular-nums" }}
      >
        {msg.resendIn(time)}
      </Typography>
    );
  }

  return (
    <Button type={type} onClick={onResend} disabled={disabled}>
      {msg.resendOtp}
    </Button>
  );
}
