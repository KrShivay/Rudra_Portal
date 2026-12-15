import { useState } from "react";
import { OtpForm } from "@rd/ui";

export function OtpStep({
  label,
  submitLabel,
  issuedAt,
  sendsLeft,
  busy,
  error,
  onVerify,
  onResend,
}: {
  label: string;
  submitLabel: string;
  issuedAt: number;
  sendsLeft: number;
  busy: boolean;
  error?: string;
  onVerify: (otp: string) => void;
  onResend: () => void;
}) {
  const [otp, setOtp] = useState("");
  return (
    <OtpForm
      label={label}
      submitLabel={submitLabel}
      otp={otp}
      onChange={setOtp}
      onVerify={() => onVerify(otp)}
      busy={busy}
      error={error}
      resend={{
        resendIn: 30,
        sendsLeft,
        issuedAt,
        disabled: busy,
        onResend: () => {
          setOtp("");
          onResend();
        },
      }}
    />
  );
}
