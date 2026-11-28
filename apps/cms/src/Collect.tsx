import { useRef, useState } from "react";
import { TextField } from "@mui/material";
import { Link } from "react-router-dom";
import {
  useGetWalletQuery,
  useFetchCmsReferenceMutation,
  useListCmsBillersQuery,
  useListCmsPaymentsQuery,
  usePayCmsMutation,
  useQuoteCmsPaymentMutation,
  type FetchCmsReferenceApiResponse,
  type ListCmsBillersApiResponse,
  type QuoteCmsPaymentApiResponse,
} from "@rd/api-client";
import { istToday, ServicePageLayout } from "@rd/history";
import { describeApiError } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  KeyValueList,
  monoSx,
  Paper,
  PaymentAmountField,
  SearchSelect,
  ServiceIcon,
  Stack,
  StepperForm,
  SummaryCard,
} from "@rd/ui";
import { money, statusLabels, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

type Biller = ListCmsBillersApiResponse["items"][number];
const formats = {
  digits: /^\d+$/,
  alphanumeric: /^[a-z0-9]+$/i,
  mobile: /^[6-9]\d{9}$/,
};
const formatLabels = {
  digits: "digits",
  alphanumeric: "letters or digits",
  mobile: "digits, starting with 6–9",
};

function fieldError(field: Biller["fields"][number], value: string) {
  if (!value) return field.required ? "This field is required." : "";
  const { minLength, maxLength, format } = field;
  if (value.length >= minLength && value.length <= maxLength && formats[format].test(value))
    return "";
  const length = minLength === maxLength ? minLength : `${minLength}–${maxLength}`;
  return `Enter ${length} ${formatLabels[format]}.`;
}

function amountInPaise(value: string) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return 0;
  return Math.round(Number(value) * 100);
}

export function Collect() {
  const [biller, setBiller] = useState<Biller | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [validated, setValidated] = useState(false);
  const [step, setStep] = useState(0);
  const [reference, setReference] = useState<FetchCmsReferenceApiResponse>();
  const wallet = useGetWalletQuery(undefined);
  const [amountInput, setAmountInput] = useState("");
  const [amountError, setAmountError] = useState("");
  const [quote, setQuote] = useState<QuoteCmsPaymentApiResponse>();
  const [tpin, setTpin] = useState("");
  const [tpinError, setTpinError] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [payment, setPayment] = useState<Payment>();
  const attempt = useRef<string>();
  const catalogue = useListCmsBillersQuery();
  const [fetchReference, fetching] = useFetchCmsReferenceMutation();
  const [getQuote, quoting] = useQuoteCmsPaymentMutation();
  const [pay, paying] = usePayCmsMutation();
  const busy = fetching.isLoading || quoting.isLoading || paying.isLoading;
  const fieldValue = (id: string) => (Object.hasOwn(values, id) ? values[id]! : "");
  const fields = biller?.fields ?? [];
  const rule = reference?.amountRule;

  async function lookup() {
    setValidated(true);
    setError("");
    if (!biller || fields.some((field) => fieldError(field, fieldValue(field.id).trim())))
      return false;
    try {
      const entries = fields.map(({ id }) => [id, fieldValue(id).trim()] as const);
      const found = await fetchReference({
        body: {
          billerId: biller.id,
          fields: Object.fromEntries(entries.filter(([, value]) => value)),
        },
      }).unwrap();
      setReference(found);
      setAmountError("");
      setQuote(undefined);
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
    if (!reference || !rule) return false;
    const amount = rule.kind === "fixed" ? rule.amount : amountInPaise(amountInput);
    if (rule.kind === "range" && (amount < rule.minAmount || amount > rule.maxAmount)) {
      setAmountError(`Enter an amount from ${money(rule.minAmount)} to ${money(rule.maxAmount)}.`);
      return false;
    }
    setError("");
    try {
      const fresh = await getQuote({ body: { fetchRef: reference.fetchRef, amount } }).unwrap();
      if (quote?.amount !== fresh.amount || quote.total !== fresh.total)
        attempt.current = undefined;
      setQuote(fresh);
      return true;
    } catch (failure) {
      setError(describeApiError(failure).message);
      return false;
    } finally {
      quoting.reset();
    }
  }

  function validateTpin() {
    const valid = /^\d{6}$/.test(tpin);
    setTpinError(!valid);
    return valid;
  }

  async function submit() {
    if (!quote || paying.isLoading) return;
    attempt.current ??= crypto.randomUUID();
    setTpin("");
    setError("");
    try {
      setPayment(
        await pay({
          "idempotency-key": attempt.current,
          body: {
            fetchRef: quote.fetchRef,
            amount: quote.amount,
            expectedTotal: quote.total,
            tpin,
          },
        }).unwrap(),
      );
      setStep(0);
      setBiller(null);
      setValues({});
      setAmountInput("");
      setValidated(false);
      setReference(undefined);
      setQuote(undefined);
      setUncertain(false);
      attempt.current = undefined;
    } catch (failure) {
      const status = (failure as { status?: unknown } | undefined)?.status;
      const problem = (failure as { data?: { code?: string } } | undefined)?.data;
      if (typeof status !== "number" || status >= 500 || problem?.code === "REQUEST_IN_PROGRESS")
        setUncertain(true);
      else if (problem?.code === "QUOTE_INVALID" || problem?.code === "CMS_AMOUNT_MISMATCH")
        setUncertain(false);
      setError(describeApiError(failure).message);
    } finally {
      paying.reset();
    }
  }

  const today = istToday();
  const recent = useListCmsPaymentsQuery(
    { from: today, to: today, limit: 10 },
    { refetchOnMountOrArgChange: true },
  );
  const activity = {
    href: "/cms?tab=today",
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
          ["Receipt", "Available in Today and All reports after payment succeeds"],
        ]}
        form={
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
            <StepperForm
              activeStep={step}
              completedSteps={
                step === 2 &&
                reference && (
                  <SummaryCard
                    title="Biller"
                    name={reference.billerName}
                    avatar={<ServiceIcon name="payments" />}
                    detail={
                      <Box component="span" sx={monoSx}>
                        {reference.reference}
                      </Box>
                    }
                    onChange={() => {
                      if (uncertain) return;
                      setError("");
                      setTpin("");
                      setTpinError(false);
                      setStep(0);
                    }}
                    changeDisabled={busy || uncertain}
                  />
                )
              }
              onStepChange={(next) => {
                if (uncertain) return;
                setError("");
                setTpin("");
                setTpinError(false);
                setStep(next);
              }}
              busy={busy}
              hideActions={uncertain}
              submitLabel="Confirm collection"
              onSubmit={() => void submit()}
              steps={[
                {
                  label: "Biller and customer details",
                  validate: lookup,
                  content: (
                    <Stack spacing={2}>
                      {catalogue.isError && (
                        <Alert
                          severity="error"
                          action={<Button onClick={() => void catalogue.refetch()}>Retry</Button>}
                        >
                          Billers are unavailable.
                        </Alert>
                      )}
                      <SearchSelect
                        label="Biller"
                        value={biller}
                        options={catalogue.data?.items ?? []}
                        getOptionLabel={(item) => item.name}
                        getOptionKey={(item) => item.id}
                        onChange={(item) => {
                          if (busy) return;
                          setBiller(item);
                          setValues({});
                          setAmountInput("");
                          setValidated(false);
                          setError("");
                        }}
                        loading={catalogue.isFetching}
                        error={validated && !biller}
                        helperText={validated && !biller ? "Select a biller." : undefined}
                      />
                      {fields.map((field) => {
                        const value = fieldValue(field.id);
                        const message = validated ? fieldError(field, value.trim()) : "";
                        return (
                          <TextField
                            key={field.id}
                            label={field.label}
                            required={field.required}
                            value={value}
                            disabled={busy}
                            autoComplete="off"
                            inputProps={{
                              inputMode: field.format === "alphanumeric" ? "text" : "numeric",
                              maxLength: field.maxLength,
                            }}
                            onChange={(event) => {
                              setValues({ ...values, [field.id]: event.target.value });
                              setAmountInput("");
                              setError("");
                            }}
                            error={!!message}
                            helperText={message}
                          />
                        );
                      })}
                    </Stack>
                  ),
                },
                {
                  label: "Collection amount",
                  validate: review,
                  content: reference && rule && (
                    <Stack spacing={2}>
                      <KeyValueList
                        rows={[
                          { label: "Customer reference", value: reference.reference },
                          ...(reference.customerName
                            ? [{ label: "Customer", value: reference.customerName }]
                            : []),
                          ...(reference.dueDate
                            ? [{ label: "Due date", value: reference.dueDate }]
                            : []),
                          ...(rule.kind === "fixed"
                            ? [
                                { label: "Amount due", value: money(rule.amount) },
                                ...(wallet.currentData
                                  ? [
                                      {
                                        label: "Available to spend",
                                        value: money(wallet.currentData.available),
                                      },
                                    ]
                                  : []),
                              ]
                            : []),
                        ]}
                      />
                      {rule.kind === "range" && (
                        <PaymentAmountField
                          available={wallet.currentData?.available}
                          label="Cash collected (₹)"
                          value={amountInput}
                          disabled={busy}
                          inputProps={{ maxLength: 10 }}
                          error={!!amountError}
                          helperText={
                            amountError || `${money(rule.minAmount)} to ${money(rule.maxAmount)}`
                          }
                          onChange={(event) => {
                            setAmountInput(event.target.value);
                            setAmountError("");
                            setError("");
                          }}
                        />
                      )}
                    </Stack>
                  ),
                },
                {
                  label: "Review and confirm",
                  validate: validateTpin,
                  content: quote && reference && (
                    <Stack spacing={2}>
                      <KeyValueList
                        rows={[
                          { label: "Biller", value: reference.billerName },
                          { label: "Customer reference", value: reference.reference },
                          { label: "Collected amount", value: money(quote.amount) },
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
            {uncertain && (
              <Stack sx={{ mt: 2 }} spacing={1}>
                <Alert severity="warning">
                  The payment outcome is unknown. Details are locked to avoid a duplicate
                  collection. Check Today or enter a fresh TPIN to retry the same request.
                </Alert>
                <Stack direction="row" justifyContent="flex-end" gap={1}>
                  <Button component={Link} to="/cms?tab=today">
                    Check Today
                  </Button>
                  <Button
                    variant="contained"
                    disabled={busy}
                    onClick={() => {
                      if (validateTpin()) void submit();
                    }}
                  >
                    Retry same collection
                  </Button>
                </Stack>
              </Stack>
            )}
            {error && (
              <Alert severity="error" sx={{ mt: 2 }}>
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
