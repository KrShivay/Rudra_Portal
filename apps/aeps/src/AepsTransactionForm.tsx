import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { useDispatch } from "react-redux";
import { Checkbox, Chip, FormControlLabel, FormHelperText, TextField } from "@mui/material";
import {
  createTransaction,
  reportApiError,
  useGetAepsLimitsQuery,
  useStartAepsIntentMutation,
  type StartAepsIntentApiResponse,
  type createApiStore,
} from "@rd/api-client";
import { ServicePageLayout } from "@rd/history";
import {
  describeApiError,
  extractFieldErrors,
  useLanguage,
  useLeaveGuard,
  useMoneyForm,
} from "@rd/platform";
import {
  AadhaarField,
  aadhaarError,
  formColumnSx,
  Alert,
  Amount,
  Box,
  Button,
  focusFirstError,
  formatDateTime,
  maskPaymentAccount,
  monoSx,
  Paper,
  PaymentAmountField,
  ServiceIcon,
  Stack,
  StatusBadge,
  StepperForm,
  SummaryCard,
  TpinDialog,
  Typography,
  useToast,
} from "@rd/ui";
import { AepsResultDialog, waitForCashConfirmation, type SubmissionError } from "./AepsResult";
import { BankField } from "./BankField";
import { AepsProofs } from "./AepsProofs";
import {
  amountLabel,
  customerConsent,
  digitsOnly,
  parseRupees,
  problemCode,
  takesAmount,
} from "./aeps";
import type { AepsBank, AepsKind, BiometricProof } from "./api";
import { aepsMessages } from "./messages";

type AepsDetails = BiometricProof & {
  kind: AepsKind;
  aadhaar: string;
  iin: string;
  customerMobile: string;
  consent: true;
  intentId?: string;
  agentCapture?: BiometricProof;
};

type Customer = {
  bank: AepsBank | null;
  mobile: string;
  aadhaar: string;
  rupees: string;
  consent: boolean;
};
type FieldErrors = Partial<Record<keyof Customer, string>>;
type Failure = "uncertain" | "toast" | "cooldown" | "locked" | "inline" | "final";
const emptyCustomer: Customer = { bank: null, mobile: "", aadhaar: "", rupees: "", consent: false };
const serverFieldMap = {
  iin: "bank",
  customerMobile: "mobile",
  "details.iin": "bank",
  "details.customerMobile": "mobile",
  "details.aadhaar": "aadhaar",
  amount: "rupees",
  "details.consent": "consent",
} satisfies Record<string, keyof Customer>;

export function AepsTransactionForm({
  kind,
  authenticated,
  validUntil,
  onBusyChange,
  onAuthenticationRequired,
}: {
  kind: AepsKind;
  authenticated: boolean;
  validUntil?: string;
  onBusyChange: (busy: boolean) => void;
  onAuthenticationRequired: () => void;
}) {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const { language } = useLanguage();
  const msg = aepsMessages[language];
  const { notify } = useToast();
  const [customer, setCustomer] = useState(emptyCustomer);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [focusTick, setFocusTick] = useState(0);
  const formRef = useRef<HTMLDivElement>(null);
  const [intent, setIntent] = useState<StartAepsIntentApiResponse>();
  const [intentError, setIntentError] = useState<string>();
  const [proofBusy, setProofBusy] = useState(false);
  const [startIntent, starting] = useStartAepsIntentMutation();
  const limits = useGetAepsLimitsQuery(undefined, {
    skip: !takesAmount(kind),
    refetchOnMountOrArgChange: true,
  });
  const [step, setStep] = useState(0);
  const [closed, setClosed] = useState(false);
  const details = useRef<AepsDetails>();
  const failure = useRef<Failure>();
  const notified = useRef<string>();
  const { bank, mobile, aadhaar, rupees, consent } = customer;
  const amount = takesAmount(kind) ? parseRupees(rupees) : 0;

  const config = limits.currentData;
  const amountStep = config && (config.bankSteps[bank?.iin ?? ""] ?? config.step);
  const bounds =
    config && amountStep
      ? ([
          amountLabel(config.minAmount),
          amountLabel(config.maxAmount),
          amountLabel(amountStep),
        ] as const)
      : undefined;

  // Keep the proof out of the persisted form and Redux, including while retrying the same request.
  const money = useMoneyForm<{ amount: number }>(async ({ body, idempotencyKey }) => {
    const proof = details.current;
    if (!proof) throw new Error("Capture the customer's fingerprint again.");
    setCustomer((current) => ({ ...current, aadhaar: "", consent: false }));
    const previousFailure = failure.current;
    failure.current = undefined;
    try {
      const view = await dispatch(
        createTransaction({
          body: { ...body, service: "aeps", details: proof },
          idempotencyKey,
        }),
      );
      details.current = undefined;
      return view;
    } catch (error) {
      const code = problemCode(error);
      const problem = error as { originalStatus?: number; status?: number | string } | undefined;
      const status = problem?.originalStatus ?? problem?.status;
      const fields = extractFieldErrors(error, serverFieldMap) ?? {};
      if (code === "AGENT_AUTH_REQUIRED") {
        reportApiError(error, { endpointName: "createTransaction" });
        // Drop any captured PID/attempt state before re-authenticating; return to Customer since Aadhaar was cleared on submit.
        goToCustomer();
        onAuthenticationRequired();
      } else if (code === "TPIN_LOCKED") {
        failure.current = "locked";
      } else if (code === "MONEY_COOLDOWN") {
        failure.current = describeApiError(error).retryAfter ? "cooldown" : "toast";
      } else if (typeof status !== "number" || status >= 500 || code === "REQUEST_IN_PROGRESS") {
        failure.current = "uncertain";
      } else if (status === 429) {
        failure.current = "toast";
      } else if (Object.keys(fields).length) {
        failure.current = "inline";
        setIntent(undefined);
        setErrors(fields);
        setStep(0);
        setFocusTick((t) => t + 1);
      } else if (code === "TPIN_INVALID") {
        if (previousFailure === "uncertain") failure.current = previousFailure;
      } else {
        failure.current = "final";
      }
      if (
        failure.current === "locked" ||
        failure.current === "inline" ||
        failure.current === "final"
      ) {
        details.current = undefined;
      }
      throw error;
    }
  });

  const busy = money.pending || money.dialogProps.open || starting.isLoading || proofBusy;
  const hasCreatedResult = Boolean(money.result);
  const leaveGuard = useLeaveGuard(
    !hasCreatedResult &&
      (busy ||
        step > 0 ||
        Boolean(bank) ||
        mobile.length > 0 ||
        aadhaar.length > 0 ||
        rupees.length > 0),
    {
      title: "Leave this transaction?",
      message: "Your entered AePS details will be lost if you leave now.",
      blockSearch: true,
    },
  );
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  useEffect(
    () => () => {
      details.current = undefined;
    },
    [],
  );

  // The shared hook exposes its processing message but does not expose the phase.
  const processing = money.error === "Your transaction is still processing.";
  const toastError =
    !busy &&
    !processing &&
    money.error &&
    (failure.current === "locked" || failure.current === "toast" || failure.current === "cooldown")
      ? money.error
      : undefined;
  useEffect(() => {
    if (processing) details.current = undefined;
    if (toastError && toastError !== notified.current) notify({ message: toastError });
    notified.current = toastError;
  }, [notify, processing, toastError]);

  const submissionError: SubmissionError | undefined = processing
    ? {
        status: "pending",
        message:
          "We couldn't confirm the transaction and don't have a transaction ID yet. Check Today before trying again.",
      }
    : failure.current === "final" && money.error
      ? { status: "failed", message: money.error }
      : undefined;
  const finished = Boolean(money.result || submissionError);
  const unresolved = money.result?.state === "pending" || submissionError?.status === "pending";

  useEffect(() => {
    if (focusTick === 0) return;
    focusFirstError(formRef.current, Object.keys(errors));
  }, [focusTick, errors]);

  function change<K extends keyof Customer>(field: K, value: Customer[K]) {
    setCustomer((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function validateCustomer() {
    setIntentError(undefined);
    const next = {
      bank: bank ? undefined : msg.bankRequired,
      mobile: /^\d{10}$/.test(mobile) ? undefined : msg.mobileRequired,
      aadhaar: aadhaarError(aadhaar),
      rupees:
        amount === undefined
          ? msg.amountInvalid
          : bounds &&
              config &&
              amountStep &&
              (amount < config.minAmount || amount > config.maxAmount || amount % amountStep !== 0)
            ? msg.amountRange(...bounds)
            : undefined,
      consent: consent ? undefined : msg.consentRequired,
    };
    setErrors(next);
    const valid = Object.values(next).every((message) => !message);
    if (!valid) setFocusTick((t) => t + 1);
    if (!valid || !bank || amount === undefined || !authenticated) return false;
    if (!takesAmount(kind)) return true;
    if (!config) return false;
    try {
      setIntent(
        await startIntent({
          body: { kind, amount, iin: bank.iin, customerMobile: mobile },
        }).unwrap(),
      );
      return true;
    } catch (error) {
      const fields = extractFieldErrors(error, serverFieldMap);
      if (fields) {
        setErrors(fields);
        setFocusTick((tick) => tick + 1);
      } else if (problemCode(error) === "AGENT_AUTH_REQUIRED") onAuthenticationRequired();
      else setIntentError(describeApiError(error).message);
      return false;
    }
  }

  function clearAttempt() {
    details.current = undefined;
    failure.current = undefined;
    money.reset();
  }

  function goToCustomer() {
    setIntent(undefined);
    setIntentError(undefined);
    clearAttempt();
    setStep(0);
  }

  function startCapture(proof: BiometricProof, agentCapture?: BiometricProof) {
    if (busy || finished || !bank || !aadhaar || !consent || amount === undefined) return;
    if (!authenticated || !validUntil || Date.parse(validUntil) <= Date.now()) {
      onAuthenticationRequired();
      return;
    }
    clearAttempt();
    details.current = {
      ...proof,
      ...(intent && { intentId: intent.intentId }),
      ...(agentCapture && { agentCapture }),
      kind,
      aadhaar,
      iin: bank.iin,
      customerMobile: mobile,
      consent: true,
    };
    money.start({ amount });
  }

  function startNew() {
    setIntent(undefined);
    setIntentError(undefined);
    clearAttempt();
    setCustomer(emptyCustomer);
    setErrors({});
    setStep(0);
    setClosed(false);
  }

  const form = (
    <Paper
      data-testid="aeps-transaction"
      variant="outlined"
      sx={{
        p: { xs: 2, sm: 2.5 },
        minWidth: 0,
        "& > .MuiStack-root > div.MuiStack-root:last-child": {
          flexDirection: { xs: "column", sm: "row" },
        },
        "& .rd-biometric-actions > :is(button, a)": { width: { xs: "100%", sm: "auto" } },
      }}
    >
      {!authenticated && (
        <Alert
          severity="info"
          data-testid="aeps-transaction-auth-required"
          sx={{ mb: 2 }}
          action={
            <Button
              testId="aeps-transaction-authenticate"
              color="inherit"
              size="small"
              onClick={onAuthenticationRequired}
            >
              {msg.authenticateForToday}
            </Button>
          }
        >
          {msg.authenticateBanner}
        </Alert>
      )}
      <StepperForm
        testId="aeps-transaction-form"
        activeStep={step}
        headingAction={
          <Chip
            data-testid="aeps-active-service"
            label={msg.kindLabels[kind]}
            color="primary"
            variant="outlined"
            size="small"
          />
        }
        keyboardShortcuts
        onStepChange={(next) => (next === 0 ? goToCustomer() : setStep(next))}
        onSubmit={() => {
          if (amount !== undefined && details.current) money.start({ amount });
        }}
        submitLabel="Retry with TPIN"
        submitDisabled={!authenticated}
        completedSteps={
          step === 1 &&
          bank && (
            <SummaryCard
              testId="aeps-customer-summary"
              title="Customer"
              name={bank.name}
              avatar={<ServiceIcon name="settlement" />}
              detail={
                <Stack direction="row" gap={1.5} flexWrap="wrap">
                  <Box component="span" sx={monoSx}>
                    Customer mobile {maskPaymentAccount(mobile)}
                  </Box>
                  {amount ? <Amount value={amount / 100} /> : null}
                </Stack>
              }
              onChange={goToCustomer}
              changeDisabled={
                busy ||
                finished ||
                failure.current === "locked" ||
                failure.current === "uncertain" ||
                Boolean(money.error && failure.current === "cooldown")
              }
            />
          )
        }
        busy={
          busy ||
          (failure.current === "cooldown" && Boolean(money.error)) ||
          (!authenticated && step === 0)
        }
        hideActions={step === 1 && (busy || finished || !details.current)}
        steps={[
          {
            label: "Customer",
            validate: validateCustomer,
            content: (
              <Box
                ref={formRef}
                data-testid="aeps-customer-form"
                sx={{
                  ...formColumnSx,
                  gap: 1.5,
                }}
              >
                <AadhaarField
                  testId="aeps-customer-aadhaar"
                  value={aadhaar}
                  onChange={(value) => change("aadhaar", value)}
                  error={errors.aadhaar}
                />
                <TextField
                  data-testid="aeps-customer-mobile-field"
                  name="mobile"
                  label="Customer mobile number"
                  value={mobile}
                  onChange={(event) => change("mobile", digitsOnly(event.target.value, 10))}
                  error={Boolean(errors.mobile)}
                  helperText={errors.mobile}
                  inputProps={{
                    inputMode: "numeric",
                    autoComplete: "off",
                    "data-testid": "aeps-customer-mobile",
                  }}
                />
                <BankField
                  bank={bank}
                  onChange={(value) => change("bank", value)}
                  error={errors.bank}
                />
                {takesAmount(kind) && (
                  <PaymentAmountField
                    testId="aeps-customer-amount"
                    name="rupees"
                    size="small"
                    value={rupees}
                    onChange={(event) => change("rupees", event.target.value)}
                    error={Boolean(errors.rupees)}
                    helperText={errors.rupees ?? (bounds && msg.amountLimits(...bounds))}
                  />
                )}
                <Box sx={{ gridColumn: "1 / -1" }}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        data-testid="aeps-customer-consent-control"
                        name="consent"
                        checked={consent}
                        inputProps={
                          {
                            "aria-invalid": Boolean(errors.consent) || undefined,
                            "data-testid": "aeps-customer-consent",
                          } as InputHTMLAttributes<HTMLInputElement>
                        }
                        onChange={(event) => change("consent", event.target.checked)}
                      />
                    }
                    label={customerConsent}
                  />
                  {errors.consent && (
                    <FormHelperText error data-testid="aeps-customer-consent-error">
                      {errors.consent}
                    </FormHelperText>
                  )}
                </Box>
                {takesAmount(kind) && !config && (
                  <Alert
                    data-testid={limits.isError ? "aeps-limits-error" : "aeps-limits-loading"}
                    severity={limits.isError ? "warning" : "info"}
                    action={
                      limits.isError ? (
                        <Button testId="aeps-limits-retry" onClick={() => void limits.refetch()}>
                          {msg.retry}
                        </Button>
                      ) : undefined
                    }
                  >
                    {limits.isError ? msg.limitsUnavailable : msg.limitsLoading}
                  </Alert>
                )}
                {intentError && (
                  <Alert severity="error" data-testid="aeps-intent-error">
                    {intentError}
                  </Alert>
                )}
                {!authenticated && (
                  <Alert
                    severity="info"
                    data-testid="aeps-customer-auth-required"
                    sx={{ gridColumn: "1 / -1" }}
                    action={
                      <Button
                        testId="aeps-customer-authenticate"
                        variant="contained"
                        size="small"
                        onClick={onAuthenticationRequired}
                      >
                        {msg.authenticateForToday}
                      </Button>
                    }
                  >
                    {msg.agentAuthRequiredForNext}
                  </Alert>
                )}
              </Box>
            ),
          },
          {
            label: "Fingerprint",
            content: (
              <Stack spacing={1.5} data-testid="aeps-fingerprint-step">
                {amount !== undefined && amount > 0 && (
                  <Typography>
                    {kind === "cash_deposit"
                      ? msg.walletDebit(amountLabel(amount))
                      : `Wallet credit: ${amountLabel(amount)}`}
                  </Typography>
                )}
                {money.pending && !money.dialogProps.open && (
                  <Typography role="status" data-testid="aeps-transaction-retry-loading">
                    Waiting to retry…
                  </Typography>
                )}
                {!money.pending &&
                  !money.dialogProps.open &&
                  !finished &&
                  !details.current &&
                  failure.current !== "locked" && (
                    <AepsProofs
                      intent={intent}
                      authenticated={authenticated}
                      onAuthenticationRequired={onAuthenticationRequired}
                      onBusyChange={setProofBusy}
                      onCapture={startCapture}
                    />
                  )}
                {!busy && failure.current === "uncertain" && !finished && (
                  <Alert severity="warning" data-testid="aeps-transaction-unknown">
                    The transaction status is unknown and no transaction ID was returned. Retry this
                    same request with a fresh TPIN or check Today before trying again.
                    {kind === "withdrawal" && <Typography>{waitForCashConfirmation}</Typography>}
                  </Alert>
                )}
                {!busy && closed && unresolved && (
                  <>
                    {kind === "withdrawal" && (
                      <Alert severity="warning" data-testid="aeps-transaction-cash-warning">
                        {waitForCashConfirmation}
                      </Alert>
                    )}
                    <Button
                      variant="contained"
                      testId="aeps-transaction-reopen"
                      onClick={() => setClosed(false)}
                      sx={{ alignSelf: { sm: "flex-start" } }}
                    >
                      {money.result ? "Check status" : "View result"}
                    </Button>
                  </>
                )}
                {!busy && (finished || !details.current) && (
                  <Button
                    testId={
                      finished || failure.current === "locked"
                        ? "aeps-transaction-new"
                        : "aeps-transaction-back"
                    }
                    aria-keyshortcuts={
                      !finished && failure.current !== "locked" ? "Escape" : undefined
                    }
                    variant={
                      unresolved
                        ? "outlined"
                        : finished || failure.current === "locked"
                          ? "contained"
                          : "text"
                    }
                    onClick={finished || failure.current === "locked" ? startNew : goToCustomer}
                    sx={{ alignSelf: { sm: "flex-start" } }}
                  >
                    {finished || failure.current === "locked" ? "New transaction" : "Back"}
                  </Button>
                )}
              </Stack>
            ),
          },
        ]}
      />
      <TpinDialog
        {...money.dialogProps}
        testId="aeps-transaction-tpin"
        onCancel={() => {
          if (failure.current === "uncertain") money.dialogProps.onCancel();
          else if (aadhaar) clearAttempt();
          else goToCustomer();
        }}
        amountLabel={amount ? amountLabel(amount) : undefined}
      />
      {finished && !closed && amount !== undefined && (
        <AepsResultDialog
          kind={kind}
          amount={amount}
          initial={money.result}
          error={submissionError}
          onClose={() => setClosed(true)}
          onNew={startNew}
        />
      )}
      {leaveGuard}
    </Paper>
  );

  return (
    <ServicePageLayout
      service="aeps"
      recentLimit={3}
      payment={{}}
      rules={
        authenticated && validUntil
          ? [
              ["Agent authentication", <StatusBadge status="success" label="Active" />],
              ["Valid until", formatDateTime(validUntil)],
            ]
          : [["Agent authentication", <StatusBadge status="pending" label="Required" />]]
      }
      form={form}
    />
  );
}
