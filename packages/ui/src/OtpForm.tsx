import type { ComponentProps, ReactNode } from "react";
import { Box, Button, Stack } from "@mui/material";
import { OtpInput } from "./DigitInput";
import { ResendTimer } from "./ResendTimer";

export function OtpForm({
  label,
  submitLabel,
  otp,
  onChange,
  onVerify,
  busy,
  error,
  resend,
  resendKey,
  children,
  testId,
}: {
  label: string;
  submitLabel: string;
  otp: string;
  onChange: (otp: string) => void;
  onVerify: () => void;
  busy: boolean;
  error?: string;
  resend: ComponentProps<typeof ResendTimer>;
  resendKey?: string;
  children?: ReactNode;
  testId?: string;
}) {
  const canSubmit = otp.length === 6 && !busy;
  return (
    <Stack
      component="form"
      data-testid={testId}
      spacing={2}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onVerify();
      }}
      noValidate
    >
      {children}
      <Box sx={{ width: "100%", maxWidth: 420 }}>
        <OtpInput
          testId={testId ? `${testId}-input` : undefined}
          digitTestId={testId}
          label={label}
          value={otp}
          onChange={onChange}
          error={error}
          autoFocus
        />
      </Box>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        alignItems={{ xs: "stretch", sm: "center" }}
        flexWrap="wrap"
        useFlexGap
      >
        <Button
          data-testid={testId && `${testId}-submit`}
          type="submit"
          variant="contained"
          disabled={!canSubmit}
        >
          {busy ? "Verifying…" : submitLabel}
        </Button>
        <ResendTimer key={resendKey} {...resend} />
      </Stack>
    </Stack>
  );
}
