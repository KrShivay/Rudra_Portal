import { useRef, useState } from "react";
import { TextField } from "@mui/material";
import { Link } from "react-router-dom";
import {
  useGetWalletQuery,
  useFetchLicPolicyMutation,
  useListLicPaymentsQuery,
  usePayLicPremiumMutation,
  useQuoteLicPremiumMutation,
  type FetchLicPolicyApiArg,
  type FetchLicPolicyApiResponse,
  type QuoteLicPremiumApiResponse,
} from "@rd/api-client";
import { istToday, ServicePageLayout } from "@rd/history";
import {
  describeApiError,
  extractFieldErrors,
  isUnresolvedMoneyError,
  useLanguage,
  useLeaveGuard,
  WalletBalance,
} from "@rd/platform";

import {
  Alert,
  AmountBreakdown,
  Box,
  Button,
  fieldWidth,
  formatDate,
  KeyValueList,
  monoSx,
  Paper,
  SensitiveInput,
  ServiceIcon,
  Stack,
  statusLabel,
  StepperForm,
  SummaryCard,
  useFieldErrors,
} from "@rd/ui";
import { insuranceMessages } from "./messages";
import { money, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

const empty: FetchLicPolicyApiArg["body"] = { policyNumber: "", email: "", dateOfBirth: "" };
const fields = [
  {
    name: "policyNumber",
    label: "Policy number",
    type: "text",
    maxLength: 20,
  },
  {
    name: "email",
    label: "Policyholder email",
    type: "email",
    maxLength: 50,
  },
  {
    name: "dateOfBirth",
    label: "Policyholder date of birth",
    type: "date",
  },
] as const;

function validatePolicyFields(
  values: typeof empty,
  msg: (typeof insuranceMessages)[keyof typeof insuranceMessages],
) {
  return {
    policyNumber: !values.policyNumber
      ? msg.policyRequired
      : /^\d{1,20}$/.test(values.policyNumber)
        ? undefined
        : msg.policyInvalid,
    email: !values.email.trim()
      ? msg.emailRequired
      : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()) && values.email.trim().length <= 50
        ? undefined
        : msg.emailInvalid,
    dateOfBirth:
      values.dateOfBirth && Number.isFinite(Date.parse(values.dateOfBirth))
        ? undefined
        : msg.dobRequired,
  };
}

const serverFieldMap = {
  policyNumber: "policyNumber",
  email: "email",
  dateOfBirth: "dateOfBirth",
  tpin: "tpin",
} as const;

export function LicPremium() {
  const [values, setValues] = useState(empty);
  const { language } = useLanguage();
  const msg = insuranceMessages[language];
  const { formRef, errorFor, helperFor, validate, showErrors, clearError, clearAll } =
    useFieldErrors<"policyNumber" | "email" | "dateOfBirth" | "tpin">();
  const [step, setStep] = useState(0);
  const [policy, setPolicy] = useState<FetchLicPolicyApiResponse>();
  const wallet = useGetWalletQuery(undefined);
  const [quote, setQuote] = useState<QuoteLicPremiumApiResponse>();
  const [tpin, setTpin] = useState("");
  const [error, setError] = useState("");
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [payment, setPayment] = useState<Payment>();
  const attempt = useRef<string>();
  const [fetchPolicy, fetching] = useFetchLicPolicyMutation();
  const [getQuote, quoting] = useQuoteLicPremiumMutation();
  const [pay, paying] = usePayLicPremiumMutation();
  const busy = fetching.isLoading || quoting.isLoading || paying.isLoading;
  const leaveGuard = useLeaveGuard(
    !payment &&
      (busy ||
        unknownSubmission ||
        step > 0 ||
        Boolean(values.policyNumber) ||
        Boolean(values.email) ||
        Boolean(values.dateOfBirth)),
    {
      title: "Leave this premium payment?",
      message: unknownSubmission
        ? "This payment's status is unknown. Check Today before trying again."
        : "Your entered policy details will be lost if you leave now.",
      blockSearch: true,
    },
  );
  async function lookup() {
    setError("");
    if (!validate(() => validatePolicyFields(values, msg))) return false;
    try {
      const found = await fetchPolicy({ body: { ...values, email: values.email.trim() } }).unwrap();
      setPolicy(found);
      setQuote(undefined);
      setUnknownSubmission(false);
      attempt.current = undefined;
      return true;
    } catch (failure) {
      const mapped = extractFieldErrors(failure, serverFieldMap);
      if (mapped) showErrors(mapped);
      else setError(describeApiError(failure).message);
      return false;
    } finally {
      fetching.reset();
    }
  }

  async function review() {
    if (!policy) return false;
    try {
      const fresh = await getQuote({ body: { fetchRef: policy.fetchRef } }).unwrap();
      if (quote?.total !== fresh.total) attempt.current = undefined;
      setQuote(fresh);
      setUnknownSubmission(false);
      return true;
    } catch (failure) {
      setError(describeApiError(failure).message);
      return false;
    } finally {
      quoting.reset();
    }
  }

  async function submit() {
    if (!quote) return;
    attempt.current ??= crypto.randomUUID();
    setTpin("");
    setError("");
    try {
      setPayment(
        await pay({
          "idempotency-key": attempt.current,
          body: { fetchRef: quote.fetchRef, expectedTotal: quote.total, tpin },
        }).unwrap(),
      );
      setStep(0);
      setValues(empty);
      clearAll();
      setPolicy(undefined);
      setQuote(undefined);
      setUnknownSubmission(false);
      attempt.current = undefined;
    } catch (failure) {
      const code = (failure as { data?: { code?: string } } | undefined)?.data?.code;
      const mapped = extractFieldErrors(failure, serverFieldMap);
      if (mapped) {
        if (mapped.policyNumber || mapped.email || mapped.dateOfBirth) setStep(0);
        showErrors(mapped);
      } else if (isUnresolvedMoneyError(failure)) {
        setUnknownSubmission(true);
      } else {
        if (code !== "TPIN_INVALID") setUnknownSubmission(false);
        setError(describeApiError(failure).message);
      }
    } finally {
      paying.reset();
    }
  }

  const today = istToday();
  const recent = useListLicPaymentsQuery(
    { from: today, to: today, limit: 10 },
    { refetchOnMountOrArgChange: true },
  );
  const activity = {
    href: "/insurance?tab=today",
    items: recent.currentData?.items.map(({ id, total, createdAt, status }) => ({
      id,
      amount: total,
      createdAt,
      state: status,
      label: statusLabel(status),
    })),
    failed: recent.isError,
    retry: () => void recent.refetch(),
  };
  const preview =
    quote && step === 2 && !payment
      ? { label: "After this payment", delta: -quote.total }
      : undefined;

  return (
    <>
      <ServicePageLayout
        activity={activity}
        payment={{ preview }}
        rules={[
          ["Payment source", "Agent wallet"],
          ["Confirmation", "Your six-digit TPIN"],
          ["Receipt", "Available in Today and All reports after payment succeeds"],
        ]}
        form={
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
            <StepperForm
              testId="insurance-lic"
              activeStep={step}
              completedSteps={
                step === 2 &&
                policy && (
                  <SummaryCard
                    testId="insurance-lic-policy-summary"
                    title="Policy"
                    name={policy.holderName}
                    avatar={<ServiceIcon name="shield" />}
                    detail={
                      <Box component="span" sx={monoSx}>
                        {policy.policyNumber}
                      </Box>
                    }
                    onChange={() => {
                      setError("");
                      setUnknownSubmission(false);
                      setTpin("");
                      clearAll();
                      setStep(0);
                    }}
                    changeDisabled={busy}
                  />
                )
              }
              onStepChange={(next) => {
                setError("");
                setUnknownSubmission(false);
                setTpin("");
                clearAll();
                setStep(next);
              }}
              busy={busy}
              busyLabel={
                paying.isLoading ? "Paying…" : quoting.isLoading ? "Quoting…" : "Checking…"
              }
              submitLabel="Pay premium"
              onSubmit={() => void submit()}
              steps={[
                {
                  label: "Policy details",
                  validate: lookup,
                  content: (
                    <Stack ref={formRef} spacing={2} sx={{ width: "100%", minWidth: 0 }}>
                      {fields.map(({ name, label, type, ...input }) => (
                        <TextField
                          fullWidth
                          data-testid={`insurance-lic-field-${name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
                          FormHelperTextProps={{
                            ...{
                              "data-testid": `insurance-lic-feedback-${name === "policyNumber" ? "policy-number" : name === "dateOfBirth" ? "date-of-birth" : name}`,
                            },
                            "aria-live": undefined,
                          }}
                          key={name}
                          name={name}
                          label={label}
                          type={type}
                          value={values[name]}
                          disabled={busy}
                          autoComplete="off"
                          InputLabelProps={type === "date" ? { shrink: true } : undefined}
                          inputProps={{
                            "data-testid": `insurance-lic-${name === "policyNumber" ? "policy-number" : name === "dateOfBirth" ? "date-of-birth" : name}`,
                            ...input,
                            inputMode: name === "policyNumber" ? "numeric" : undefined,
                          }}
                          onChange={(event) => {
                            setValues({ ...values, [name]: event.target.value });
                            clearError(name);
                            setError("");
                          }}
                          error={errorFor(name)}
                          helperText={helperFor(name)}
                        />
                      ))}
                    </Stack>
                  ),
                },
                {
                  label: "Premium details",
                  validate: review,
                  content: policy && (
                    <KeyValueList
                      rows={[
                        { label: "Policy number", value: policy.policyNumber },
                        { label: "Policyholder", value: policy.holderName },
                        { label: "Due date", value: formatDate(policy.dueDate) },
                        { label: "Premium", value: money(policy.amount) },
                        ...(wallet.currentData
                          ? [
                              {
                                label: "Available to spend",
                                value: <WalletBalance label="" />,
                              },
                            ]
                          : []),
                      ]}
                    />
                  ),
                },
                {
                  label: "Review and confirm",
                  validate: () =>
                    validate(() => ({
                      tpin: /^\d{6}$/.test(tpin) ? undefined : msg.tpinInvalid,
                    })),
                  content: quote && (
                    <Stack data-testid="insurance-lic-review" ref={formRef} spacing={2}>
                      <AmountBreakdown
                        testId="insurance-lic-breakdown"
                        label="Payment breakdown"
                        rows={[
                          { label: "Premium", value: quote.amount },
                          { label: "Service fee", value: quote.fee },
                          { label: "Total wallet debit", value: quote.total, emphasized: true },
                        ]}
                      />
                      <SensitiveInput
                        testId="insurance-lic-tpin"
                        FormHelperTextProps={{
                          ...{ "data-testid": "insurance-lic-tpin-error" },
                          "aria-live": undefined,
                        }}
                        name="tpin"
                        label="TPIN"
                        value={tpin}
                        disabled={busy}
                        autoComplete="new-password"
                        sx={{ maxWidth: fieldWidth.otp }}
                        inputProps={{ inputMode: "numeric", maxLength: 6 }}
                        onChange={(event) => {
                          setTpin(event.target.value);
                          clearError("tpin");
                        }}
                        error={errorFor("tpin")}
                        helperText={helperFor("tpin")}
                      />
                    </Stack>
                  ),
                },
              ]}
            />
            {unknownSubmission && (
              <Alert
                data-testid="insurance-lic-unknown"
                severity="warning"
                sx={{ mt: 2 }}
                action={
                  <Button
                    testId="insurance-lic-unknown-today"
                    component={Link}
                    to="/insurance?tab=today"
                    size="small"
                  >
                    Check Today
                  </Button>
                }
              >
                The premium payment status is unknown and no payment ID was returned. Do not pay
                again — check Today or Reports before trying again, or retry the same payment with a
                fresh TPIN.
              </Alert>
            )}
            {error && (
              <Alert
                data-testid="insurance-lic-error"
                severity="error"
                sx={{ mt: 2 }}
                action={
                  step === 2 ? (
                    <Button
                      testId="insurance-lic-check-today"
                      component={Link}
                      to="/insurance?tab=today"
                      size="small"
                    >
                      Check Today
                    </Button>
                  ) : undefined
                }
              >
                {error}
              </Alert>
            )}
          </Paper>
        }
      />
      {payment && <PaymentResult initial={payment} onClose={() => setPayment(undefined)} />}
      {leaveGuard}
    </>
  );
}
