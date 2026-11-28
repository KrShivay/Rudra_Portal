import { useRef, useState, type ReactNode } from "react";
import { Checkbox, FormControlLabel, TextField } from "@mui/material";
import { Link } from "react-router-dom";
import {
  useCreateUpiCollectionMutation,
  useQuoteUpiMutation,
  type QuoteUpiApiResponse,
} from "@rd/api-client";
import { describeApiError, isUnresolvedMoneyError } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  Chip,
  KeyValueList,
  monoSx,
  Paper,
  PaymentAmountField,
  ServiceIcon,
  Stack,
  StepperForm,
  SummaryCard,
  Typography,
} from "@rd/ui";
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
}: {
  limits: Limits;
  frame: (form: ReactNode, preview?: { label: string; delta: number }) => ReactNode;
  onCreated: (collection: Collection) => void;
}) {
  const [step, setStep] = useState(0);
  const [mobile, setMobile] = useState("");
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<{ mobile?: string; amount?: string }>({});
  const [quote, setQuote] = useState<Quote>();
  const [consent, setConsent] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [getQuote, pricing] = useQuoteUpiMutation();
  const [create, creating] = useCreateUpiCollectionMutation();
  // The same key is reused for a retry of the same request, so a lost response never makes two QRs.
  const key = useRef<string>();
  const busy = pricing.isLoading || creating.isLoading;
  const remaining = Math.max(0, limits.dailyMax - limits.dailyUsed);
  const stepRupees = limits.step / 100;

  function goTo(next: number) {
    if (next === 0) {
      setQuote(undefined);
      setConsent(false);
      setFailure(undefined);
      setUnknownSubmission(false);
      key.current = undefined;
    }
    setStep(next);
  }

  async function review() {
    const paise = parseRupees(amount);
    const next = {
      mobile: validMobile(mobile)
        ? undefined
        : "Enter a 10-digit mobile number starting with 6, 7, 8 or 9.",
      amount:
        paise === undefined ||
        paise < limits.minAmount ||
        paise > limits.maxAmount ||
        paise % limits.step !== 0
          ? `Enter an amount from ${amountLabel(limits.minAmount)} to ${amountLabel(limits.maxAmount)} in steps of ${amountLabel(limits.step)}.`
          : paise > remaining
            ? `Only ${amountLabel(remaining)} remains in your daily limit.`
            : undefined,
    };
    setErrors(next);
    setFailure(undefined);
    if (next.mobile || next.amount || paise === undefined) return false;
    const result = await getQuote({ body: { amount: paise, customerMobile: mobile } });
    if ("error" in result) {
      setFailure(describeApiError(result.error).message);
      return false;
    }
    key.current = undefined;
    setQuote(result.data);
    return true;
  }

  async function generate() {
    if (!quote || !consent) return;
    key.current ??= crypto.randomUUID();
    setFailure(undefined);
    const result = await create({
      "idempotency-key": key.current,
      body: {
        amount: quote.amount,
        payable: quote.payable,
        customerMobile: mobile,
        consent: true,
      },
    });
    if ("error" in result) {
      const status = (result.error as { status?: unknown }).status;
      // A rejection is final; only an unknown outcome keeps the key for the retry.
      if (typeof status === "number" && status < 500) key.current = undefined;
      if (isUnresolvedMoneyError(result.error)) {
        setUnknownSubmission(true);
        setFailure(undefined);
      } else {
        setUnknownSubmission(false);
        setFailure(describeApiError(result.error).message);
      }
      return;
    }
    key.current = undefined;
    setUnknownSubmission(false);
    onCreated(result.data);
  }

  const form = (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <StepperForm
        activeStep={step}
        keyboardShortcuts
        onStepChange={goTo}
        onSubmit={() => void generate()}
        submitLabel={creating.isLoading ? "Generating QR…" : "Generate QR"}
        submitDisabled={!consent}
        nextLabel={pricing.isLoading ? "Checking…" : "Review"}
        busy={busy}
        completedSteps={
          step > 0 && (
            <SummaryCard
              title="Customer & amount"
              name={amountLabel(quote?.amount ?? 0)}
              avatar={<ServiceIcon name="qr" />}
              detail={
                <Box component="span" sx={monoSx}>
                  {mobile}
                </Box>
              }
              onChange={() => goTo(0)}
              changeDisabled={busy}
            />
          )
        }
        steps={[
          {
            label: "Customer & amount",
            validate: review,
            content: (
              <Stack
                spacing={2}
                autoComplete="off"
                component="form"
                noValidate
                onSubmit={(event) => event.preventDefault()}
              >
                <Box sx={formColumns}>
                  <TextField
                    label="Customer mobile number"
                    autoComplete="off"
                    value={mobile}
                    disabled={busy}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, "").slice(0, 10);
                      setMobile(/^[6-9]/.test(digits) ? digits : "");
                      setErrors((current) => ({ ...current, mobile: undefined }));
                    }}
                    inputProps={{ inputMode: "numeric", maxLength: 10 }}
                    error={Boolean(errors.mobile)}
                    helperText={errors.mobile ?? "The customer who pays by UPI"}
                  />
                  <PaymentAmountField
                    value={amount}
                    disabled={busy}
                    onChange={(event) => {
                      setAmount(
                        event.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 6),
                      );
                      setErrors((current) => ({ ...current, amount: undefined }));
                    }}
                    inputProps={{ inputMode: "numeric", maxLength: 6 }}
                    error={Boolean(errors.amount)}
                    helperText={errors.amount ?? `Multiples of ₹${stepRupees}`}
                  />
                </Box>
                <Stack
                  direction="row"
                  flexWrap="wrap"
                  gap={1}
                  role="group"
                  aria-label="Quick amounts"
                >
                  {limits.quickAmounts.map((paise) => (
                    <Chip
                      key={paise}
                      label={amountLabel(paise)}
                      color={amount === String(paise / 100) ? "primary" : "default"}
                      variant={amount === String(paise / 100) ? "filled" : "outlined"}
                      aria-pressed={amount === String(paise / 100)}
                      disabled={busy || paise > remaining}
                      onClick={() => {
                        setAmount(String(paise / 100));
                        setErrors((current) => ({ ...current, amount: undefined }));
                      }}
                    />
                  ))}
                </Stack>
                {failure && <Alert severity="error">{failure}</Alert>}
              </Stack>
            ),
          },
          {
            label: "Review withdrawal",
            content: quote && (
              <Stack spacing={2}>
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
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={consent}
                      disabled={busy}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                  }
                  label={`The customer agrees to withdraw ${amountLabel(quote.amount)} in cash and to pay the fee of ${amountLabel(quote.fee)}.`}
                />
                {unknownSubmission && (
                  <Alert
                    severity="warning"
                    action={
                      <Button component={Link} to="/upi?tab=history" size="small">
                        Check History
                      </Button>
                    }
                  >
                    The withdrawal status is unknown and no QR ID was returned. Do not start a new
                    withdrawal — check History or Reports before trying again, or retry the same
                    request.
                  </Alert>
                )}
                {failure && <Alert severity="error">{failure}</Alert>}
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
    </Paper>
  );

  return frame(
    form,
    quote ? { label: "After this withdrawal", delta: quote.walletCredit } : undefined,
  );
}
