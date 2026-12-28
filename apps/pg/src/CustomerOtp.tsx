import { useState } from "react";
import {
  useSendPgCustomerOtpMutation,
  useVerifyPgCustomerOtpMutation,
  type SendPgCustomerOtpApiArg,
  type SendPgCustomerOtpApiResponse,
  type VerifyPgCustomerOtpApiResponse,
} from "@rd/api-client";
import { Button, Stack, Typography, useRemainingSeconds, useToast } from "@rd/ui";
import { PgField, PgProblem, usePgForm, usePgMessages } from "./PgForm";

export function CustomerOtp({
  customerId,
  body,
  onVerified,
  onFailure,
  onBeforeSend,
}: {
  customerId: string;
  body: SendPgCustomerOtpApiArg["body"];
  onVerified: (result: VerifyPgCustomerOtpApiResponse) => void;
  onFailure?: (error: unknown) => boolean;
  onBeforeSend?: () => boolean;
}) {
  const msg = usePgMessages();
  const { notify } = useToast();
  const form = usePgForm<"otp">();
  const [challenge, setChallenge] = useState<SendPgCustomerOtpApiResponse>();
  const [otp, setOtp] = useState("");
  const [send, sending] = useSendPgCustomerOtpMutation();
  const [verify, verifying] = useVerifyPgCustomerOtpMutation();
  const cooldown = useRemainingSeconds(challenge ? Date.parse(challenge.resendAvailableAt) : 0);
  const remaining = useRemainingSeconds(challenge ? Date.parse(challenge.expiresAt) : 0);
  const busy = sending.isLoading || verifying.isLoading;

  async function sendCode() {
    if (onBeforeSend && !onBeforeSend()) return;
    form.clearAll();
    setOtp("");
    try {
      const result = await send({ customerId, body }).unwrap();
      setChallenge(result);
      notify({ message: result.message });
    } catch (error) {
      if (!onFailure?.(error)) form.fail(error);
    } finally {
      sending.reset();
    }
  }

  async function checkCode() {
    if (
      !challenge ||
      !form.validate(() => ({
        otp: remaining === 0 ? msg.otpExpired : /^\d{6}$/.test(otp) ? undefined : msg.otpInvalid,
      }))
    )
      return;
    try {
      const result = await verify({ customerId, body: { otp, otpRef: challenge.otpRef } }).unwrap();
      notify({ message: result.message });
      onVerified(result);
    } catch (error) {
      form.fail(error, { otp: "otp", otpRef: "otp", "otp.code": "otp" });
    } finally {
      setOtp("");
      verifying.reset();
    }
  }

  return (
    <Stack
      data-testid="pg-customer-otp-form"
      component="form"
      noValidate
      autoComplete="off"
      ref={form.formRef}
      spacing={2}
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void (challenge ? checkCode() : sendCode());
      }}
    >
      <Typography variant="h6" component="h3">
        {body.purpose === "onboarding" ? msg.onboardingOtp : msg.paymentOtp}
      </Typography>
      {challenge && (
        <PgField
          autoFocus
          name="otp"
          label={msg.otp}
          type="password"
          value={otp}
          disabled={busy}
          inputProps={{ "data-testid": "pg-customer-otp", inputMode: "numeric", maxLength: 6 }}
          onChange={(event) => {
            setOtp(event.target.value.replace(/\D/g, ""));
            form.clearError("otp");
          }}
          feedback={form.helperFor("otp", remaining === 0 ? msg.otpExpired : undefined)}
        />
      )}
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Button testId="pg-customer-otp-submit" variant="contained" type="submit" disabled={busy}>
          {challenge ? msg.continue : msg.sendOtp}
        </Button>
        {challenge && (
          <Button
            testId="pg-customer-otp-resend"
            disabled={busy || cooldown > 0}
            onClick={() => void sendCode()}
          >
            {cooldown > 0 ? msg.resendIn(cooldown) : msg.resendOtp}
          </Button>
        )}
      </Stack>
      <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
    </Stack>
  );
}
