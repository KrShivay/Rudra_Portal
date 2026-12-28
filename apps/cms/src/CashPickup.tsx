import { useEffect, useRef, useState } from "react";
import { TextField } from "@mui/material";
import { useStore } from "react-redux";
import {
  api,
  useFindCmsDepositionQuery,
  useGetCmsDepositionQuery,
  useInitiateCmsDepositionMutation,
  useLookupCmsEmployeeQuery,
  useQuoteCmsDepositionMutation,
  useResendCmsDepositionOtpMutation,
  useVerifyCmsDepositionMutation,
  type GetCmsDepositionApiResponse,
  type QuoteCmsDepositionApiResponse,
} from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage, useOutcomeSupport } from "@rd/platform";
import {
  amountInWords,
  ApiOutcomeDialog,
  Button,
  KeyValueList,
  Paper,
  Stack,
  TpinDialog,
  Typography,
  useFieldErrors,
  useRemainingSeconds,
} from "@rd/ui";
import { PaymentResult } from "./PaymentResult";
import { money } from "./payment";
import { pickupMessages } from "./pickup-messages";

function unknownOutcome(error: unknown) {
  const { status, data } = (error ?? {}) as { status?: number; data?: { code?: string } };
  return typeof status !== "number" || status >= 500 || data?.code === "REQUEST_IN_PROGRESS";
}

export function CashPickup({ active }: { active: boolean }) {
  const { language } = useLanguage();
  const msg = pickupMessages[language];
  const support = useOutcomeSupport();
  const store = useStore();
  const fields = useFieldErrors<"code" | "rupees" | "otp">();
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("");
  const [otp, setOtp] = useState("");
  const [quote, setQuote] = useState<QuoteCmsDepositionApiResponse>();
  const [dialog, setDialog] = useState(false);
  const [pinError, setPinError] = useState("");
  const [feedback, setFeedback] = useState<{
    message: string;
    requestId?: string;
    pending?: boolean;
  }>();
  const [deposition, setDeposition] = useState<GetCmsDepositionApiResponse>();
  const [trackingKey, setTrackingKey] = useState<string>();
  const [checkingUntil, setCheckingUntil] = useState(0);
  const key = useRef<string>();
  const inFlight = useRef(false);
  const employee = useLookupCmsEmployeeQuery(
    { code },
    {
      skip: code.length !== 7 || Boolean(deposition),
      refetchOnMountOrArgChange: true,
    },
  );
  const [getQuote, quoting] = useQuoteCmsDepositionMutation();
  const [initiate, initiating] = useInitiateCmsDepositionMutation();
  const [verify, verifying] = useVerifyCmsDepositionMutation();
  const [resend, resending] = useResendCmsDepositionOtpMutation();
  const byKey = useFindCmsDepositionQuery(
    { key: trackingKey ?? "" },
    {
      skip: !trackingKey,
      pollingInterval: 2000,
      refetchOnMountOrArgChange: true,
    },
  );
  const byId = useGetCmsDepositionQuery(
    { id: deposition?.id ?? "" },
    {
      skip: !checkingUntil || deposition?.status !== "pending",
      pollingInterval: 2000,
      refetchOnMountOrArgChange: true,
    },
  );
  const person = employee.currentData;
  const challenge = deposition?.challenge;
  const cooldown = useRemainingSeconds(Date.parse(challenge?.resendAt ?? "") || 0);
  const expires = useRemainingSeconds(Date.parse(challenge?.expiresAt ?? "") || 0);
  const checking = useRemainingSeconds(checkingUntil) > 0;
  const busy =
    quoting.isLoading || initiating.isLoading || verifying.isLoading || resending.isLoading;

  useEffect(() => {
    const result = byKey.currentData?.deposition;
    if (!result || !trackingKey) return;
    setDeposition(result);
    setTrackingKey(undefined);
    setFeedback(undefined);
    setDialog(false);
  }, [byKey.currentData, trackingKey]);

  useEffect(() => {
    const result = byId.currentData;
    if (!result || !challenge) return;
    const next = result.challenge;
    if (
      result.status === "pending" &&
      (!next ||
        (next.resendsLeft >= challenge.resendsLeft && next.attemptsLeft >= challenge.attemptsLeft))
    )
      return;
    setDeposition(result);
    setCheckingUntil(0);
    setFeedback(undefined);
  }, [byId.currentData, challenge]);

  useEffect(() => {
    if (deposition?.status === "success")
      store.dispatch(api.util.invalidateTags(["Cms", { type: "Transaction", id: "LIST" }]));
  }, [deposition?.status, store]);

  function reset() {
    key.current = undefined;
    setCode("");
    setAmount("");
    setOtp("");
    setQuote(undefined);
    setDialog(false);
    setPinError("");
    setDeposition(undefined);
    setCheckingUntil(0);
    setFeedback(undefined);
    fields.clearAll();
  }

  async function proceed() {
    if (busy || trackingKey || !person) return;
    if (!fields.validate(() => ({ rupees: amount ? undefined : msg.amountError }))) return;
    try {
      setQuote(await getQuote({ body: { employeeCode: code, rupees: Number(amount) } }).unwrap());
      setDialog(true);
    } catch (error) {
      const errors = extractFieldErrors<"rupees">(error);
      if (errors) fields.showErrors(errors);
      else setFeedback(describeApiError(error, language));
    }
  }

  async function submit(tpin: string) {
    if (inFlight.current || !quote) return;
    inFlight.current = true;
    setPinError("");
    const idempotencyKey = (key.current ??= crypto.randomUUID());
    try {
      const result = await initiate({
        "idempotency-key": idempotencyKey,
        body: {
          employeeCode: quote.employeeCode,
          rupees: quote.rupees,
          expectedTotal: quote.total,
          tpin,
        },
      }).unwrap();
      setDialog(false);
      if ("id" in result) {
        setDeposition(result);
        setTrackingKey(undefined);
      } else {
        setTrackingKey(idempotencyKey);
        setFeedback({ ...result, pending: true });
      }
    } catch (error) {
      const failure = describeApiError(error, language);
      const problem = (error as { data?: { code?: string } }).data?.code;
      if (problem?.startsWith("TPIN_")) setPinError(failure.message);
      else {
        setDialog(false);
        if (unknownOutcome(error) || trackingKey) {
          setTrackingKey(idempotencyKey);
          setFeedback({ message: msg.checking, requestId: failure.requestId, pending: true });
        } else {
          if (problem !== "SERVICE_NOT_ENABLED") key.current = undefined;
          const errors = extractFieldErrors<"rupees">(error);
          if (errors) fields.showErrors(errors);
          else setFeedback(failure);
        }
      }
    } finally {
      inFlight.current = false;
      initiating.reset();
    }
  }

  async function answer(sendAgain: boolean) {
    if (!deposition || !challenge || inFlight.current || checking) return;
    if (
      !sendAgain &&
      !fields.validate(() => ({ otp: otp.length === 6 ? undefined : msg.otpError }))
    )
      return;
    inFlight.current = true;
    setOtp("");
    fields.clearError("otp");
    try {
      const { id } = deposition;
      const { challengeId, attemptsLeft } = challenge;
      const result = await (
        sendAgain
          ? resend({ id, body: { challengeId } })
          : verify({ id, body: { challengeId, attemptsLeft, otp } })
      ).unwrap();
      if ("id" in result) {
        setDeposition(result);
        setCheckingUntil(0);
      } else {
        setCheckingUntil(Date.now() + 5000);
        setFeedback({ ...result, pending: true });
      }
    } catch (error) {
      const failure = describeApiError(error, language);
      if (unknownOutcome(error)) {
        setCheckingUntil(Date.now() + 5000);
        setFeedback({ message: msg.checking, requestId: failure.requestId, pending: true });
      } else {
        const errors = extractFieldErrors<"otp">(error);
        if (errors) fields.showErrors(errors);
        else setFeedback(failure);
      }
    } finally {
      inFlight.current = false;
      verifying.reset();
      resending.reset();
    }
  }

  if (!active) return null;
  const employeeError = employee.isError
    ? describeApiError(employee.error, language).message
    : undefined;
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, maxWidth: 560 }} data-testid="cms-pickup">
      <Stack
        component="form"
        autoComplete="off"
        noValidate
        spacing={2}
        ref={fields.formRef}
        data-testid="cms-pickup-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (challenge) {
            if (expires && !checking) void answer(false);
          } else if (!deposition && !person) {
            fields.validate(() => ({ code: code.length === 7 ? employeeError : msg.employeeCode }));
          } else void proceed();
        }}
      >
        {!deposition && (
          <>
            <TextField
              data-testid="cms-pickup-employee-field"
              label={msg.employeeId}
              value={code}
              error={Boolean(fields.errorFor("code") || employeeError)}
              helperText={fields.helperFor("code") || employeeError}
              disabled={Boolean(person || trackingKey) || busy}
              inputProps={{
                inputMode: "numeric",
                maxLength: 7,
                name: "code",
                "data-testid": "cms-pickup-employee-input",
              }}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, "").slice(0, 7));
                fields.clearError("code");
              }}
            />
            {employee.isFetching && (
              <Typography role="status" data-testid="cms-pickup-lookup">
                {msg.lookup}
              </Typography>
            )}
            {person && (
              <>
                <Stack data-testid="cms-pickup-employee">
                  <KeyValueList
                    rows={[
                      { label: msg.name, value: person.name },
                      { label: msg.branch, value: person.branch },
                      { label: msg.hub, value: person.hub },
                      { label: msg.state, value: person.state },
                      { label: msg.mobile, value: person.maskedMobile },
                    ]}
                  />
                </Stack>
                <TextField
                  data-testid="cms-pickup-amount-field"
                  label={msg.amount}
                  value={amount}
                  disabled={Boolean(trackingKey) || busy}
                  error={Boolean(fields.errorFor("rupees"))}
                  helperText={
                    fields.helperFor("rupees") || (amount && amountInWords(Number(amount) * 100))
                  }
                  inputProps={{
                    inputMode: "numeric",
                    maxLength: 8,
                    name: "rupees",
                    "data-testid": "cms-pickup-amount-input",
                  }}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (/^\d{0,8}$/.test(value)) setAmount(value.replace(/^0+/, ""));
                    fields.clearError("rupees");
                  }}
                />
              </>
            )}
            <Stack direction="row" gap={1}>
              {person && !trackingKey && (
                <Button onClick={reset} disabled={busy} data-testid="cms-pickup-back">
                  {msg.back}
                </Button>
              )}
              {trackingKey ? (
                <Button
                  onClick={() => setDialog(true)}
                  disabled={busy}
                  data-testid="cms-pickup-retry"
                >
                  {msg.retry}
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="contained"
                  disabled={busy || employee.isFetching}
                  data-testid="cms-pickup-next"
                >
                  {msg.next}
                </Button>
              )}
            </Stack>
          </>
        )}
        {challenge && (
          <>
            <TextField
              data-testid="cms-pickup-otp-field"
              label={msg.otp}
              value={otp}
              type="password"
              disabled={!expires || busy || checking}
              inputProps={{
                inputMode: "numeric",
                maxLength: 6,
                name: "otp",
                "data-testid": "cms-pickup-otp-input",
              }}
              error={Boolean(
                fields.errorFor("otp") || deposition?.reason === "CMS_DEPOSITION_OTP_INVALID",
              )}
              helperText={
                fields.helperFor("otp") ||
                (!expires
                  ? msg.expired
                  : deposition?.reason === "CMS_DEPOSITION_OTP_INVALID"
                    ? deposition?.message
                    : undefined)
              }
              onChange={(event) => {
                setOtp(event.target.value.replace(/\D/g, "").slice(0, 6));
                fields.clearError("otp");
              }}
            />
            <Typography role="status" data-testid="cms-pickup-otp-attempts">
              {msg.attempts(challenge.attemptsLeft)}
            </Typography>
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button
                type="submit"
                variant="contained"
                disabled={busy || !expires || checking}
                data-testid="cms-pickup-otp-verify"
              >
                {msg.verify}
              </Button>
              <Button
                disabled={busy || checking || Boolean(cooldown) || !challenge.resendsLeft}
                onClick={() => void answer(true)}
                data-testid="cms-pickup-otp-resend"
              >
                {!challenge.resendsLeft
                  ? msg.resendLimit
                  : cooldown
                    ? msg.resendIn(cooldown)
                    : msg.resend}
              </Button>
              {!expires && !challenge.resendsLeft && !checkingUntil && (
                <Button onClick={reset} data-testid="cms-pickup-restart">
                  {msg.restart}
                </Button>
              )}
            </Stack>
          </>
        )}
        {(trackingKey || checking) && (
          <Typography role="status" data-testid="cms-pickup-pending">
            {msg.checking}
          </Typography>
        )}
      </Stack>
      <TpinDialog
        open={dialog}
        onSubmit={(tpin) => void submit(tpin)}
        onCancel={() => {
          setDialog(false);
          setPinError("");
        }}
        amountLabel={quote && `${msg.total} · ${money(quote.total)}`}
        busy={initiating.isLoading}
        error={pinError || undefined}
        testId="cms-pickup-tpin"
      />
      {feedback && (
        <ApiOutcomeDialog
          open
          testId="cms-pickup-outcome"
          title={msg.title}
          message={feedback.message}
          severity={feedback.pending ? "pending" : "error"}
          support={support(undefined, feedback.requestId)}
          onClose={() => setFeedback(undefined)}
        />
      )}
      {deposition && deposition.status !== "pending" && (
        <PaymentResult
          initial={deposition}
          invoice={deposition.status === "success"}
          onClose={reset}
        />
      )}
    </Paper>
  );
}
