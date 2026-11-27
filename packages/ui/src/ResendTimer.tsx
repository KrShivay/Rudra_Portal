import { useEffect, useMemo, useState } from "react";
import { Button, Typography, type ButtonProps } from "@mui/material";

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
  const deadline = useMemo(
    () => (issuedAt ?? Date.now()) + (resendIn ?? 0) * 1000,
    [issuedAt, resendIn],
  );
  const remaining = useRemainingSeconds(deadline);
  if (sendsLeft === null || sendsLeft <= 0 || resendIn === null)
    return (
      <Typography variant="body2" role="status">
        No more codes can be sent
      </Typography>
    );

  if (remaining)
    return (
      <Typography
        variant="body2"
        color="text.secondary"
        role="timer"
        sx={{ fontVariantNumeric: "tabular-nums" }}
      >
        Resend in {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
      </Typography>
    );

  return (
    <Button type={type} onClick={onResend} disabled={disabled}>
      Resend OTP
    </Button>
  );
}
