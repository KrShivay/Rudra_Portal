import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useDispatch } from "react-redux";
import { TextField } from "@mui/material";
import {
  api,
  createTransaction,
  useFetchBbpsBillMutation,
  useQuoteBbpsPaymentMutation,
  type QuoteBbpsPaymentApiResponse,
  useGetWalletQuery,
  type createApiStore,
} from "@rd/api-client";
import { InvoiceDialog } from "@rd/history";
import {
  isInlineApiError,
  isUnresolvedMoneyError,
  useLeaveGuard,
  useMoneyForm,
  useOutcomeSupport,
  WalletBalance,
} from "@rd/platform";
import {
  Alert,
  formColumnSx,
  amountInWords,
  Box,
  Button,
  Chip,
  focusFirstError,
  formatDate,
  KeyValueList,
  maskPaymentAccount,
  monoSx,
  Paper,
  PaymentAmountField,
  PaymentBreakdown,
  PaymentDetails,
  PaymentOverview,
  SearchSelect,
  ServicePaymentLayout,
  ServicePaymentReceipt,
  Stack,
  StepperForm,
  SummaryCard,
  TpinDialog,
  Typography,
  useToast,
} from "@rd/ui";
import { BillerPicker, Categories } from "./BillCatalogue";
import { CategoryIcon } from "./CategoryIcon";
import { emptyPayer, PayerFields } from "./PayerFields";
import {
  amountHint,
  amountLabel,
  paramFormatHint,
  paymentAmount,
  reasonText,
  validParam,
  type Bill,
  type Biller,
  type Category,
  type Payment,
} from "./bbps";

type Values = { params: string[]; amount: string };
type ParamName = `params.${number}`;
type FieldName = ParamName | "amount" | "quote" | "paymentQuote" | "payer";
type FieldError = { name: FieldName; message: string };
const emptyValues: Values = { params: [], amount: "" };
const expiredQuote = "This bill quote expired. Fetch the bill again.";
const actionStyles = { width: { xs: "100%", sm: "auto" } };
function fieldFeedback(error: unknown, biller: Biller): FieldError | undefined {
  if (!isInlineApiError(error)) return;
  const { data } = error as { data?: { code?: string; fieldErrors?: Record<string, string> } };
  const first = biller.params.length ? "params.0" : "quote";
  if (data?.code === "BILL_NOT_FOUND")
    return { name: first, message: "No bill was found for these account details." };
  const fields = data?.fieldErrors;
  if (fields?.["details.quoteRef"])
    return { name: "paymentQuote", message: fields["details.quoteRef"] };
  if (fields?.["details.payer"]) return { name: "payer", message: fields["details.payer"] };
  if (data?.code === "AMOUNT_NOT_ALLOWED")
    return {
      name: "amount",
      message: data.fieldErrors?.amount ?? "Enter an amount allowed by the biller.",
    };
  if (!fields) return;
  if (fields["details.fetchRef"]) return { name: "quote", message: fields["details.fetchRef"] };
  for (const [index, { name }] of biller.params.entries()) {
    const message = fields[`params.${name}`] ?? fields[`details.params.${name}`];
    if (message) return { name: `params.${index}`, message };
  }
  const params = fields.params ?? fields["details.params"];
  if (params) return { name: first, message: params };
  if (fields.amount) return { name: "amount", message: fields.amount };
}

function failureKind(error: unknown) {
  const problem = error as
    { status?: number | string; originalStatus?: number; data?: { code?: string } } | undefined;
  const status = problem?.originalStatus ?? problem?.status;
  const code = problem?.data?.code;
  if (status === 503 || code === "REQUEST_IN_PROGRESS") return "processing";
  if (code === "MONEY_COOLDOWN") return "cooldown";
  if (code === "TPIN_LOCKED") return "locked";
  if (typeof status !== "number" || status >= 500 || status === 429) return "retry";
  return "final";
}

export function PaymentForm({ active }: { active: boolean }) {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const { notify } = useToast();
  const wallet = useGetWalletQuery(undefined, { skip: !active });
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState<Category>();
  const [biller, setBiller] = useState<Biller>();
  const [bill, setBill] = useState<Bill>();
  const [quoteNotice, setQuoteNotice] = useState<string>();
  const [review, setReview] = useState<Payment>();
  const [quote, setQuote] = useState<QuoteBbpsPaymentApiResponse>();
  const [payerNotice, setPayerNotice] = useState<string>();
  const confirmStep = quote?.payerRequired ? 4 : 3;
  const payerForm = useForm({ defaultValues: emptyPayer });
  const resetPayer = payerForm.reset;
  const [quotePayment, quoting] = useQuoteBbpsPaymentMutation();
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [receiptId, setReceiptId] = useState<string>();
  const [fetchBill, fetching] = useFetchBbpsBillMutation();
  const [focusTick, setFocusTick] = useState(0);
  const fetchSeq = useRef(0);
  const { control, clearErrors, getValues, reset, setError, setValue, trigger, watch } =
    useForm<Values>({
      defaultValues: emptyValues,
    });

  useEffect(() => {
    if (focusTick === 0) return;
    focusFirstError();
  }, [focusTick]);

  const lastFailure = useRef<{ error: unknown; handled: boolean }>();
  const support = useOutcomeSupport();
  const money = useMoneyForm<Payment>(async (args) => {
    lastFailure.current = undefined;
    try {
      const view = await dispatch(createTransaction(args));
      setUnknownSubmission(false);
      return view;
    } catch (error) {
      lastFailure.current = { error, handled: false };
      const code = (error as { data?: { code?: string } } | undefined)?.data?.code;
      if (isUnresolvedMoneyError(error)) setUnknownSubmission(true);
      else if (code !== "TPIN_INVALID") setUnknownSubmission(false);
      throw error;
    }
  });
  const { reset: resetMoney } = money;

  const id = money.result?.id;
  const transaction = api.endpoints.getTransaction;
  const { currentData, isError, isFetching } = transaction.useQueryState(
    { id: id ?? "" },
    { skip: !id },
  );
  const result = currentData ?? money.result;
  const { refetch } = transaction.useQuerySubscription(
    { id: id ?? "" },
    {
      skip: !id,
      pollingInterval: result?.state === "pending" ? 3000 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  // The shared hook exposes the error message but keeps its phase internal.
  const failure = lastFailure.current;
  const kind = failure && failureKind(failure.error);
  const postTpinError = !money.dialogProps.open && money.error ? money.error : undefined;
  const inlineError = postTpinError && biller ? fieldFeedback(failure?.error, biller) : undefined;

  useEffect(() => {
    if (!postTpinError || !failure || failure.handled) return;
    failure.handled = true;
    if (inlineError) {
      let next = 2;
      if (inlineError.name === "payer") {
        setPayerNotice(inlineError.message);
        next = 3;
      } else if (inlineError.name === "paymentQuote") {
        setQuoteNotice(inlineError.message);
        setQuote(undefined);
        resetPayer(emptyPayer);
      } else if (inlineError.name === "quote") {
        setBill(undefined);
        setQuoteNotice(inlineError.message);
        setValue("amount", "");
      } else {
        setError(inlineError.name, { type: "server", message: inlineError.message });
      }
      lastFailure.current = undefined;
      resetMoney();
      setStep(next);
    } else if (
      (kind === "retry" || kind === "cooldown" || kind === "locked") &&
      !isUnresolvedMoneyError(failure.error)
    ) {
      notify({ message: postTpinError });
    }
  }, [
    failure,
    inlineError,
    kind,
    notify,
    postTpinError,
    resetMoney,
    resetPayer,
    setError,
    setValue,
  ]);

  const processing = Boolean(postTpinError && kind === "processing");
  const finalError = postTpinError && kind === "final" && !inlineError ? postTpinError : undefined;
  const hasResult = Boolean(result || processing || finalError);
  const status = result?.state ?? (processing ? "pending" : "failed");
  const title = {
    failed: "Bill payment failed",
    pending: "Bill payment pending",
    reversed: "Bill payment reversed",
    success: "Bill payment successful",
  }[status];
  const message = processing
    ? "The payment may have gone through. Check Today before trying again."
    : (result?.message ??
      (status === "pending"
        ? "The status will update here."
        : result && status !== "success"
          ? reasonText(result)
          : finalError));
  const busy = fetching.isLoading || quoting.isLoading || money.pending || money.dialogProps.open;
  const hasFinalResult = Boolean(result && result.state !== "pending");
  const leaveGuard = useLeaveGuard(
    !hasFinalResult &&
      (busy ||
        unknownSubmission ||
        step > 0 ||
        Boolean(category) ||
        Boolean(biller) ||
        Boolean(bill)),
    {
      title: "Leave this bill payment?",
      message: unknownSubmission
        ? "This payment's status is unknown. Check Today before trying again."
        : "Your entered bill payment details will be lost if you leave now.",
    },
  );
  const keepAttempt = kind === "retry" || kind === "processing";
  const paramNames = biller?.params.map((_, index): ParamName => `params.${index}`) ?? [];

  const unresolved = (hasResult && status === "pending") || unknownSubmission;

  function clearFetchedBill(clearAmount: boolean) {
    fetchSeq.current += 1;
    setBill(undefined);
    setQuote(undefined);
    setReview(undefined);
    resetPayer(emptyPayer);
    setPayerNotice(undefined);
    setQuoteNotice(undefined);
    if (clearAmount) setValue("amount", "");
  }

  function newTransaction() {
    if (unresolved) return;
    fetchSeq.current += 1;
    lastFailure.current = undefined;
    setUnknownSubmission(false);
    resetMoney();
    reset(emptyValues);
    setBill(undefined);
    setQuoteNotice(undefined);
    setCategory(undefined);
    setBiller(undefined);
    setReview(undefined);
    setQuote(undefined);
    resetPayer(emptyPayer);
    setPayerNotice(undefined);
    setReceiptId(undefined);
    setDismissed(false);
    setStep(0);
  }

  function selectBiller(selected: Biller) {
    if (selected.id !== biller?.id) {
      fetchSeq.current += 1;
      reset({ params: selected.params.map(() => ""), amount: "" });
      setBill(undefined);
      setQuoteNotice(undefined);
      setReview(undefined);
      setQuote(undefined);
      resetPayer(emptyPayer);
      setPayerNotice(undefined);
      setBiller(selected);
    }
    setStep(2);
  }

  function changeStep(next: number) {
    if (unresolved || busy) return;
    if (step === confirmStep && next < confirmStep) {
      lastFailure.current = undefined;
      setUnknownSubmission(false);
      resetMoney();
    }
    setStep(next);
  }

  function getParams(selected: Biller) {
    const values = getValues("params");
    return Object.fromEntries(
      selected.params.flatMap(({ name }, index) => {
        const value = values[index]?.trim();
        return value ? [[name, value]] : [];
      }),
    );
  }

  async function fetchCurrentBill(selected: Biller) {
    if (fetching.isLoading) return;
    if (!(await trigger(paramNames, { shouldFocus: true }))) {
      setFocusTick((t) => t + 1);
      return;
    }
    clearFetchedBill(true);
    clearErrors("amount");
    const requestId = fetchSeq.current;
    try {
      const fetched = await fetchBill({
        body: { billerId: selected.id, params: getParams(selected) },
      }).unwrap();
      if (fetchSeq.current !== requestId) return;
      if (Date.parse(fetched.expiresAt) <= Date.now()) {
        setQuoteNotice(expiredQuote);
        return;
      }
      setBill(fetched);
    } catch (error) {
      if (fetchSeq.current !== requestId) return;
      const feedback = fieldFeedback(error, selected);
      if (feedback?.name === "quote") setQuoteNotice(feedback.message);
      else if (feedback && feedback.name !== "paymentQuote" && feedback.name !== "payer") {
        setError(
          feedback.name,
          { type: "server", message: feedback.message },
          { shouldFocus: true },
        );
        setFocusTick((t) => t + 1);
      }
    }
  }

  async function prepareReview() {
    if (!biller) return false;
    if (biller.fetchRequired && !bill) {
      await fetchCurrentBill(biller);
      return false;
    }
    const exact = bill && biller.amountRule === "exact";
    if (!(await trigger(exact ? paramNames : [...paramNames, "amount"], { shouldFocus: true }))) {
      setFocusTick((t) => t + 1);
      return false;
    }
    const input = exact ? (bill.amount / 100).toFixed(2) : getValues("amount");
    const { amount } = paymentAmount(biller, input, bill);
    if (amount === undefined) return false;
    setQuoteNotice(undefined);
    setQuote(undefined);
    setReview(undefined);
    resetPayer(emptyPayer);
    setPayerNotice(undefined);
    const details = {
      billerId: biller.id,
      params: getParams(biller),
      ...(bill && { fetchRef: bill.fetchRef }),
    };
    try {
      const quoted = await quotePayment({ body: { ...details, billAmount: amount } }).unwrap();
      setQuote(quoted);
      setReview({
        service: "bbps",
        amount: quoted.total,
        details: { ...details, quoteRef: quoted.quoteRef },
      });
      return true;
    } catch (error) {
      const feedback = fieldFeedback(error, biller);
      if (feedback?.name === "quote") {
        setBill(undefined);
        setValue("amount", "");
        setQuoteNotice(feedback.message);
      } else if (feedback && feedback.name !== "paymentQuote" && feedback.name !== "payer") {
        setError(
          feedback.name,
          { type: "server", message: feedback.message },
          { shouldFocus: true },
        );
        setFocusTick((t) => t + 1);
      } else if (isInlineApiError(error)) {
        setQuoteNotice(
          feedback?.message ?? "Check the bill details and amount, then review again.",
        );
      }
      return false;
    }
  }

  async function preparePayer() {
    if (!review) return false;
    if (!(await payerForm.trigger(undefined, { shouldFocus: true }))) {
      setFocusTick((t) => t + 1);
      return false;
    }
    const { line1, pinCode, postOffice, name, ...identity } = payerForm.getValues();
    setPayerNotice(undefined);
    setReview({
      ...review,
      details: {
        ...review.details,
        payer: {
          ...identity,
          name: name.trim(),
          address: { line1: line1.trim(), pinCode, postOffice },
        },
      },
    });
    return true;
  }

  function submitReview() {
    if (!review || !quote || busy || (postTpinError && kind === "cooldown")) return;
    // An uncertain attempt keeps its original body and idempotency key for retries.
    if (!keepAttempt && bill && Date.parse(bill.expiresAt) <= Date.now()) {
      setBill(undefined);
      setValue("amount", "");
      setQuoteNotice(expiredQuote);
      changeStep(2);
      return;
    }
    if (!keepAttempt && Date.parse(quote.expiresAt) <= Date.now()) {
      setQuoteNotice("This payment quote expired. Review the payment again.");
      resetPayer(emptyPayer);
      setQuote(undefined);
      setReview(undefined);
      changeStep(2);
      return;
    }
    setDismissed(false);
    money.start(review);
  }

  const accountRows =
    biller && review
      ? biller.params.flatMap(({ name, label }) => {
          const value = Object.hasOwn(review.details.params, name) && review.details.params[name];
          return value ? [{ label, value: maskPaymentAccount(value) }] : [];
        })
      : [];
  const account = accountRows[0]?.value;
  const recipient = (
    <>
      {biller?.name}
      {account && (
        <>
          {" "}
          ·{" "}
          <Box component="span" sx={monoSx}>
            {account}
          </Box>
        </>
      )}
    </>
  );
  const customReviewAction = hasResult || keepAttempt;
  const stepBusy = busy || Boolean(step === confirmStep && postTpinError && kind === "cooldown");
  const changeDisabled = stepBusy || (step === confirmStep && customReviewAction);
  const exact = biller?.amountRule === "exact" ? bill : undefined;
  const input = watch("amount");
  const fetchedAmount = bill ? (bill.amount / 100).toFixed(2) : "";
  const amount = biller
    ? paymentAmount(biller, exact ? fetchedAmount : input, bill).amount
    : undefined;
  const useFetchedAmount =
    biller && fetchedAmount && paymentAmount(biller, fetchedAmount, bill).amount !== undefined;
  const rule =
    biller &&
    {
      exact: "Exact bill amount",
      partial: "Up to the bill amount",
      any: "Any amount",
    }[biller.amountRule];
  const hint = biller?.amountRule !== "exact" && biller && amountHint(biller.amountRule, bill);
  const billerRows = biller
    ? [
        { label: "Biller", value: biller.name },
        { label: "Amount rule", value: rule },
        ...(hint ? [{ label: "Allowed amount", value: hint }] : []),
      ]
    : [];
  const billRows = bill
    ? [
        ...(bill.customerName ? [{ label: "Customer name", value: bill.customerName }] : []),
        ...(bill.billNumber ? [{ label: "Bill number", value: bill.billNumber }] : []),
        ...(bill.card
          ? [
              {
                label: "Card",
                value: `${bill.card.network.toUpperCase()} · ••••${bill.card.last4}`,
              },
            ]
          : []),
        ...(bill.dueDate
          ? [
              {
                label: "Due date",
                value: <time dateTime={bill.dueDate}>{formatDate(bill.dueDate)}</time>,
              },
            ]
          : []),
        { label: "Amount due", value: amountLabel(bill.amount) },
      ]
    : [];
  return (
    <ServicePaymentLayout
      testId="bbps-layout"
      context={
        active && (
          <PaymentOverview
            testId="bbps-overview"
            amount={
              hasResult
                ? undefined
                : step === confirmStep
                  ? review?.amount
                  : step === 2
                    ? amount
                    : undefined
            }
            balance={wallet.currentData}
            reportHref="/reports?service=bbps"
            loading={wallet.isLoading}
          >
            {biller && <PaymentDetails title="Biller details" rows={billerRows} />}
            {biller && bill && <PaymentDetails title="Bill details" rows={billRows} />}
          </PaymentOverview>
        )
      }
      form={
        <Paper
          variant="outlined"
          data-testid="bbps-form"
          sx={{
            p: { xs: 2, sm: 3 },
            minWidth: 0,
            borderRadius: "var(--rd-fx-radius-card)",
            gridColumn: step === 0 ? { lg: "1 / -1" } : undefined,
          }}
        >
          <Box
            sx={{
              "& > .MuiStack-root > section[aria-labelledby] + .MuiStack-root": {
                flexDirection: { xs: "column", sm: "row" },
                "& > .MuiButton-root": actionStyles,
              },
            }}
          >
            <StepperForm
              testId="bbps-stepper"
              activeStep={step}
              onStepChange={changeStep}
              onSubmit={submitReview}
              keyboardShortcuts
              completedSteps={
                category &&
                step > 0 && (
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: {
                        xs: "minmax(0, 1fr)",
                        sm: "repeat(2, minmax(0, 1fr))",
                      },
                      gap: 1.25,
                      "& > :nth-child(3)": { gridColumn: "1 / -1" },
                    }}
                  >
                    <SummaryCard
                      testId="bbps-summary-category"
                      title="Selected category"
                      name={category.name}
                      avatar={<CategoryIcon code={category.code} />}
                      onChange={() => changeStep(0)}
                      changeDisabled={changeDisabled}
                    />
                    {biller && step > 1 && (
                      <SummaryCard
                        testId="bbps-summary-biller"
                        title="Selected biller"
                        name={biller.name}
                        avatar={<CategoryIcon code={category.code} />}
                        onChange={() => changeStep(1)}
                        changeDisabled={changeDisabled}
                      />
                    )}
                    {review && step === confirmStep && (
                      <SummaryCard
                        testId="bbps-summary-account"
                        title="Account details"
                        name={
                          bill?.customerName ??
                          (account ? "Account" : (biller?.name ?? "Bill details"))
                        }
                        detail={
                          accountRows.length > 0 && (
                            <Stack sx={monoSx}>
                              {accountRows.map(({ label, value }, index) => (
                                <span key={index}>
                                  {label} · {value}
                                </span>
                              ))}
                            </Stack>
                          )
                        }
                        avatar={<CategoryIcon code={category.code} />}
                        onChange={() => changeStep(2)}
                        changeDisabled={changeDisabled}
                      />
                    )}
                  </Box>
                )
              }
              submitLabel="Pay bill"
              nextLabel={
                biller?.fetchRequired && !bill
                  ? busy
                    ? "Fetching bill…"
                    : "Fetch bill"
                  : "Review payment"
              }
              busyLabel={biller?.fetchRequired && !bill ? "Fetching bill…" : "Checking…"}
              busy={stepBusy}
              hideActions={step < 2 || (step === confirmStep && customReviewAction)}
              steps={[
                {
                  label: "Category",
                  content: (
                    <Categories
                      active={active}
                      select={(selected) => {
                        if (category?.code !== selected.code) setBiller(undefined);
                        setCategory(selected);
                        setStep(1);
                      }}
                    />
                  ),
                },
                {
                  label: "Biller",
                  content: category && (
                    <>
                      <BillerPicker category={category} active={active} select={selectBiller} />
                      <Button
                        aria-keyshortcuts="Escape"
                        testId="bbps-biller-back-button"
                        onClick={() => changeStep(0)}
                        sx={{ alignSelf: "flex-end", ...actionStyles }}
                      >
                        Back
                      </Button>
                    </>
                  ),
                },
                {
                  label: "Details",
                  validate: prepareReview,
                  content: biller && (
                    <Stack spacing={1.5} sx={{ px: 0.5 }} data-testid="bbps-step-details">
                      <Box
                        sx={{
                          ...formColumnSx,
                          gap: 1.5,
                          py: 0.5,
                        }}
                      >
                        {biller.params.map((param, index) => {
                          const hint = paramFormatHint(param);
                          return (
                            <Controller
                              key={param.name}
                              control={control}
                              name={`params.${index}`}
                              rules={{
                                validate: (value) =>
                                  validParam(param, value) ||
                                  `Enter ${value.trim() ? "a valid " : ""}${param.label.toLowerCase()} (${hint}).`,
                              }}
                              render={({ field: { ref, onChange, ...field }, fieldState }) =>
                                param.options?.length ? (
                                  <Box>
                                    <SearchSelect
                                      testId={`bbps-param-${index}-select`}
                                      name={field.name}
                                      inputRef={ref}
                                      showOptionsBelowMinChars
                                      label={param.label}
                                      options={param.options}
                                      value={
                                        param.options.find((opt) => opt.key === field.value) ?? null
                                      }
                                      getOptionKey={(opt) => opt.key}
                                      getOptionLabel={(opt) => `${opt.value} (${opt.key})`}
                                      onChange={(selected) => {
                                        onChange(selected?.key ?? "");
                                        clearErrors([field.name, "amount"]);
                                        clearFetchedBill(biller.fetchRequired);
                                      }}
                                      error={Boolean(fieldState.error)}
                                      helperText={fieldState.error?.message ?? hint}
                                    />
                                  </Box>
                                ) : (
                                  <TextField
                                    {...field}
                                    id={`bbps-param-${index}`}
                                    inputRef={ref}
                                    label={param.label}
                                    size="small"
                                    autoComplete="off"
                                    required={param.required}
                                    disabled={fetching.isLoading}
                                    inputProps={{
                                      maxLength: param.maxLength,
                                      "data-testid": `bbps-param-${index}-input`,
                                    }}
                                    error={Boolean(fieldState.error)}
                                    helperText={fieldState.error?.message ?? hint}
                                    onChange={(event) => {
                                      onChange(event);
                                      clearErrors([field.name, "amount"]);
                                      clearFetchedBill(biller.fetchRequired);
                                    }}
                                  />
                                )
                              }
                            />
                          );
                        })}
                      </Box>
                      {quoteNotice && (
                        <Typography variant="body2" color="error" data-testid="bbps-quote-notice">
                          {quoteNotice}
                        </Typography>
                      )}
                      {(!biller.fetchRequired || bill) && (
                        <Stack gap={1}>
                          {!exact && (
                            <Controller
                              control={control}
                              name="amount"
                              rules={{
                                validate: (value) =>
                                  paymentAmount(biller, value, bill).error ?? true,
                              }}
                              render={({ field: { ref, onChange, ...field }, fieldState }) => (
                                <PaymentAmountField
                                  balanceSlot={<WalletBalance skip={!active} />}
                                  {...field}
                                  id="bbps-amount"
                                  testId="bbps-amount-input"
                                  inputRef={ref}
                                  required
                                  error={Boolean(fieldState.error)}
                                  helperText={
                                    fieldState.error?.message ?? amountHint(biller.amountRule, bill)
                                  }
                                  onChange={(event) => {
                                    onChange(event);
                                    clearErrors("amount");
                                  }}
                                />
                              )}
                            />
                          )}
                          {bill && (
                            <Stack gap={1} data-testid="bbps-bill-summary">
                              <Paper
                                variant="outlined"
                                data-testid="bbps-bill-details"
                                sx={{ p: 1.5, display: { lg: "none" } }}
                              >
                                <KeyValueList rows={billRows} />
                              </Paper>
                              <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
                                {(exact || useFetchedAmount) && (
                                  <Chip
                                    data-testid="bbps-bill-amount-chip"
                                    label={`Bill amount · ${amountLabel(bill.amount)}`}
                                    variant="outlined"
                                    color={exact || amount === bill.amount ? "primary" : "default"}
                                    aria-pressed={exact ? undefined : amount === bill.amount}
                                    onClick={
                                      exact
                                        ? undefined
                                        : () => {
                                            setValue("amount", fetchedAmount);
                                            clearErrors("amount");
                                          }
                                    }
                                  />
                                )}
                                <Button
                                  onClick={() => void fetchCurrentBill(biller)}
                                  disabled={busy}
                                  testId="bbps-fetch-again-button"
                                >
                                  Fetch again
                                </Button>
                              </Stack>
                            </Stack>
                          )}
                          {exact && wallet.currentData && <WalletBalance skip={!active} />}
                          {exact && (
                            <Typography variant="body2" color="text.secondary">
                              {amountInWords(exact.amount)}
                            </Typography>
                          )}
                        </Stack>
                      )}
                    </Stack>
                  ),
                },
                ...(quote?.payerRequired
                  ? [
                      {
                        label: "Payer details",
                        validate: preparePayer,
                        content: (
                          <>
                            {payerNotice && (
                              <Alert severity="error" data-testid="bbps-payer-notice">
                                {payerNotice}
                              </Alert>
                            )}
                            <PayerFields form={payerForm} />
                          </>
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Confirm",
                  content: (
                    <>
                      {quote && (
                        <PaymentBreakdown
                          testId="bbps-breakdown"
                          amount={quote.billAmount}
                          fee={quote.fee}
                          total={quote.total}
                        />
                      )}
                      {!hasResult && unknownSubmission && (
                        <Alert severity="warning" data-testid="bbps-unknown-status">
                          The bill payment status is unknown and no transaction ID was returned. Do
                          not pay again — check Today or Reports before trying again, or retry the
                          same payment with a fresh TPIN.
                        </Alert>
                      )}
                      {customReviewAction && (
                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          gap={1}
                          justifyContent="flex-end"
                          data-testid="bbps-result-actions"
                        >
                          <Button
                            variant={hasFinalResult || finalError ? "outlined" : "contained"}
                            disabled={busy}
                            aria-keyshortcuts="Enter"
                            testId={hasResult ? "bbps-view-result-button" : "bbps-retry-pay-button"}
                            onClick={hasResult ? () => setDismissed(false) : submitReview}
                            sx={actionStyles}
                          >
                            {hasResult ? "View result" : "Retry payment"}
                          </Button>
                          {(hasFinalResult || finalError) && (
                            <Button
                              variant="contained"
                              onClick={newTransaction}
                              sx={actionStyles}
                              testId="bbps-new-button"
                            >
                              New payment
                            </Button>
                          )}
                        </Stack>
                      )}
                    </>
                  ),
                },
              ]}
            />
            <TpinDialog
              testId="bbps-tpin"
              {...money.dialogProps}
              open={active && money.dialogProps.open}
              summary={
                review && (
                  <Stack gap={0.5}>
                    <Typography fontWeight={600}>Paying {recipient}</Typography>
                    <Typography variant="body2">
                      Collect from customer · {amountLabel(review.amount)}
                    </Typography>
                  </Stack>
                )
              }
            />
            {hasResult && review && (
              <ServicePaymentReceipt
                testId="bbps-receipt"
                open={active && !dismissed && !receiptId}
                status={status}
                title={title}
                amount={result?.amount ?? review.amount}
                recipient={recipient}
                shareRecipient={[biller?.name, account].filter(Boolean).join(" · ")}
                id={result?.id}
                timestamp={result?.completedAt ?? result?.createdAt}
                reference={
                  result?.partnerRef ? { label: "BBPS ref", value: result.partnerRef } : undefined
                }
                message={message}
                support={
                  status !== "success"
                    ? support(result?.completedAt ?? result?.createdAt)
                    : undefined
                }
                statusCheck={
                  status === "pending" && result
                    ? { failed: isError, checking: isFetching, onCheck: () => void refetch() }
                    : undefined
                }
                onInvoice={result?.state === "success" ? () => setReceiptId(result.id) : undefined}
                onNew={unresolved ? undefined : newTransaction}
                onClose={() => setDismissed(true)}
              >
                {quote && (
                  <KeyValueList
                    rows={[
                      { label: "Bill amount", value: amountLabel(quote.billAmount) },
                      ...(quote.fee
                        ? [{ label: "Convenience fee", value: amountLabel(quote.fee) }]
                        : []),
                    ]}
                  />
                )}
              </ServicePaymentReceipt>
            )}
            {active && receiptId && (
              <InvoiceDialog
                service="bbps"
                id={receiptId}
                onClose={() => setReceiptId(undefined)}
              />
            )}
            {leaveGuard}
          </Box>
        </Paper>
      }
    />
  );
}
