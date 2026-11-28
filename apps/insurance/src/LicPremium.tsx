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
import { describeApiError, isUnresolvedMoneyError } from "@rd/platform";

import {
  Alert,
  Box,
  Button,
  KeyValueList,
  monoSx,
  Paper,
  ServiceIcon,
  Stack,
  StepperForm,
  SummaryCard,
} from "@rd/ui";
import { money, statusLabels, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

const empty: FetchLicPolicyApiArg["body"] = { policyNumber: "", email: "", dateOfBirth: "" };
const fields = [
  { name: "policyNumber", label: "Policy number", type: "text", maxLength: 20 },
  { name: "email", label: "Policyholder email", type: "email", maxLength: 50 },
  { name: "dateOfBirth", label: "Policyholder date of birth", type: "date" },
] as const;

function fieldErrors(values: typeof empty) {
  return {
    policyNumber: /^\d{1,20}$/.test(values.policyNumber) ? "" : "Enter a 1–20 digit policy number.",
    email:
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()) && values.email.trim().length <= 50
        ? ""
        : "Enter the email address on the policy.",
    dateOfBirth:
      values.dateOfBirth && Number.isFinite(Date.parse(values.dateOfBirth))
        ? ""
        : "Enter the date of birth on the policy.",
  };
}

export function LicPremium() {
  const [values, setValues] = useState(empty);
  const [validated, setValidated] = useState(false);
  const [step, setStep] = useState(0);
  const [policy, setPolicy] = useState<FetchLicPolicyApiResponse>();
  const wallet = useGetWalletQuery(undefined);
  const [quote, setQuote] = useState<QuoteLicPremiumApiResponse>();
  const [tpin, setTpin] = useState("");
  const [tpinError, setTpinError] = useState(false);
  const [error, setError] = useState("");
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [payment, setPayment] = useState<Payment>();
  const attempt = useRef<string>();
  const [fetchPolicy, fetching] = useFetchLicPolicyMutation();
  const [getQuote, quoting] = useQuoteLicPremiumMutation();
  const [pay, paying] = usePayLicPremiumMutation();
  const busy = fetching.isLoading || quoting.isLoading || paying.isLoading;
  const errors = fieldErrors(values);

  async function lookup() {
    setValidated(true);
    if (Object.values(errors).some(Boolean)) return false;
    try {
      const found = await fetchPolicy({ body: { ...values, email: values.email.trim() } }).unwrap();
      setPolicy(found);
      setQuote(undefined);
      setUnknownSubmission(false);
      attempt.current = undefined;
      return true;
    } catch (failure) {
      setError(describeApiError(failure).message);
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
      setValidated(false);
      setPolicy(undefined);
      setQuote(undefined);
      setUnknownSubmission(false);
      attempt.current = undefined;
    } catch (failure) {
      const code = (failure as { data?: { code?: string } } | undefined)?.data?.code;
      if (isUnresolvedMoneyError(failure)) {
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
      label: statusLabels[status],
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
              activeStep={step}
              completedSteps={
                step === 2 &&
                policy && (
                  <SummaryCard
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
                      setTpinError(false);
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
                setTpinError(false);
                setStep(next);
              }}
              busy={busy}
              submitLabel="Pay premium"
              onSubmit={() => void submit()}
              steps={[
                {
                  label: "Policy details",
                  validate: lookup,
                  content: (
                    <Stack spacing={2}>
                      {fields.map(({ name, label, type, ...input }) => (
                        <TextField
                          key={name}
                          label={label}
                          type={type}
                          value={values[name]}
                          disabled={busy}
                          autoComplete="off"
                          InputLabelProps={type === "date" ? { shrink: true } : undefined}
                          inputProps={{
                            ...input,
                            inputMode: name === "policyNumber" ? "numeric" : undefined,
                          }}
                          onChange={(event) => {
                            setValues({ ...values, [name]: event.target.value });
                            setError("");
                          }}
                          error={validated && !!errors[name]}
                          helperText={validated ? errors[name] : undefined}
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
                        { label: "Due date", value: policy.dueDate },
                        { label: "Premium", value: money(policy.amount) },
                        ...(wallet.currentData
                          ? [
                              {
                                label: "Available to spend",
                                value: money(wallet.currentData.available),
                              },
                            ]
                          : []),
                      ]}
                    />
                  ),
                },
                {
                  label: "Review and confirm",
                  validate: () => {
                    const valid = /^\d{6}$/.test(tpin);
                    setTpinError(!valid);
                    return valid;
                  },
                  content: quote && (
                    <Stack spacing={2}>
                      <KeyValueList
                        rows={[
                          { label: "Policy number", value: policy?.policyNumber ?? "" },
                          { label: "Premium", value: money(quote.amount) },
                          { label: "Service fee", value: money(quote.fee) },
                          { label: "Total wallet debit", value: money(quote.total) },
                        ]}
                      />
                      <TextField
                        label="TPIN"
                        type="password"
                        value={tpin}
                        disabled={busy}
                        autoComplete="new-password"
                        inputProps={{ inputMode: "numeric", maxLength: 6 }}
                        onChange={(event) => {
                          setTpin(event.target.value);
                          setTpinError(false);
                        }}
                        error={tpinError}
                        helperText={tpinError ? "Enter your six-digit TPIN." : undefined}
                      />
                    </Stack>
                  ),
                },
              ]}
            />
            {unknownSubmission && (
              <Alert
                severity="warning"
                sx={{ mt: 2 }}
                action={
                  <Button component={Link} to="/insurance?tab=today" size="small">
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
                severity="error"
                sx={{ mt: 2 }}
                action={
                  step === 2 ? (
                    <Button component={Link} to="/insurance?tab=today" size="small">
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
    </>
  );
}
