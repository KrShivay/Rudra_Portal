import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Checkbox, FormControlLabel, TextField } from "@mui/material";
import { useDispatch } from "react-redux";
import { Link } from "react-router-dom";
import { type createApiStore, useQuoteUpiMutation, type QuoteUpiApiResponse } from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage, useLeaveGuard } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  KeyValueList,
  monoSx,
  Paper,
  PaymentAmountField,
  QuickAmounts,
  ServiceIcon,
  Stack,
  StepperForm,
  SummaryCard,
  Typography,
  TpinDialog,
  useFieldErrors,
} from "@rd/ui";
import { createQr } from "./createQr";
import { useQrSubmit } from "./useQrSubmit";
import { upiMessages } from "./messages";
import {
  amountLabel,
  formColumns,
  parseRupees,
  validMobile,
  type Collection,
  type Limits,
} from "./upi";

type Quote = QuoteUpiApiResponse;
const steps = [
  "Enter the customer's mobile number and the amount.",
  "The customer scans the QR with any UPI app and pays.",
  "When the payment is confirmed, give the cash.",
];

export function Withdraw({
  limits,
  frame,
  onCreated,
  initialAmount,
}: {
  limits: Limits;
  initialAmount?: number;
  frame: (form: ReactNode, preview?: { label: string; delta: number }) => ReactNode;
  onCreated: (collection: Collection) => void;
}) {
  const [step, setStep] = useState(0);
  const [mobile, setMobile] = useState("");
  const [amount, setAmount] = useState(() =>
    initialAmount === undefined ? "" : String(initialAmount / 100),
  );
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const {
    formRef,
    errorFor,
    helperFor,
    validate,
    showErrors,
    setFieldError,
    clearError,
    clearAll,
  } = useFieldErrors<"mobile" | "amount" | "consent">();
  const [quote, setQuote] = useState<Quote>();
  const [consent, setConsent] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [getQuote, pricing] = useQuoteUpiMutation();
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const submit = useQrSubmit(
    async (tpin, key) => {
      if (!quote) return;
      const result = await dispatch(
        createQr(
          {
            kind: "withdraw",
            body: {
              amount: quote.amount,
              payable: quote.payable,
              customerMobile: mobile,
              consent: true,
              tpin,
            },
          },
          key,
        ),
      );
      onCreated(result);
    },
    (error) => {
      const mapped = extractFieldErrors(error, serverFieldMap);
      if (mapped) {
        if (mapped.mobile || mapped.amount) goTo(0, true);
        showErrors(mapped);
      } else setFailure(describeApiError(error).message);
    },
  );
  const unknownSubmission = submit.uncertain;
  const busy = pricing.isLoading || submit.dialog.open;
  const leaveGuard = useLeaveGuard(
    busy || unknownSubmission || step > 0 || mobile.length > 0 || amount.length > 0,
    {
      title: "Leave this withdrawal?",
      message: unknownSubmission
        ? "This withdrawal's status is unknown. Check History before starting another."
        : "Your entered withdrawal details will be lost if you leave now.",
      blockSearch: true,
    },
  );
  const remaining = Math.max(0, limits.dailyMax - limits.dailyUsed);
  const effectiveMax =
    Math.floor(Math.min(remaining, limits.maxAmount) / limits.step) * limits.step;
  const belowMinimum = remaining < limits.minAmount;
  const limitNotice = belowMinimum
    ? remaining === 0
      ? msg.limitExhausted
      : msg.limitBelowMin(amountLabel(remaining), amountLabel(limits.minAmount))
    : undefined;
  const amountHelp = belowMinimum
    ? limitNotice
    : msg.amountHint(
        amountLabel(limits.minAmount),
        amountLabel(effectiveMax),
        amountLabel(limits.step),
        amountLabel(remaining),
      );

  const serverFieldMap = {
    customerMobile: "mobile",
    amount: "amount",
    consent: "consent",
  } as const;

  function goTo(next: number, keepErrors = false) {
    if (unknownSubmission && next === 0) return;
    if (!keepErrors) clearAll();
    if (next === 0) {
      setQuote(undefined);
      setConsent(false);
      setFailure(undefined);
      submit.reset();
    }
    setStep(next);
  }

  async function review() {
    const paise = parseRupees(amount);
    setFailure(undefined);
    const ok = validate(() => ({
      mobile: !mobile ? msg.mobileRequired : validMobile(mobile) ? undefined : msg.mobileInvalid,
      amount: !amount.trim()
        ? msg.amountRequired
        : paise === undefined ||
            paise < limits.minAmount ||
            paise > limits.maxAmount ||
            paise % limits.step !== 0
          ? msg.amountRange(
              amountLabel(limits.minAmount),
              amountLabel(limits.maxAmount),
              amountLabel(limits.step),
            )
          : paise > remaining
            ? msg.amountRemaining(amountLabel(remaining))
            : undefined,
    }));
    if (!ok || paise === undefined) return false;
    const result = await getQuote({ body: { amount: paise, customerMobile: mobile } });
    if ("error" in result) {
      const mapped = extractFieldErrors(result.error, serverFieldMap);
      if (mapped) showErrors(mapped);
      else setFailure(describeApiError(result.error).message);
      return false;
    }
    submit.reset();
    setQuote(result.data);
    return true;
  }

  function validateConsent() {
    return validate(() => ({
      consent: consent ? undefined : msg.consentRequired,
    }));
  }

  const form = (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <StepperForm
        testId="upi-withdraw"
        activeStep={step}
        keyboardShortcuts
        onStepChange={goTo}
        onSubmit={() => {
          setFailure(undefined);
          submit.open();
        }}
        submitLabel={msg.generateQr}
        nextLabel="Review"
        busy={busy}
        completedSteps={
          step > 0 && (
            <SummaryCard
              testId="upi-withdraw-summary"
              title="Customer & amount"
              name={amountLabel(quote?.amount ?? 0)}
              avatar={<ServiceIcon name="qr" />}
              detail={
                <Box component="span" sx={monoSx}>
                  {mobile}
                </Box>
              }
              onChange={() => goTo(0)}
              changeDisabled={busy || unknownSubmission}
            />
          )
        }
        steps={[
          {
            label: "Customer & amount",
            validate: review,
            content: (
              <Stack
                ref={formRef}
                spacing={2}
                autoComplete="off"
                component="form"
                data-testid="upi-withdraw-form"
                noValidate
                onSubmit={(event) => event.preventDefault()}
              >
                {limitNotice && (
                  <Alert severity="warning" data-testid="upi-withdraw-limit-notice">
                    {limitNotice}
                  </Alert>
                )}
                <Box sx={formColumns}>
                  <TextField
                    data-testid="upi-withdraw-mobile-field"
                    name="mobile"
                    label="Customer mobile number"
                    autoComplete="off"
                    value={mobile}
                    disabled={busy}
                    onChange={(event) => {
                      const d = event.target.value
                        .replace(/\D/g, "")
                        .replace(/^0+/, "")
                        .replace(/^91(?=\d{10})/, "")
                        .slice(0, 10);
                      setMobile(d);
                      // Keep the digits; flag a wrong first digit at once instead of clearing.
                      if (d && !/^[6-9]/.test(d)) setFieldError("mobile", msg.mobileInvalid);
                      else clearError("mobile");
                    }}
                    inputProps={{
                      inputMode: "numeric",
                      maxLength: 16,
                      "data-testid": "upi-withdraw-mobile",
                    }}
                    error={errorFor("mobile")}
                    helperText={helperFor("mobile", "The customer who pays by UPI")}
                  />
                  <PaymentAmountField
                    testId="upi-withdraw-amount"
                    name="amount"
                    value={amount}
                    disabled={busy}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (/^\d*(\.\d{0,2})?$/.test(value)) setAmount(value);
                      clearError("amount");
                    }}
                    inputProps={{ inputMode: "decimal" }}
                    error={errorFor("amount")}
                    helperText={helperFor("amount", amountHelp)}
                  />
                </Box>
                <QuickAmounts
                  amounts={limits.quickAmounts}
                  value={parseRupees(amount)}
                  max={Math.min(remaining, limits.maxAmount)}
                  disabled={busy}
                  testId="upi-withdraw-quick-amounts"
                  onChange={(paise) => {
                    setAmount(String(paise / 100));
                    clearError("amount");
                  }}
                />
                {failure && (
                  <Alert severity="error" data-testid="upi-withdraw-error">
                    {failure}
                  </Alert>
                )}
              </Stack>
            ),
          },
          {
            label: "Review withdrawal",
            validate: validateConsent,
            content: quote && (
              <Stack ref={formRef} spacing={2} data-testid="upi-withdraw-review">
                <KeyValueList
                  rows={[
                    { label: "Customer mobile", value: mobile },
                    { label: "Cash to give", value: amountLabel(quote.amount) },
                    { label: "Customer fee", value: amountLabel(quote.fee) },
                    { label: "Customer pays on the QR", value: amountLabel(quote.payable) },
                    { label: "Your commission", value: amountLabel(quote.commission) },
                    { label: "Wallet credit", value: amountLabel(quote.walletCredit) },
                  ]}
                />
                <Box>
                  <FormControlLabel
                    control={
                      <Checkbox
                        data-testid="upi-withdraw-consent-control"
                        name="consent"
                        checked={consent}
                        disabled={busy}
                        inputProps={
                          {
                            "data-testid": "upi-withdraw-consent",
                            "aria-invalid": errorFor("consent") || undefined,
                          } as InputHTMLAttributes<HTMLInputElement>
                        }
                        onChange={(event) => {
                          setConsent(event.target.checked);
                          clearError("consent");
                        }}
                      />
                    }
                    label={`The customer agrees to withdraw ${amountLabel(quote.amount)} in cash and to pay the fee of ${amountLabel(quote.fee)}.`}
                  />
                  {helperFor("consent") && (
                    <Typography variant="caption" color="error" display="block" sx={{ ml: 4 }}>
                      {helperFor("consent")}
                    </Typography>
                  )}
                </Box>
                {unknownSubmission && (
                  <Alert
                    severity="warning"
                    data-testid="upi-withdraw-unknown"
                    action={
                      <Button
                        testId="upi-withdraw-history"
                        component={Link}
                        to="/upi?tab=history"
                        size="small"
                      >
                        Check History
                      </Button>
                    }
                  >
                    The withdrawal status is unknown and no QR ID was returned. Do not start a new
                    withdrawal — check History or Reports before trying again, or retry the same
                    request.
                  </Alert>
                )}
                {failure && (
                  <Alert severity="error" data-testid="upi-withdraw-error">
                    {failure}
                  </Alert>
                )}
              </Stack>
            ),
          },
        ]}
      />
      <Box component="ol" sx={{ m: 0, mt: 2, pl: 2.5, color: "text.secondary" }}>
        {steps.map((step) => (
          <li key={step}>
            <Typography variant="body2" color="text.secondary">
              {step}
            </Typography>
          </li>
        ))}
      </Box>
      {submit.dialog.open && <TpinDialog {...submit.dialog} testId="upi-withdraw-tpin" />}
      {leaveGuard}
    </Paper>
  );

  return frame(
    form,
    quote ? { label: "After this withdrawal", delta: quote.walletCredit } : undefined,
  );
}
