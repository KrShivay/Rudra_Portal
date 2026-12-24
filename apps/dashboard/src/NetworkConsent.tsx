import { useState } from "react";
import {
  useGetNetworkConsentQuery,
  useGetNetworkConsentOtpDeliveryQuery,
  useIssueNetworkConsentOtpMutation,
  useSetNetworkConsentMutation,
  useSetNetworkReversalConsentMutation,
  type GetNetworkConsentApiResponse,
  type IssueNetworkConsentOtpApiResponse,
} from "@rd/api-client";
import { describeApiError, useLanguage, useOutcomeSupport } from "@rd/platform";
import {
  Alert,
  ApiOutcomeDialog,
  Box,
  Button,
  formatDateTime,
  OtpInput,
  Panel,
  Stack,
  Typography,
  useRemainingSeconds,
} from "@rd/ui";
import { consentMessages } from "./network-consent-messages";

export function NetworkConsent() {
  const query = useGetNetworkConsentQuery(undefined, { refetchOnMountOrArgChange: true });
  const [save, saving] = useSetNetworkConsentMutation();
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState("");
  const consent = query.data;

  async function toggle() {
    if (!consent?.managerId) return;
    setError("");
    setUpdated("");
    try {
      const result = await save({
        body: {
          accepted: !consent.accepted,
          managerId: consent.managerId,
          termsVersion: consent.termsVersion,
        },
      }).unwrap();
      setUpdated(result.accepted ? "Credit consent accepted." : "Credit consent withdrawn.");
    } catch (failure) {
      setError(describeApiError(failure).message);
      void query.refetch();
    }
  }

  return (
    <Box id="network-credit-consent" data-testid="network-consent" sx={{ scrollMarginTop: 80 }}>
      <Panel title="Network credit consent">
        <Stack spacing={1} alignItems="flex-start">
          {query.isError && (
            <Alert
              severity="error"
              action={
                // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
                <Button onClick={() => void query.refetch()}>Retry</Button>
              }
            >
              Credit consent is unavailable.
            </Alert>
          )}
          {query.isLoading && <Typography role="status">Loading credit consent…</Typography>}
          {consent && !consent.managerId && (
            <Typography>This account has no distributor for network credit.</Typography>
          )}
          {consent?.managerId && (
            <>
              <Typography>{consent.terms}</Typography>
              <Typography variant="body2">
                Consent {consent.accepted ? "accepted" : "not accepted"}
                {consent.updatedAt && ` · ${formatDateTime(consent.updatedAt)}`}
              </Typography>
              <Button
                data-testid="network-consent-toggle"
                variant="outlined"
                disabled={saving.isLoading || query.isFetching}
                onClick={() => void toggle()}
              >
                {consent.accepted ? "Withdraw consent" : "Accept consent"}
              </Button>
            </>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {updated && <Alert severity="success">{updated}</Alert>}
        </Stack>
      </Panel>
      {consent?.managerId && (
        <ReversalConsent
          key={`${consent.managerId}:${consent.reversal.termsVersion}`}
          managerId={consent.managerId}
          consent={consent.reversal}
        />
      )}
    </Box>
  );
}

type Challenge = IssueNetworkConsentOtpApiResponse & { issuedAt: number };
type Failure = ReturnType<typeof describeApiError> & {
  code?: string;
  attemptsLeft?: number;
};

function ReversalConsent({
  managerId,
  consent,
}: {
  managerId: string;
  consent: GetNetworkConsentApiResponse["reversal"];
}) {
  const { language } = useLanguage();
  const msg = consentMessages[language];
  const support = useOutcomeSupport();
  const [issue, issuing] = useIssueNetworkConsentOtpMutation();
  const [save, saving] = useSetNetworkReversalConsentMutation();
  const [challenge, setChallenge] = useState<Challenge>();
  const [code, setCode] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<Failure>();
  const [status, setStatus] = useState<boolean>();
  const [retryAt, setRetryAt] = useState(0);
  const expiry = useRemainingSeconds(
    challenge ? challenge.issuedAt + challenge.expiresIn * 1000 : 0,
  );
  const cooldown = useRemainingSeconds(
    Math.max(retryAt, challenge ? challenge.issuedAt + (challenge.resendIn ?? 0) * 1000 : 0),
  );
  const delivery = useGetNetworkConsentOtpDeliveryQuery(
    { id: challenge?.challengeId ?? "" },
    { skip: !open || !challenge || !expiry, pollingInterval: 2000 },
  );
  const terms = { managerId, termsVersion: consent.termsVersion };
  const busy = issuing.isLoading || saving.isLoading;
  const failedDelivery =
    delivery.currentData?.status === "failed" ? delivery.currentData.message : undefined;
  const limitReached = error?.code === "OTP_LIMIT_REACHED";
  const canResend = !busy && !cooldown && !(expiry && challenge?.sendsLeft === 0);
  const canVerify =
    !!challenge &&
    !!expiry &&
    code.length === 6 &&
    !busy &&
    !limitReached &&
    error?.attemptsLeft !== 0 &&
    error?.code !== "OTP_EXPIRED" &&
    !failedDelivery;
  const invalidOtp = error?.code === "OTP_INVALID" ? error.message : undefined;
  const dialogError =
    error &&
    !["OTP_INVALID", "OTP_EXPIRED", "OTP_LIMIT_REACHED", "OTP_RESEND_COOLDOWN"].includes(
      error.code ?? "",
    );

  function showError(failure: unknown) {
    const problem = (
      failure as {
        data?: { code?: string; attemptsLeft?: number; messageParams?: { seconds?: number } };
      }
    ).data;
    const detail = describeApiError(failure, language);
    const seconds = detail.retryAfter ?? problem?.messageParams?.seconds;
    if (seconds) setRetryAt(Date.now() + seconds * 1000);
    setError({ ...detail, code: problem?.code, attemptsLeft: problem?.attemptsLeft });
  }

  async function sendCode() {
    if (!canResend) return;
    setOpen(true);
    setError(undefined);
    setStatus(undefined);
    try {
      const result = await issue({ body: terms }).unwrap();
      setChallenge({ ...result, issuedAt: Date.now() });
      setCode("");
    } catch (failure) {
      showError(failure);
    } finally {
      issuing.reset();
    }
  }

  async function submit(accepted: boolean) {
    if (busy || (accepted && !canVerify)) return;
    const otp = accepted && challenge ? { challengeId: challenge.challengeId, code } : undefined;
    setError(undefined);
    setCode("");
    setStatus(undefined);
    try {
      const result = await save({ body: { ...terms, accepted, otp } }).unwrap();
      setStatus(result.reversal.accepted);
      setOpen(false);
      setChallenge(undefined);
    } catch (failure) {
      showError(failure);
    } finally {
      saving.reset();
    }
  }

  return (
    <Panel title={msg.title}>
      <Stack data-testid="network-reversal-consent" spacing={1} alignItems="flex-start">
        <Typography>{consent.termsVersion === "reversal-1" ? msg.terms : consent.terms}</Typography>
        <Typography variant="body2" data-testid="network-reversal-consent-state">
          {consent.accepted ? msg.accepted : msg.awaiting}
        </Typography>
        {open && !consent.accepted ? (
          <Stack
            component="form"
            data-testid="network-reversal-consent-otp"
            spacing={1}
            onSubmit={(event) => {
              event.preventDefault();
              void submit(true);
            }}
          >
            {challenge && (
              <>
                <Typography>{msg.instruction}</Typography>
                <OtpInput
                  key={challenge.challengeId}
                  label={msg.otp}
                  testId="network-reversal-consent-code"
                  digitTestId="network-reversal-consent-code"
                  autoFocus
                  value={code}
                  onChange={setCode}
                  error={invalidOtp}
                  readOnly={
                    busy || !expiry || !!failedDelivery || error?.attemptsLeft === 0 || limitReached
                  }
                />
                {typeof error?.attemptsLeft === "number" && (
                  <Typography role="status" data-testid="network-reversal-consent-attempts">
                    {msg.attemptsLeft(error.attemptsLeft)}
                  </Typography>
                )}
                <Typography data-testid="network-reversal-consent-resends">
                  {msg.sendsLeft(challenge.sendsLeft)}
                </Typography>
                {!expiry && (
                  <Alert severity="warning" data-testid="network-reversal-consent-expired">
                    {msg.expired}
                  </Alert>
                )}
              </>
            )}
            {(failedDelivery ||
              limitReached ||
              error?.code === "OTP_EXPIRED" ||
              error?.code === "OTP_RESEND_COOLDOWN") && (
              <Alert severity="warning" data-testid="network-reversal-consent-error">
                {failedDelivery ?? error?.message}
              </Alert>
            )}
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {challenge && (
                <Button
                  type="submit"
                  variant="contained"
                  disabled={!canVerify}
                  data-testid="network-reversal-consent-verify"
                >
                  {msg.verify}
                </Button>
              )}
              <Button
                type="button"
                disabled={!canResend}
                data-testid="network-reversal-consent-resend"
                onClick={() => void sendCode()}
              >
                {cooldown ? msg.cooldown(cooldown) : msg.resend}
              </Button>
              <Button
                type="button"
                disabled={busy}
                data-testid="network-reversal-consent-cancel"
                onClick={() => {
                  setOpen(false);
                  setCode("");
                }}
              >
                {msg.cancel}
              </Button>
            </Stack>
          </Stack>
        ) : (
          <Button
            variant="outlined"
            disabled={busy}
            data-testid={
              consent.accepted
                ? "network-reversal-consent-withdraw"
                : "network-reversal-consent-accept"
            }
            onClick={() => {
              if (consent.accepted) void submit(false);
              else if (challenge || !canResend) setOpen(true);
              else void sendCode();
            }}
          >
            {consent.accepted ? msg.withdraw : msg.accept}
          </Button>
        )}
        {status !== undefined && (
          <Alert severity="success" data-testid="network-reversal-consent-updated">
            {status ? msg.accepted : msg.withdrawn}
          </Alert>
        )}
        {dialogError && (
          <ApiOutcomeDialog
            open
            testId="network-reversal-consent-feedback"
            severity="error"
            title={msg.title}
            message={error.message}
            support={support(undefined, error.requestId)}
            onClose={() => setError(undefined)}
          />
        )}
      </Stack>
    </Panel>
  );
}
