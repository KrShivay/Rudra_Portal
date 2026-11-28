import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useDispatch } from "react-redux";
import { TextField } from "@mui/material";
import {
  api,
  createTransaction,
  useFetchBbpsBillMutation,
  useGetWalletQuery,
  type createApiStore,
} from "@rd/api-client";
import { InvoiceDialog } from "@rd/history";
import { isInlineApiError, isUnresolvedMoneyError, useMoneyForm } from "@rd/platform";
import {
  Alert,
  formColumnSx,
  amountInWords,
  Box,
  Button,
  Chip,
  formatIst,
  maskPaymentAccount,
  monoSx,
  Paper,
  PaymentAmountField,
  PaymentBreakdown,
  PaymentDetails,
  PaymentOverview,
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
import {
  amountHint,
  amountLabel,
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
type FieldName = ParamName | "amount" | "quote";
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
  if (data?.code === "AMOUNT_NOT_ALLOWED")
    return {
      name: "amount",
      message: data.fieldErrors?.amount ?? "Enter an amount allowed by the biller.",
    };
  const fields = data?.fieldErrors;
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
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [receiptId, setReceiptId] = useState<string>();
  const [fetchBill, fetching] = useFetchBbpsBillMutation();
  const { control, clearErrors, getValues, reset, setError, setValue, trigger, watch } =
    useForm<Values>({
      defaultValues: emptyValues,
    });

  const lastFailure = useRef<{ error: unknown; handled: boolean }>();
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
      if (inlineError.name === "quote") {
        setBill(undefined);
        setQuoteNotice(inlineError.message);
        setValue("amount", "");
      } else {
        setError(inlineError.name, { type: "server", message: inlineError.message });
      }
      lastFailure.current = undefined;
      resetMoney();
      setStep(2);
    } else if (kind === "retry" || kind === "cooldown" || kind === "locked") {
      notify({ message: postTpinError });
    }
  }, [failure, inlineError, kind, notify, postTpinError, resetMoney, setError, setValue]);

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
    ? "The payment status is still unknown."
    : status === "pending"
      ? "The status will update here."
      : result && status !== "success"
        ? reasonText(result)
        : finalError;
  const busy = fetching.isLoading || money.pending || money.dialogProps.open;
  const keepAttempt = kind === "retry" || kind === "processing";
  const paramNames = biller?.params.map((_, index): ParamName => `params.${index}`) ?? [];

  function newTransaction() {
    lastFailure.current = undefined;
    setUnknownSubmission(false);
    resetMoney();
    reset(emptyValues);
    setBill(undefined);
    setQuoteNotice(undefined);
    setCategory(undefined);
    setBiller(undefined);
    setReview(undefined);
    setReceiptId(undefined);
    setDismissed(false);
    setStep(0);
  }

  function selectBiller(selected: Biller) {
    if (selected.id !== biller?.id) {
      reset({ params: selected.params.map(() => ""), amount: "" });
      setBill(undefined);
      setQuoteNotice(undefined);
      setReview(undefined);
      setBiller(selected);
    }
    setStep(2);
  }

  function changeStep(next: number) {
    if (step === 3 && next < 3) {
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
    if (fetching.isLoading || !(await trigger(paramNames, { shouldFocus: true }))) return;
    setQuoteNotice(undefined);
    setBill(undefined);
    setValue("amount", "");
    clearErrors("amount");
    try {
      const fetched = await fetchBill({
        body: { billerId: selected.id, params: getParams(selected) },
      }).unwrap();
      if (Date.parse(fetched.expiresAt) <= Date.now()) {
        setQuoteNotice(expiredQuote);
        return;
      }
      setBill(fetched);
    } catch (error) {
      const feedback = fieldFeedback(error, selected);
      if (feedback?.name === "quote") setQuoteNotice(feedback.message);
      else if (feedback)
        setError(
          feedback.name,
          { type: "server", message: feedback.message },
          { shouldFocus: true },
        );
    }
  }

  async function prepareReview() {
    if (!biller) return false;
    if (biller.fetchRequired && !bill) {
      await fetchCurrentBill(biller);
      return false;
    }
    const exact = bill && biller.amountRule === "exact";
    if (!(await trigger(exact ? paramNames : [...paramNames, "amount"], { shouldFocus: true })))
      return false;
    const input = exact ? (bill.amount / 100).toFixed(2) : getValues("amount");
    const { amount } = paymentAmount(biller, input, bill);
    if (amount === undefined) return false;
    setReview({
      service: "bbps",
      amount,
      details: {
        billerId: biller.id,
        params: getParams(biller),
        ...(bill && { fetchRef: bill.fetchRef }),
      },
    });
    return true;
  }

  function submitReview() {
    if (!review || busy || (postTpinError && kind === "cooldown")) return;
    // An uncertain attempt keeps its original body and idempotency key for retries.
    if (!keepAttempt && bill && Date.parse(bill.expiresAt) <= Date.now()) {
      setBill(undefined);
      setValue("amount", "");
      setQuoteNotice(expiredQuote);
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
  const stepBusy = busy || Boolean(step === 3 && postTpinError && kind === "cooldown");
  const changeDisabled = stepBusy || (step === 3 && customReviewAction);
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
  return (
    <ServicePaymentLayout
      context={
        active && (
          <PaymentOverview
            amount={
              hasResult ? undefined : step === 3 ? review?.amount : step === 2 ? amount : undefined
            }
            balance={wallet.currentData}
            reportHref="/reports?service=bbps"
            loading={wallet.isLoading}
          >
            {biller && <PaymentDetails title="Biller details" rows={billerRows} />}
            {biller && bill && (
              <PaymentDetails
                title="Bill details"
                rows={[
                  ...(bill.customerName
                    ? [{ label: "Customer name", value: bill.customerName }]
                    : []),
                  ...(bill.billNumber ? [{ label: "Bill number", value: bill.billNumber }] : []),
                  ...(bill.dueDate
                    ? [
                        {
                          label: "Due date",
                          value: (
                            <time dateTime={bill.dueDate}>
                              {new Intl.DateTimeFormat("en-IN", {
                                dateStyle: "medium",
                                timeZone: "Asia/Kolkata",
                              }).format(new Date(`${bill.dueDate}T00:00:00+05:30`))}
                            </time>
                          ),
                        },
                      ]
                    : []),
                  { label: "Amount due", value: amountLabel(bill.amount) },
                ]}
              >
                <Typography variant="caption" color="text.secondary">
                  Quote valid until {formatIst(bill.expiresAt)}
                </Typography>
              </PaymentDetails>
            )}
          </PaymentOverview>
        )
      }
      form={
        <Paper
          variant="outlined"
          sx={{ p: { xs: 2, sm: 3 }, minWidth: 0, borderRadius: "var(--rd-fx-radius-card)" }}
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
                      title="Selected category"
                      name={category.name}
                      avatar={<CategoryIcon code={category.code} />}
                      onChange={() => changeStep(0)}
                      changeDisabled={changeDisabled}
                    />
                    {biller && step > 1 && (
                      <SummaryCard
                        title="Selected biller"
                        name={biller.name}
                        avatar={<CategoryIcon code={category.code} />}
                        onChange={() => changeStep(1)}
                        changeDisabled={changeDisabled}
                      />
                    )}
                    {review && step === 3 && (
                      <SummaryCard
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
              busy={stepBusy}
              hideActions={step < 2 || (step === 3 && customReviewAction)}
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
                    <Stack spacing={1.5} sx={{ px: 0.5 }}>
                      <Box
                        sx={{
                          ...formColumnSx,
                          gap: 1.5,
                          py: 0.5,
                        }}
                      >
                        {biller.params.map((param, index) => (
                          <Controller
                            key={param.name}
                            control={control}
                            name={`params.${index}`}
                            rules={{
                              validate: (value) =>
                                validParam(param, value) ||
                                `Check the ${param.label.toLowerCase()}.`,
                            }}
                            render={({ field: { ref, onChange, ...field }, fieldState }) => (
                              <TextField
                                {...field}
                                id={`bbps-param-${index}`}
                                inputRef={ref}
                                label={param.label}
                                size="small"
                                autoComplete="off"
                                required={param.required}
                                disabled={fetching.isLoading}
                                inputProps={{ maxLength: param.maxLength }}
                                error={Boolean(fieldState.error)}
                                helperText={fieldState.error?.message}
                                onChange={(event) => {
                                  onChange(event);
                                  clearErrors([field.name, "amount"]);
                                  setBill(undefined);
                                  setQuoteNotice(undefined);
                                  if (biller.fetchRequired) setValue("amount", "");
                                }}
                              />
                            )}
                          />
                        ))}
                      </Box>
                      {quoteNotice && (
                        <Typography variant="body2" color="error">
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
                                  available={wallet.currentData?.available}
                                  {...field}
                                  id="bbps-amount"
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
                            <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
                              {(exact || useFetchedAmount) && (
                                <Chip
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
                              <Button onClick={() => void fetchCurrentBill(biller)} disabled={busy}>
                                Fetch again
                              </Button>
                            </Stack>
                          )}
                          {exact && wallet.currentData && (
                            <Typography variant="body2" color="text.secondary">
                              Available to spend {amountLabel(wallet.currentData.available)}
                            </Typography>
                          )}
                          {exact && (
                            <Typography variant="body2" color="text.secondary">
                              {amountInWords(exact.amount)}
                            </Typography>
                          )}
                          {amount !== undefined && <PaymentBreakdown amount={amount} />}
                          {bill && (
                            <PaymentDetails
                              title="Fetched bill summary"
                              rows={[
                                ...biller.params.map((param, index) => ({
                                  label: param.label,
                                  value: getValues(`params.${index}`) || "Not provided",
                                })),
                                {
                                  label: "Customer name",
                                  value: bill.customerName || "Not provided",
                                },
                                {
                                  label: "Due date",
                                  value: bill.dueDate
                                    ? new Intl.DateTimeFormat("en-IN", {
                                        dateStyle: "medium",
                                        timeZone: "Asia/Kolkata",
                                      }).format(new Date(`${bill.dueDate}T00:00:00+05:30`))
                                    : "Not provided",
                                },
                                {
                                  label: "Amount",
                                  value:
                                    amount === undefined
                                      ? amountLabel(bill.amount)
                                      : amountLabel(amount),
                                },
                              ]}
                            />
                          )}
                        </Stack>
                      )}
                    </Stack>
                  ),
                },
                {
                  label: "Confirm",
                  content: (
                    <>
                      {review && <PaymentBreakdown amount={review.amount} />}
                      {!hasResult && unknownSubmission && (
                        <Alert severity="warning">
                          The bill payment status is unknown and no transaction ID was returned. Do
                          not pay again — check Today or Reports before trying again, or retry the
                          same payment with a fresh TPIN.
                        </Alert>
                      )}
                      {customReviewAction && (
                        <Button
                          variant="contained"
                          disabled={busy}
                          aria-keyshortcuts="Enter"
                          onClick={hasResult ? () => setDismissed(false) : submitReview}
                          sx={{ alignSelf: "flex-end", ...actionStyles }}
                        >
                          {hasResult ? "View result" : "Retry payment"}
                        </Button>
                      )}
                    </>
                  ),
                },
              ]}
            />
            <TpinDialog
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
                statusCheck={
                  status === "pending" && result
                    ? { failed: isError, checking: isFetching, onCheck: () => void refetch() }
                    : undefined
                }
                onInvoice={result?.state === "success" ? () => setReceiptId(result.id) : undefined}
                onNew={newTransaction}
                onClose={() => setDismissed(true)}
              />
            )}
            {active && receiptId && (
              <InvoiceDialog
                service="bbps"
                id={receiptId}
                onClose={() => setReceiptId(undefined)}
              />
            )}
          </Box>
        </Paper>
      }
    />
  );
}
