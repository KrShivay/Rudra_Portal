import { useEffect, useRef, useState } from "react";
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
import {
  describeApiError,
  extractFieldErrors,
  useLanguage,
  useLeaveGuard,
  WalletBalance,
} from "@rd/platform";
import {
  Alert,
  AmountBreakdown,
  Box,
  Button,
  formatDate,
  KeyValueList,
  monoSx,
  Paper,
  PaymentAmountField,
  SearchSelect,
  SensitiveInput,
  ServiceIcon,
  Stack,
  statusLabel,
  StepperForm,
  SummaryCard,
  useFieldErrors,
  fieldWidth,
} from "@rd/ui";
import { cmsMessages } from "./messages";
import { money, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

type Biller = ListCmsBillersApiResponse["items"][number];
const formats = {
  digits: /^\d+$/,
  alphanumeric: /^[a-z0-9]+$/i,
  mobile: /^[6-9]\d{9}$/,
};
function fieldError(
  field: Biller["fields"][number],
  value: string,
  msg: (typeof cmsMessages)[keyof typeof cmsMessages],
) {
  if (!value) return field.required ? msg.fieldRequired : undefined;
  const { minLength, maxLength, format } = field;
  if (value.length >= minLength && value.length <= maxLength && formats[format].test(value))
    return undefined;
  const length = minLength === maxLength ? minLength : `${minLength}–${maxLength}`;
  return msg.fieldFormat(length, format);
}

const serverFieldMap = {
  billerId: "biller",
  amount: "amount",
  tpin: "tpin",
} as const;

function amountInPaise(value: string) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return 0;
  return Math.round(Number(value) * 100);
}

export function Collect({ active = true }: { active?: boolean }) {
  const { language } = useLanguage();
  const msg = cmsMessages[language];
  const { formRef, errorFor, helperFor, validate, showErrors, clearError, clearAll } =
    useFieldErrors<string>();
  const [biller, setBiller] = useState<Biller | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const [reference, setReference] = useState<FetchCmsReferenceApiResponse>();
  const wallet = useGetWalletQuery(undefined);
  const [amountInput, setAmountInput] = useState("");
  const [quote, setQuote] = useState<QuoteCmsPaymentApiResponse>();
  const [tpin, setTpin] = useState("");
  const [tpinKey, setTpinKey] = useState(0);
  // The form stays mounted behind the other tabs; the TPIN must not.
  useEffect(() => {
    if (active) return;
    setTpin("");
    setTpinKey((key) => key + 1);
  }, [active]);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [payment, setPayment] = useState<Payment>();
  const attempt = useRef<string>();
  const catalogue = useListCmsBillersQuery();
  const [fetchReference, fetching] = useFetchCmsReferenceMutation();
  const [getQuote, quoting] = useQuoteCmsPaymentMutation();
  const [pay, paying] = usePayCmsMutation();
  const busy = fetching.isLoading || quoting.isLoading || paying.isLoading;
  const leaveGuard = useLeaveGuard(
    !payment &&
      (busy ||
        uncertain ||
        step > 0 ||
        Boolean(biller) ||
        amountInput.length > 0 ||
        Object.values(values).some(Boolean)),
    {
      title: "Leave this cash collection?",
      message: uncertain
        ? "This collection's status is unknown. Check Today before trying again."
        : "Your entered collection details will be lost if you leave now.",
    },
  );
  const fieldValue = (id: string) => (Object.hasOwn(values, id) ? values[id]! : "");
  const fields = biller?.fields ?? [];
  const rule = reference?.amountRule;

  function mapServerErrors(failure: unknown) {
    const raw = extractFieldErrors(failure, serverFieldMap);
    if (!raw) return undefined;
    const mapped: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      mapped[k.startsWith("fields.") ? k.slice(7) : k] = v;
    }
    return mapped;
  }

  async function lookup() {
    setError("");
    const ok = validate(() => {
      const next: Record<string, string | undefined> = {
        biller: biller ? undefined : msg.billerRequired,
      };
      for (const field of fields) {
        next[field.id] = fieldError(field, fieldValue(field.id).trim(), msg);
      }
      return next;
    });
    if (!ok || !biller) return false;
    try {
      const entries = fields.map(({ id }) => [id, fieldValue(id).trim()] as const);
      const found = await fetchReference({
        body: {
          billerId: biller.id,
          fields: Object.fromEntries(entries.filter(([, value]) => value)),
        },
      }).unwrap();
      setReference(found);
      clearAll();
      setQuote(undefined);
      attempt.current = undefined;
      return true;
    } catch (failure) {
      const mapped = mapServerErrors(failure);
      if (mapped) showErrors(mapped);
      else setError(describeApiError(failure).message);
      return false;
    } finally {
      fetching.reset();
    }
  }

  async function review() {
    if (!reference || !rule) return false;
    const amount = rule.kind === "fixed" ? rule.amount : amountInPaise(amountInput);
    if (rule.kind === "range") {
      const ok = validate(() => ({
        amount: !amountInput.trim()
          ? msg.amountRequired
          : amount < rule.minAmount || amount > rule.maxAmount
            ? msg.amountRange(money(rule.minAmount), money(rule.maxAmount))
            : undefined,
      }));
      if (!ok) return false;
    }
    setError("");
    try {
      const fresh = await getQuote({ body: { fetchRef: reference.fetchRef, amount } }).unwrap();
      if (quote?.amount !== fresh.amount || quote.total !== fresh.total)
        attempt.current = undefined;
      setQuote(fresh);
      return true;
    } catch (failure) {
      const mapped = mapServerErrors(failure);
      if (mapped) showErrors(mapped);
      else setError(describeApiError(failure).message);
      return false;
    } finally {
      quoting.reset();
    }
  }

  function validateTpin() {
    return validate(() => ({
      tpin: /^\d{6}$/.test(tpin) ? undefined : msg.tpinInvalid,
    }));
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
      clearAll();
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
      const mapped = mapServerErrors(failure);
      if (mapped) {
        if (mapped.biller || fields.some((f) => mapped[f.id])) setStep(0);
        else if (mapped.amount) setStep(1);
        showErrors(mapped);
      } else {
        setError(describeApiError(failure).message);
      }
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
          ["Receipt", "Available in Today and All reports after payment succeeds"],
        ]}
        form={
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
            <StepperForm
              testId="cms-collect"
              activeStep={step}
              completedSteps={
                step === 2 &&
                reference && (
                  <SummaryCard
                    testId="cms-collect-biller-summary"
                    title="Biller"
                    name={reference.billerName}
                    avatar={<ServiceIcon name="payments" />}
                    detail={
                      <>
                        {reference.customerName && <Box>{reference.customerName}</Box>}
                        <Box component="span" sx={monoSx}>
                          {reference.reference}
                        </Box>
                      </>
                    }
                    onChange={() => {
                      if (uncertain) return;
                      setError("");
                      setTpin("");
                      clearAll();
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
                clearAll();
                setStep(next);
              }}
              busy={busy}
              busyLabel={
                paying.isLoading ? "Collecting…" : quoting.isLoading ? "Quoting…" : "Checking…"
              }
              hideActions={uncertain}
              submitLabel="Confirm collection"
              onSubmit={() => void submit()}
              steps={[
                {
                  label: "Biller and customer details",
                  validate: lookup,
                  content: (
                    <Stack ref={formRef} spacing={2}>
                      {catalogue.isError && (
                        <Alert
                          data-testid="cms-collect-catalogue-error"
                          severity="error"
                          action={
                            <Button
                              testId="cms-collect-catalogue-retry"
                              onClick={() => void catalogue.refetch()}
                            >
                              Retry
                            </Button>
                          }
                        >
                          Billers are unavailable.
                        </Alert>
                      )}
                      <Box sx={{ width: "100%" }}>
                        <SearchSelect
                          testId="cms-collect-biller"
                          name="biller"
                          label="Biller"
                          value={biller}
                          options={catalogue.data?.items ?? []}
                          getOptionLabel={(item) => item.name}
                          getOptionKey={(item) => item.id}
                          renderOption={(item) => ({
                            primary: (
                              <span data-testid={`cms-collect-biller-${item.id}`}>{item.name}</span>
                            ),
                          })}
                          onChange={(item) => {
                            if (busy) return;
                            setBiller(item);
                            setValues({});
                            setAmountInput("");
                            clearAll();
                            setError("");
                          }}
                          loading={catalogue.isFetching}
                          error={errorFor("biller")}
                          helperText={helperFor("biller")}
                        />
                      </Box>
                      {fields.map((field) => {
                        const value = fieldValue(field.id);
                        return (
                          <TextField
                            data-testid={`cms-collect-parameter-field-${field.id.replaceAll("_", "-")}`}
                            key={field.id}
                            FormHelperTextProps={{
                              ...{
                                "data-testid": `cms-collect-feedback-${field.id.replaceAll("_", "-")}`,
                              },
                              "aria-live": undefined,
                            }}
                            name={field.id}
                            label={field.label}
                            required={field.required}
                            value={value}
                            disabled={busy}
                            autoComplete="off"
                            inputProps={{
                              "data-testid": `cms-collect-field-${field.id.replaceAll("_", "-")}`,
                              inputMode: field.format === "alphanumeric" ? "text" : "numeric",
                              maxLength: field.maxLength,
                            }}
                            onChange={(event) => {
                              setValues({ ...values, [field.id]: event.target.value });
                              setAmountInput("");
                              clearError(field.id);
                              setError("");
                            }}
                            error={errorFor(field.id)}
                            helperText={helperFor(field.id)}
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
                    <Stack data-testid="cms-collect-customer" ref={formRef} spacing={2}>
                      <KeyValueList
                        rows={[
                          { label: "Customer reference", value: reference.reference },
                          ...(reference.customerName
                            ? [{ label: "Customer", value: reference.customerName }]
                            : []),
                          ...(reference.dueDate
                            ? [{ label: "Due date", value: formatDate(reference.dueDate) }]
                            : []),
                          ...(rule.kind === "fixed"
                            ? [
                                { label: "Amount due", value: money(rule.amount) },
                                ...(wallet.currentData
                                  ? [
                                      {
                                        label: "Available to spend",
                                        value: <WalletBalance label="" />,
                                      },
                                    ]
                                  : []),
                              ]
                            : []),
                        ]}
                      />
                      {rule.kind === "range" && (
                        <PaymentAmountField
                          testId="cms-collect-amount"
                          FormHelperTextProps={{
                            ...{ "data-testid": "cms-collect-amount-feedback" },
                            "aria-live": undefined,
                          }}
                          name="amount"
                          balanceSlot={<WalletBalance />}
                          label="Cash collected (₹)"
                          value={amountInput}
                          disabled={busy}
                          inputProps={{ maxLength: 10 }}
                          error={errorFor("amount")}
                          helperText={helperFor(
                            "amount",
                            `${money(rule.minAmount)} to ${money(rule.maxAmount)}`,
                          )}
                          onChange={(event) => {
                            setAmountInput(event.target.value);
                            clearError("amount");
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
                    <Stack data-testid="cms-collect-review" ref={formRef} spacing={2}>
                      <AmountBreakdown
                        testId="cms-collect-breakdown"
                        label="Payment breakdown"
                        rows={[
                          { label: "Collected amount", value: quote.amount },
                          { label: "Service fee", value: quote.fee },
                          { label: "Total wallet debit", value: quote.total, emphasized: true },
                        ]}
                      />
                      <SensitiveInput
                        key={tpinKey}
                        testId="cms-collect-tpin"
                        FormHelperTextProps={{
                          ...{ "data-testid": "cms-collect-tpin-error" },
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
            {uncertain && (
              <Stack sx={{ mt: 2 }} spacing={1}>
                <Alert data-testid="cms-collect-unknown" severity="warning">
                  The payment outcome is unknown. Details are locked to avoid a duplicate
                  collection. Check Today or enter a fresh TPIN to retry the same request.
                </Alert>
                <Stack direction="row" justifyContent="flex-end" gap={1}>
                  <Button testId="cms-collect-check-today" component={Link} to="/cms?tab=today">
                    Check Today
                  </Button>
                  <Button
                    testId="cms-collect-retry"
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
              <Alert data-testid="cms-collect-error" severity="error" sx={{ mt: 2 }}>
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
