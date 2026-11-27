import { useState, type FormEvent } from "react";
import { Box, Button, OtpInput, ResendTimer, Stack } from "@rd/ui";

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
  function submit(event: FormEvent) {
    event.preventDefault();
    if (otp.length === 6 && !busy) onVerify(otp);
  }
  return (
    <Stack component="form" spacing={2} onSubmit={submit} noValidate>
      <Box sx={{ width: "100%", maxWidth: 420 }}>
        <OtpInput label={label} value={otp} onChange={setOtp} error={error} autoFocus />
      </Box>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        alignItems={{ xs: "stretch", sm: "center" }}
        flexWrap="wrap"
        useFlexGap
      >
        <Button type="submit" variant="contained" disabled={otp.length !== 6 || busy}>
          {busy ? "Verifying…" : submitLabel}
        </Button>
        <ResendTimer
          resendIn={30}
          sendsLeft={sendsLeft}
          issuedAt={issuedAt}
          disabled={busy}
          onResend={() => {
            setOtp("");
            onResend();
          }}
        />
      </Stack>
    </Stack>
  );
}
