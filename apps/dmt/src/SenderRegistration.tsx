import { useState, type FormEvent } from "react";
import { TextField } from "@mui/material";
import { useRegisterDmtSenderMutation, useVerifyDmtSenderMutation } from "@rd/api-client";
import { isInlineApiError } from "@rd/platform";
import { formColumnSx, Box, Button, Stack, Typography } from "@rd/ui";
import { dmtErrorMessage, type Sender } from "./dmt";
import { OtpStep } from "./OtpStep";

const maxSends = 3;

export function SenderRegistration({
  mobile,
  onActive,
}: {
  mobile: string;
  onActive: (sender: Sender) => void;
}) {
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string>();
  const [otpRef, setOtpRef] = useState<string>();
  const [issuedAt, setIssuedAt] = useState(0);
  const [sends, setSends] = useState(0);
  const [verifyError, setVerifyError] = useState<string>();
  const [register, registering] = useRegisterDmtSenderMutation();
  const [verify, verifying] = useVerifyDmtSenderMutation();

  async function send() {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Enter the customer's name.");
      return;
    }
    setNameError(undefined);
    setVerifyError(undefined);
    try {
      const { otpRef: next } = await register({ body: { mobile, name: trimmed } }).unwrap();
      setOtpRef(next);
      setIssuedAt(Date.now());
      setSends((count) => count + 1);
    } catch (failure) {
      if (isInlineApiError(failure)) setNameError(dmtErrorMessage(failure));
    }
  }

  async function check(otp: string) {
    if (!otpRef) return;
    setVerifyError(undefined);
    try {
      onActive(await verify({ body: { mobile, otpRef, otp } }).unwrap());
    } catch (failure) {
      if (isInlineApiError(failure)) setVerifyError(dmtErrorMessage(failure));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!registering.isLoading) void send();
  }

  return (
    <Stack spacing={2}>
      <Typography component="h2" variant="h5">
        {otpRef ? "Verify the customer's mobile" : "Register sender"}
      </Typography>
      {otpRef ? (
        <>
          <Typography color="text.secondary">Enter the 6-digit OTP sent to {mobile}.</Typography>
          <OtpStep
            label="Customer OTP"
            submitLabel="Verify OTP"
            issuedAt={issuedAt}
            sendsLeft={maxSends - sends}
            busy={verifying.isLoading || registering.isLoading}
            error={verifyError}
            onVerify={(otp) => void check(otp)}
            onResend={() => void send()}
          />
        </>
      ) : (
        <Stack component="form" spacing={2} onSubmit={submit} noValidate>
          <Typography color="text.secondary">
            No sender was found for {mobile}. Register the customer to continue.
          </Typography>
          <Box
            sx={{
              ...formColumnSx,
              alignItems: "start",
              gap: 2,
            }}
          >
            <TextField
              label="Customer name"
              value={name}
              autoComplete="off"
              inputProps={{ maxLength: 80 }}
              error={Boolean(nameError)}
              helperText={nameError}
              onChange={(event) => setName(event.target.value)}
            />
            <Button
              type="submit"
              variant="contained"
              disabled={registering.isLoading}
              sx={{ justifySelf: { md: "start" } }}
            >
              {registering.isLoading ? "Sending OTP…" : "Register and send OTP"}
            </Button>
          </Box>
        </Stack>
      )}
    </Stack>
  );
}
