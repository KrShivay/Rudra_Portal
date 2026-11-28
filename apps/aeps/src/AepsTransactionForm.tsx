import { useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { Checkbox, FormControlLabel, FormHelperText, TextField } from "@mui/material";
import { createTransaction, reportApiError, type createApiStore } from "@rd/api-client";
import { ServicePageLayout } from "@rd/history";
import { describeApiError, isInlineApiError, useMoneyForm } from "@rd/platform";
import {
  AadhaarField,
  aadhaarError,
  formColumnSx,
  Alert,
  Amount,
  Box,
  Button,
  formatIst,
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
import CustomerFingerprint from "./CustomerFingerprint";
import {
  amountLabel,
  customerConsent,
  digitsOnly,
  parseRupees,
  problemCode,
  takesAmount,
} from "./aeps";
import type { AepsBank, AepsKind, BiometricProof } from "./api";

type AepsDetails = BiometricProof & {
  kind: AepsKind;
  aadhaar: string;
  iin: string;
  customerMobile: string;
  consent: true;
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
const customerFields = {
  bank: "details.iin",
  mobile: "details.customerMobile",
  aadhaar: "details.aadhaar",
  rupees: "amount",
  consent: "details.consent",
} satisfies Record<keyof Customer, string>;

function getFieldErrors(error: unknown): FieldErrors {
  if (!isInlineApiError(error)) return {};
  const fields = (error as { data?: { fieldErrors?: Record<string, unknown> } }).data?.fieldErrors;
  const errors: FieldErrors = {};
  for (const field of Object.keys(customerFields) as (keyof Customer)[]) {
    const message = fields?.[customerFields[field]];
    if (typeof message === "string") errors[field] = message;
  }
  return errors;
}

export function AepsTransactionForm({
  kind,
  validUntil,
  onBusyChange,
  onAuthenticationRequired,
}: {
  kind: AepsKind;
  validUntil: string;
  onBusyChange: (busy: boolean) => void;
  onAuthenticationRequired: () => void;
}) {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const { notify } = useToast();
  const [customer, setCustomer] = useState(emptyCustomer);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [step, setStep] = useState(0);
  const [closed, setClosed] = useState(false);
  const details = useRef<AepsDetails>();
  const failure = useRef<Failure>();
  const notified = useRef<string>();
  const { bank, mobile, aadhaar, rupees, consent } = customer;
  const amount = takesAmount(kind) ? parseRupees(rupees) : 0;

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
      const fields = getFieldErrors(error);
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
        setErrors(fields);
        setStep(0);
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

  const busy = money.pending || money.dialogProps.open;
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
    (failure.current === "locked" ||
      failure.current === "toast" ||
      failure.current === "uncertain" ||
      failure.current === "cooldown")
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

  function change<K extends keyof Customer>(field: K, value: Customer[K]) {
    setCustomer((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validateCustomer() {
    const next = {
      bank: bank ? undefined : "Choose the customer's bank.",
      mobile: /^\d{10}$/.test(mobile) ? undefined : "Enter the 10-digit customer mobile number.",
      aadhaar: aadhaarError(aadhaar),
      rupees:
        amount === undefined
          ? "Enter an amount greater than ₹0 with up to two decimal places."
          : undefined,
      consent: consent ? undefined : "Consent is required to continue.",
    };
    setErrors(next);
    return Object.values(next).every((message) => !message);
  }

  function clearAttempt() {
    details.current = undefined;
    failure.current = undefined;
    money.reset();
  }

  function goToCustomer() {
    clearAttempt();
    setStep(0);
  }

  function startCapture(proof: BiometricProof) {
    if (busy || finished || !bank || !aadhaar || !consent || amount === undefined) return;
    if (Date.parse(validUntil) <= Date.now()) {
      onAuthenticationRequired();
      return;
    }
    clearAttempt();
    details.current = {
      ...proof,
      kind,
      aadhaar,
      iin: bank.iin,
      customerMobile: mobile,
      consent: true,
    };
    money.start({ amount });
  }

  function startNew() {
    clearAttempt();
    setCustomer(emptyCustomer);
    setErrors({});
    setStep(0);
    setClosed(false);
  }

  const form = (
    <Paper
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
      <StepperForm
        activeStep={step}
        keyboardShortcuts
        onStepChange={(next) => (next === 0 ? goToCustomer() : setStep(next))}
        onSubmit={() => {
          if (amount !== undefined && details.current) money.start({ amount });
        }}
        submitLabel="Retry with TPIN"
        completedSteps={
          step === 1 &&
          bank && (
            <SummaryCard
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
        busy={busy || (failure.current === "cooldown" && Boolean(money.error))}
        hideActions={step === 1 && (busy || finished || !details.current)}
        steps={[
          {
            label: "Customer",
            validate: validateCustomer,
            content: (
              <Box
                sx={{
                  ...formColumnSx,
                  gap: 1.5,
                }}
              >
                <AadhaarField
                  value={aadhaar}
                  onChange={(value) => change("aadhaar", value)}
                  error={errors.aadhaar}
                />
                <TextField
                  label="Customer mobile number"
                  value={mobile}
                  onChange={(event) => change("mobile", digitsOnly(event.target.value, 10))}
                  error={Boolean(errors.mobile)}
                  helperText={errors.mobile}
                  inputProps={{ inputMode: "numeric", autoComplete: "off" }}
                />
                <BankField
                  bank={bank}
                  onChange={(value) => change("bank", value)}
                  error={errors.bank}
                />
                {takesAmount(kind) && (
                  <PaymentAmountField
                    size="small"
                    value={rupees}
                    onChange={(event) => change("rupees", event.target.value)}
                    error={Boolean(errors.rupees)}
                    helperText={errors.rupees}
                  />
                )}
                <Box sx={{ gridColumn: "1 / -1" }}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={consent}
                        onChange={(event) => change("consent", event.target.checked)}
                      />
                    }
                    label={customerConsent}
                  />
                  {errors.consent && <FormHelperText error>{errors.consent}</FormHelperText>}
                </Box>
              </Box>
            ),
          },
          {
            label: "Fingerprint",
            content: (
              <Stack spacing={1.5}>
                {amount !== undefined && amount > 0 && (
                  <Typography>Wallet credit: {amountLabel(amount)}</Typography>
                )}
                {money.pending && !money.dialogProps.open && (
                  <Typography role="status">Waiting to retry…</Typography>
                )}
                {!busy && !finished && !details.current && failure.current !== "locked" && (
                  <CustomerFingerprint onCapture={startCapture} />
                )}
                {!busy && failure.current === "uncertain" && !finished && (
                  <Alert severity="warning">
                    The transaction status is unknown and no transaction ID was returned. Retry this
                    same request with a fresh TPIN or check Today before trying again.
                    {kind === "withdrawal" && <Typography>{waitForCashConfirmation}</Typography>}
                  </Alert>
                )}
                {!busy && closed && unresolved && (
                  <>
                    {kind === "withdrawal" && (
                      <Alert severity="warning">{waitForCashConfirmation}</Alert>
                    )}
                    <Button
                      variant="contained"
                      onClick={() => setClosed(false)}
                      sx={{ alignSelf: { sm: "flex-start" } }}
                    >
                      {money.result ? "Check status" : "View result"}
                    </Button>
                  </>
                )}
                {!busy && (finished || !details.current) && (
                  <Button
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
    </Paper>
  );

  return (
    <ServicePageLayout
      service="aeps"
      recentLimit={3}
      payment={{}}
      rules={[
        ["Agent authentication", <StatusBadge status="success" label="Active" />],
        ["Valid until", formatIst(validUntil)],
      ]}
      form={form}
    />
  );
}
