import { useRef, useState, type FormEvent } from "react";
import { useStore } from "react-redux";
import { Checkbox, FormControlLabel, FormHelperText } from "@mui/material";
import {
  useGetAgentKycRecordQuery,
  useResendAgentKycOtpMutation,
  useVerifyAgentKycOtpMutation,
  type createApiStore,
  type GetAgentKycApiResponse,
} from "@rd/api-client";
import {
  BiometricCapturePanel,
  describeApiError,
  useLanguage,
  kycCaptureOptions,
  kycDeviceInfo,
  rdServiceGuide,
  useBiometricCapture,
} from "@rd/platform";
import {
  AadhaarField,
  aadhaarError,
  Alert,
  Box,
  Button,
  OtpForm,
  Stack,
  StatusBadge,
  Typography,
  useFieldErrors,
  useRemainingSeconds,
} from "@rd/ui";
import { dashboardMessages } from "./messages";
import { describeKycReason, formatKycSupport } from "./kyc-reasons";
import { startKycOtp, submitKycBiometric } from "./kyc-requests";

type Store = ReturnType<typeof createApiStore>;
type Session = NonNullable<GetAgentKycApiResponse["session"]>;
const KYC_CONSENT =
  "I consent to use my Aadhaar number and fingerprint to verify my identity (eKYC). They are used only for this verification and are not stored by this portal.";
const message = (failure: unknown) => describeApiError(failure).message;

function AadhaarStep({
  rekyc,
  onStarted,
}: {
  rekyc: boolean;
  onStarted: (session: Session) => void;
}) {
  const store = useStore() as Store;
  const aadhaarInput = useRef<HTMLInputElement>(null);
  const [aadhaar, setAadhaar] = useState("");
  const [consent, setConsent] = useState(false);
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const fields = useFieldErrors<"aadhaar" | "consent">();
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const retrySeconds = useRemainingSeconds(retryUntil);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || retrySeconds) return;
    setFormError(undefined);
    const valid = fields.validate(() => ({
      aadhaar: aadhaarError(aadhaar),
      consent: consent ? undefined : msg.consentRequired,
    }));
    if (!valid) return;
    setBusy(true);
    try {
      const body = { aadhaar, consent: true } as const;
      // The number is not kept after the request, so a new session needs it entered again.
      setAadhaar("");
      onStarted(await store.dispatch(startKycOtp({ body })));
    } catch (failure) {
      const detail = describeApiError(failure);
      const code = (failure as { data?: { code?: string } })?.data?.code;
      const limited =
        (failure as { status?: number })?.status === 429 ||
        code === "KYC_OTP_LIMIT" ||
        code === "OTP_LIMIT_REACHED" ||
        code === "RATE_LIMITED";
      if (limited && detail.retryAfter) setRetryUntil(Date.now() + detail.retryAfter * 1000);
      setFormError(
        `${detail.message} Your Aadhaar number was cleared for privacy. ${
          limited
            ? detail.retryAfter !== undefined
              ? `Wait ${detail.retryAfter} seconds before re-entering it to request a new code.`
              : "Wait until requests are available again, then re-enter it to request a new code."
            : "Re-enter it and select Send Aadhaar OTP to request a new code."
        }`,
      );
      aadhaarInput.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack
      ref={fields.formRef}
      component="form"
      spacing={2}
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <Typography color="text.secondary">
        {rekyc
          ? "Your KYC is due for renewal. Enter your Aadhaar number to send an OTP to the linked mobile."
          : "Enter your Aadhaar number. An OTP goes to the mobile number linked with it."}
      </Typography>
      {formError && <Alert severity="error">{formError}</Alert>}
      <AadhaarField
        testId="kyc-aadhaar"
        concealed
        inputRef={aadhaarInput}
        value={aadhaar}
        onChange={(digits) => {
          setAadhaar(digits);
          fields.clearError("aadhaar");
        }}
        error={fields.errors.aadhaar}
        sx={{ maxWidth: 360 }}
      />
      <div>
        <FormControlLabel
          control={
            <Checkbox
              data-testid="kyc-consent"
              name="consent"
              checked={consent}
              inputProps={{ "aria-invalid": fields.errorFor("consent") }}
              onChange={(event) => {
                setConsent(event.target.checked);
                fields.clearError("consent");
              }}
            />
          }
          label={KYC_CONSENT}
        />
        {fields.errors.consent && (
          <FormHelperText error data-testid="kyc-consent-error">
            {fields.errors.consent}
          </FormHelperText>
        )}
      </div>
      <Button
        data-testid="kyc-send-otp"
        type="submit"
        variant="contained"
        disabled={busy || retrySeconds > 0}
        sx={{ alignSelf: { sm: "flex-start" } }}
      >
        {busy
          ? "Sending OTP…"
          : retrySeconds
            ? `Try again in ${retrySeconds}s`
            : "Send Aadhaar OTP"}
      </Button>
    </Stack>
  );
}

function OtpStep({
  session,
  onSession,
}: {
  session: Session;
  onSession: (session: Session) => void;
}) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string>();
  const [verify, verifying] = useVerifyAgentKycOtpMutation();
  const [resend, resending] = useResendAgentKycOtpMutation();
  const [issuedAt, setIssuedAt] = useState(() => Date.now());
  const wait = session.resendAvailableAt
    ? Math.max(0, Math.ceil((Date.parse(session.resendAvailableAt) - issuedAt) / 1000))
    : 0;

  async function check() {
    setError(undefined);
    try {
      onSession(await verify({ body: { sessionRef: session.sessionRef, otp } }).unwrap());
    } catch (failure) {
      setOtp("");
      setError(message(failure));
    }
  }
  async function again() {
    setError(undefined);
    setOtp("");
    try {
      const next = await resend({ body: { sessionRef: session.sessionRef } }).unwrap();
      setIssuedAt(Date.now());
      onSession(next);
    } catch (failure) {
      setError(message(failure));
    }
  }

  return (
    <OtpForm
      testId="kyc-otp"
      label="Aadhaar OTP"
      submitLabel="Verify OTP"
      otp={otp}
      onChange={setOtp}
      onVerify={() => void check()}
      busy={verifying.isLoading}
      error={error}
      resendKey={`${session.sessionRef}-${session.sendsLeft}`}
      resend={{
        resendIn: wait,
        sendsLeft: session.sendsLeft,
        issuedAt,
        disabled: resending.isLoading || verifying.isLoading,
        onResend: () => void again(),
      }}
    >
      <Typography color="text.secondary">
        Enter the 6-digit OTP sent for Aadhaar {session.aadhaarMasked}.
      </Typography>
    </OtpForm>
  );
}

function BiometricStep({ session, onDone }: { session: Session; onDone: () => void }) {
  const store = useStore() as Store;
  const biometric = useBiometricCapture();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { pidData, device } = biometric;
  const captured = biometric.status === "captured" && Boolean(pidData);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !pidData) return;
    const info = kycDeviceInfo(device);
    if (!info) {
      setError("The biometric device details are missing. Capture again.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await store.dispatch(
        submitKycBiometric({
          body: { sessionRef: session.sessionRef, pidData, deviceInfo: info },
        }),
      );
      biometric.reset();
      onDone();
    } catch (failure) {
      // A PID block is single use, so a failed attempt needs a new capture.
      biometric.reset();
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack component="form" spacing={2} onSubmit={(event) => void submit(event)} noValidate>
      <Typography color="text.secondary">
        OTP verified for Aadhaar {session.aadhaarMasked}. Capture your fingerprint to finish.
      </Typography>
      {error && <Alert severity="error">{error}</Alert>}
      <BiometricCapturePanel
        biometric={biometric}
        options={kycCaptureOptions}
        installHref={rdServiceGuide}
      />
      <Button
        data-testid="kyc-biometric-submit"
        type="submit"
        variant="contained"
        disabled={!captured || busy}
        sx={{ alignSelf: { sm: "flex-start" } }}
      >
        {busy ? "Verifying…" : "Complete eKYC"}
      </Button>
    </Stack>
  );
}

const docStatusBadge = {
  accepted: ["success", "Accepted"],
  pending: ["pending", "Uploaded"],
  rejected: ["failed", "Rejected"],
} as const;

function RejectionSummary({ status }: { status: GetAgentKycApiResponse }) {
  const { data: record } = useGetAgentKycRecordQuery(undefined, {
    skip: status.status !== "rejected",
  });
  if (status.status !== "rejected") return null;
  const reasonText = status.reason
    ? describeKycReason(status.reason.code, status.reason.message)
    : null;
  const support = formatKycSupport(status.support);
  return (
    <Stack spacing={1.5}>
      {reasonText && (
        <Alert severity="error">{support ? `${reasonText} ${support}` : reasonText}</Alert>
      )}
      {!!record?.documents.length && (
        <Stack component="ul" spacing={0.75} sx={{ m: 0, pl: 2 }}>
          {record.documents.map((doc) => {
            const [tone, label] = docStatusBadge[doc.status];
            return (
              <Box
                component="li"
                key={doc.documentId}
                sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
              >
                <Typography variant="body2">{doc.label}</Typography>
                <StatusBadge status={tone} label={label} />
                {doc.status === "rejected" && doc.reason && (
                  <Typography variant="body2" color="error.main">
                    {describeKycReason(doc.reason, doc.reason)}
                  </Typography>
                )}
              </Box>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}

export function KycFlow({
  status,
  onFinished,
}: {
  status: GetAgentKycApiResponse;
  onFinished: () => void;
}) {
  const [session, setSession] = useState<Session | null>(status.session);
  const rekyc = status.status === "rekyc_due" || session?.mode === "rekyc";
  const step = !session ? (
    <AadhaarStep rekyc={rekyc} onStarted={setSession} />
  ) : session.step === "otp" ? (
    <OtpStep session={session} onSession={setSession} />
  ) : (
    <BiometricStep session={session} onDone={onFinished} />
  );
  return (
    <Stack spacing={2}>
      <RejectionSummary status={status} />
      {step}
    </Stack>
  );
}
