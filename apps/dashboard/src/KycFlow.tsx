import { useRef, useState, type FormEvent } from "react";
import { useStore } from "react-redux";
import { Checkbox, FormControlLabel, FormHelperText, TextField } from "@mui/material";
import {
  useGetAgentKycRecordQuery,
  useResendAgentKycOtpMutation,
  useVerifyAgentKycOtpMutation,
  type createApiStore,
  type GetAgentKycApiResponse,
} from "@rd/api-client";
import { BiometricCapturePanel, describeApiError, useBiometricCapture } from "@rd/platform";
import {
  aadhaarError,
  Alert,
  Box,
  Button,
  digitsOnly,
  groupAadhaar,
  OtpInput,
  ResendTimer,
  Stack,
  StatusBadge,
  Typography,
  useRemainingSeconds,
} from "@rd/ui";
import { describeKycReason, formatKycSupport } from "./kyc-reasons";
import { startKycOtp, submitKycBiometric } from "./kyc-requests";

type Store = ReturnType<typeof createApiStore>;
type Session = NonNullable<GetAgentKycApiResponse["session"]>;
const KYC_CONSENT =
  "I consent to use my Aadhaar number and fingerprint to verify my identity (eKYC). They are used only for this verification and are not stored by this portal.";
const captureOptions = { fType: 2, fCount: 1, env: "P", timeoutMs: 15_000 } as const;
const rdServiceGuide =
  "https://www.uidai.gov.in/en/ecosystem/authentication-devices-documents/biometric-devices.html";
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
  const [errors, setErrors] = useState<{ aadhaar?: string; consent?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const retrySeconds = useRemainingSeconds(retryUntil);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || retrySeconds) return;
    const fieldError = aadhaarError(aadhaar);
    const consentError = consent ? undefined : "Consent is required to continue.";
    setErrors({ aadhaar: fieldError, consent: consentError });
    if (fieldError || consentError) return;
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
      setErrors({
        form: `${detail.message} Your Aadhaar number was cleared for privacy. ${
          limited
            ? detail.retryAfter !== undefined
              ? `Wait ${detail.retryAfter} seconds before re-entering it to request a new code.`
              : "Wait until requests are available again, then re-enter it to request a new code."
            : "Re-enter it and select Send Aadhaar OTP to request a new code."
        }`,
      });
      aadhaarInput.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack component="form" spacing={2} onSubmit={(event) => void submit(event)} noValidate>
      <Typography color="text.secondary">
        {rekyc
          ? "Your KYC is due for renewal. Enter your Aadhaar number to send an OTP to the linked mobile."
          : "Enter your Aadhaar number. An OTP goes to the mobile number linked with it."}
      </Typography>
      {errors.form && <Alert severity="error">{errors.form}</Alert>}
      <TextField
        label="Aadhaar number"
        inputRef={aadhaarInput}
        value={groupAadhaar(aadhaar)}
        onChange={(event) => setAadhaar(digitsOnly(event.target.value, 12))}
        error={Boolean(errors.aadhaar)}
        helperText={errors.aadhaar ?? "12 digits. It is hidden while you type."}
        sx={{ maxWidth: 360 }}
        inputProps={{
          type: "password",
          inputMode: "numeric",
          autoComplete: "off",
          maxLength: 14,
          spellCheck: false,
        }}
      />
      <div>
        <FormControlLabel
          control={
            <Checkbox checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          }
          label={KYC_CONSENT}
        />
        {errors.consent && <FormHelperText error>{errors.consent}</FormHelperText>}
      </div>
      <Button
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

  async function check(event: FormEvent) {
    event.preventDefault();
    if (otp.length !== 6 || verifying.isLoading) return;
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
    <Stack component="form" spacing={2} onSubmit={(event) => void check(event)} noValidate>
      <Typography color="text.secondary">
        Enter the 6-digit OTP sent for Aadhaar {session.aadhaarMasked}.
      </Typography>
      <Box sx={{ width: "100%", maxWidth: 420 }}>
        <OtpInput label="Aadhaar OTP" value={otp} onChange={setOtp} error={error} autoFocus />
      </Box>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        alignItems={{ xs: "stretch", sm: "center" }}
        flexWrap="wrap"
        useFlexGap
      >
        <Button
          type="submit"
          variant="contained"
          disabled={otp.length !== 6 || verifying.isLoading}
        >
          {verifying.isLoading ? "Verifying…" : "Verify OTP"}
        </Button>
        <ResendTimer
          key={`${session.sessionRef}-${session.sendsLeft}`}
          resendIn={wait}
          sendsLeft={session.sendsLeft}
          issuedAt={issuedAt}
          disabled={resending.isLoading || verifying.isLoading}
          onResend={() => void again()}
        />
      </Stack>
    </Stack>
  );
}

function deviceInfo(device: unknown) {
  const source = (device ?? {}) as Record<string, unknown>;
  const read = (key: string) => (typeof source[key] === "string" ? (source[key] as string) : "");
  const info = { dpId: read("dpId"), rdsId: read("rdsId"), mi: read("mi"), dc: read("dc") };
  return Object.values(info).every(Boolean) ? info : undefined;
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
    const info = deviceInfo(device);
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
        options={captureOptions}
        installHref={rdServiceGuide}
      />
      <Button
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
