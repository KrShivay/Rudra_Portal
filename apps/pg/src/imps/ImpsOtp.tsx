import { useId, useState } from "react";
import {
  useSendPgImpsOtpMutation,
  useVerifyPgImpsOtpMutation,
  type SendPgImpsOtpApiArg,
  type SendPgImpsOtpApiResponse,
} from "@rd/api-client";
import { Button, Stack, Typography, useRemainingSeconds, useToast } from "@rd/ui";
import { PgField, usePgForm, usePgMessages } from "../PgForm";
import { TransferForm } from "../TransferForm";

export function ImpsOtp({
  body,
  onVerified,
  onBack,
  proofError,
  onSendError,
}: {
  body: SendPgImpsOtpApiArg["body"];
  onVerified: (ref: string) => void | Promise<void>;
  onBack: () => void;
  proofError?: string;
  onSendError?: (error: unknown) => boolean;
}) {
  const msg = usePgMessages();
  const form = usePgForm<"otp">();
  const { notify } = useToast();
  const [send, sending] = useSendPgImpsOtpMutation();
  const [verify, verifying] = useVerifyPgImpsOtpMutation();
  const [challenge, setChallenge] = useState<SendPgImpsOtpApiResponse>();
  const [otp, setOtp] = useState("");
  const [showProofError, setShowProofError] = useState(Boolean(proofError));
  const proofErrorId = useId();
  const [checking, setChecking] = useState(false);
  const cooldown = useRemainingSeconds(challenge ? Date.parse(challenge.resendAvailableAt) : 0);
  const remaining = useRemainingSeconds(challenge ? Date.parse(challenge.expiresAt) : 0);
  const expired = Boolean(challenge && remaining === 0);
  const busy = sending.isLoading || checking;

  async function sendCode() {
    form.clearAll();
    setShowProofError(false);
    setOtp("");
    try {
      const response = await send({ body }).unwrap();
      setChallenge(response);
      if (response.message) notify({ message: response.message });
    } catch (error) {
      if (!onSendError?.(error)) form.fail(error);
    } finally {
      sending.reset();
    }
  }

  async function check() {
    if (
      !challenge ||
      !form.validate(() => ({
        otp: !remaining ? msg.otpExpired : /^\d{6}$/.test(otp) ? undefined : msg.otpInvalid,
      }))
    )
      return;
    setChecking(true);
    try {
      const result = await verify({
        body: { mobile: body.mobile, service: body.service, otp, otpRef: challenge.otpRef },
      }).unwrap();
      if (result.message) notify({ message: result.message });
      await onVerified(result.otpRef);
    } catch (error) {
      form.fail(error, { otp: "otp", otpRef: "otp" });
    } finally {
      setOtp("");
      setChecking(false);
      verifying.reset();
    }
  }

  return (
    <TransferForm
      form={form}
      busy={busy}
      onSubmit={() => {
        if (!challenge || expired) {
          if (cooldown === 0) void sendCode();
          return;
        }
        void check();
      }}
    >
      <Typography variant="h6" component="h3">
        {body.purpose === "view" ? msg.viewOtp : msg.paymentOtp}
      </Typography>
      {challenge && (
        <PgField
          autoFocus
          name="otp"
          label={msg.otpCode}
          value={otp}
          type="password"
          disabled={busy || expired}
          inputProps={{
            "data-testid": "pg-imps-otp",
            maxLength: 6,
            inputMode: "numeric",
            autoComplete: "one-time-code",
          }}
          feedback={form.helperFor("otp", expired ? msg.otpExpired : msg.otpExpiresIn(remaining))}
          onChange={(event) => {
            setOtp(event.target.value.replace(/\D/g, ""));
            form.clearError("otp");
          }}
        />
      )}
      {showProofError && (
        <Typography data-testid="pg-imps-otp-error" id={proofErrorId} role="alert" color="error">
          {proofError}
        </Typography>
      )}
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button testId="pg-imps-otp-back" disabled={busy} onClick={onBack}>
          {msg.back}
        </Button>
        {(!challenge || !expired) && (
          <Button
            testId="pg-imps-otp-submit"
            disabled={busy}
            type="submit"
            variant="contained"
            autoFocus={showProofError}
            aria-describedby={showProofError ? proofErrorId : undefined}
          >
            {challenge ? msg.continue : msg.sendOtp}
          </Button>
        )}
        {challenge && (
          <Button
            testId="pg-imps-otp-resend"
            variant={expired ? "contained" : undefined}
            disabled={busy || cooldown > 0}
            onClick={() => void sendCode()}
          >
            {cooldown > 0 ? msg.resendIn(cooldown) : msg.resendOtp}
          </Button>
        )}
      </Stack>
    </TransferForm>
  );
}
