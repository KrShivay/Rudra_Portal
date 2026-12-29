import { useEffect, useRef, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { useStore } from "react-redux";
import { useSearchParams } from "react-router-dom";
import ArrowForwardOutlined from "@mui/icons-material/ArrowForwardOutlined";
import { Box, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import {
  createTransaction,
  useGetDthCustomerInfoMutation,
  useGetRechargeSuggestionsQuery,
  useGetTransactionQuery,
  useListRechargeCirclesQuery,
  useListRechargeOperatorsQuery,
  useListRechargePlansQuery,
  useLookupRechargeNumberQuery,
  type createApiStore,
} from "@rd/api-client";
import { InvoiceDialog, TodayHistory } from "@rd/history";
import {
  describeApiError,
  isInlineApiError,
  isUnresolvedMoneyError,
  useLanguage,
  useLeaveGuard,
  useMoneyForm,
  useOutcomeSupport,
  WalletBalance,
} from "@rd/platform";
import {
  Alert,
  formColumnSx,
  Button,
  Chip,
  Dialog,
  EmptyState,
  focusFirstError,
  formatDate,
  maskPaymentAccount,
  monoSx,
  PaymentAmountField,
  PaymentBreakdown,
  Paper,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  ServicePaymentLayout,
  ServicePaymentReceipt,
  Stack,
  StepperForm,
  SummaryCard,
  TpinDialog,
  Typography,
  useToast,
} from "@rd/ui";
import { PlansDialog, type Plan } from "./PlansDialog";
import { RechargeAccess } from "./RechargeAccess";
import { rechargeMessages } from "./messages";
import {
  amountLabel,
  kinds,
  mobileNumber,
  prepareRecharge,
  reasonText,
  type Draft,
  type Kind,
  type Payment,
} from "./recharge";

const defaultValues: Draft = {
  number: "",
  operatorCode: "",
  circleCode: "",
  email: "",
  amount: "",
};
const numberFields = ["number", "operatorCode", "circleCode"] as const;
const paymentFields = {
  "details.number": "number",
  "details.operatorCode": "operatorCode",
  "details.circleCode": "circleCode",
  "details.email": "email",
  amount: "amount",
} as const;
const kindIcons = {
  prepaid: "smartphone",
  postpaid: "receipt",
  dth: "device",
  ott: "hub",
} as const satisfies Record<Kind, Parameters<typeof ServiceIcon>[0]["name"]>;

const actionLayout = {
  flexDirection: { xs: "column", sm: "row" },
  "& > .MuiButton-root": { width: { xs: "100%", sm: "auto" } },
} as const;

function RechargeForm({
  active,
  kind,
  onKindChange,
}: {
  active: boolean;
  kind: Kind;
  onKindChange: (kind: Kind) => void;
}) {
  const store = useStore() as ReturnType<typeof createApiStore>;
  const { language } = useLanguage();
  const msg = rechargeMessages[language];
  const { notify } = useToast();
  const [step, setStep] = useState(0);
  const [pendingKind, setPendingKind] = useState<Kind>();
  const [focusTick, setFocusTick] = useState(0);
  const formRef = useRef<HTMLDivElement>(null);
  const [lookupNumber, setLookupNumber] = useState("");
  const [showPlans, setShowPlans] = useState(false);
  const [plan, setPlan] = useState<Plan>();
  const [sent, setSent] = useState(false);
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [resultClosed, setResultClosed] = useState(false);
  const [receiptId, setReceiptId] = useState<string>();
  const rejection = useRef<"processing" | "toast" | "inline" | "business">();
  const preselectedKey = useRef<string>();
  const prepaid = kind === "prepaid";
  const ott = kind === "ott";
  const planOnly = prepaid || ott;
  const mobile = kind !== "dth";
  const [fetchDthInfo, dthInfo] = useGetDthCustomerInfoMutation();

  const {
    watch,
    reset: resetDraft,
    setValue,
    clearErrors,
    setError,
    trigger,
    formState,
  } = useForm<Draft>({
    defaultValues,
    resolver(values) {
      const detected = withDetection(values);
      const op = operators.currentData?.items.find(({ code }) => code === detected.operatorCode);
      const { errors } = prepareRecharge(kind, { ...detected, planId: plan?.id }, language, op);
      const fieldErrors: FieldErrors<Draft> = {};
      for (const field of [...numberFields, "email", "amount"] as const) {
        if (errors[field]) fieldErrors[field] = { type: "validate", message: errors[field] };
      }
      return { values: Object.keys(fieldErrors).length ? {} : values, errors: fieldErrors };
    },
  });
  const draft = watch();
  const { errors } = formState;

  async function validateStep(fields: (keyof Draft)[]) {
    const ok = await trigger(fields);
    if (!ok) setFocusTick((t) => t + 1);
    return ok;
  }

  useEffect(() => {
    if ((!prepaid && kind !== "postpaid") || !mobileNumber.test(draft.number)) return;
    const debounce = setTimeout(() => setLookupNumber(draft.number), 350);
    return () => clearTimeout(debounce);
  }, [draft.number, prepaid, kind]);

  const skipCatalogue = !active && step === 0;
  const operators = useListRechargeOperatorsQuery({ kind }, { skip: skipCatalogue });
  const circles = useListRechargeCirclesQuery(undefined, { skip: !prepaid || skipCatalogue });
  const lookup = useLookupRechargeNumberQuery(
    { body: { number: lookupNumber } },
    {
      skip:
        skipCatalogue ||
        (!prepaid && kind !== "postpaid") ||
        !lookupNumber ||
        lookupNumber !== draft.number,
    },
  );
  const detectedOperator = operators.currentData?.items.find(
    ({ code }) => code === lookup.currentData?.operatorCode,
  );
  const detectedCircle = circles.currentData?.items.find(
    ({ code }) => code === lookup.currentData?.circleCode,
  );

  function withDetection(values: Draft): Draft {
    const detectionMatches = values.number === lookupNumber;
    return {
      ...values,
      amount: plan ? (plan.amount / 100).toFixed(2) : values.amount,
      operatorCode: values.operatorCode || (detectionMatches ? detectedOperator?.code : "") || "",
      circleCode: values.circleCode || (detectionMatches ? detectedCircle?.code : "") || "",
    };
  }

  const { operatorCode, circleCode } = withDetection(draft);
  const selectedOperator = operators.currentData?.items.find(({ code }) => code === operatorCode);
  const operatorName = selectedOperator?.name;
  const circleName = circles.currentData?.items.find(({ code }) => code === circleCode)?.name;
  const suggestionsQuery = useGetRechargeSuggestionsQuery(
    {
      number: draft.number,
      ...(operatorCode ? { operatorCode } : {}),
      ...(prepaid && circleCode ? { circleCode } : {}),
    },
    {
      skip:
        skipCatalogue ||
        ott ||
        !draft.number ||
        (mobile
          ? !mobileNumber.test(draft.number) || lookupNumber !== draft.number
          : draft.number.length < 6),
    },
  );
  const suggestions = suggestionsQuery.isError ? undefined : suggestionsQuery.currentData;
  const plansQuery = useListRechargePlansQuery(
    { operatorCode, circleCode },
    { skip: skipCatalogue || !prepaid || !operatorCode || !circleCode || step !== 1 },
  );
  const lastSuggestion = suggestions?.last;
  const popularSuggestions = suggestions?.popular ?? [];
  const suggestionKey = lastSuggestion
    ? `${draft.number}:${operatorCode}:${circleCode}:${lastSuggestion.amount}`
    : undefined;

  useEffect(() => {
    if (
      !prepaid ||
      step !== 1 ||
      !lastSuggestion ||
      !suggestionKey ||
      preselectedKey.current === suggestionKey ||
      plan ||
      draft.amount
    )
      return;
    const match = plansQuery.currentData?.items.find(
      (item) => item.amount === lastSuggestion.amount,
    );
    if (!match) return;
    preselectedKey.current = suggestionKey;
    setPlan(match);
  }, [prepaid, step, lastSuggestion, suggestionKey, plan, draft.amount, plansQuery.currentData]);

  const payment = prepareRecharge(
    kind,
    {
      ...withDetection(draft),
      planId: plan?.id,
    },
    language,
    selectedOperator,
  ).body;

  const support = useOutcomeSupport();
  const [submissionSupport, setSubmissionSupport] = useState<{
    occurredAt: number;
    requestId?: string;
  }>();
  const money = useMoneyForm<Payment>(async (args) => {
    setSent(true);
    rejection.current = undefined;
    try {
      const view = await store.dispatch(
        createTransaction({
          ...args,
          onRequestId: (requestId) => setSubmissionSupport({ occurredAt: Date.now(), requestId }),
        }),
      );
      setUnknownSubmission(false);
      return view;
    } catch (error) {
      const { requestId } = describeApiError(error);
      setSubmissionSupport({ occurredAt: Date.now(), requestId });
      const problem = error as {
        status?: number | string;
        originalStatus?: number;
        data?: { code?: string; detail?: string; fieldErrors?: Record<string, string> };
      };
      const status = problem?.originalStatus ?? problem?.status;
      const code = problem?.data?.code;
      const fields = Object.entries(paymentFields).flatMap(([key, field]) => {
        const message = problem?.data?.fieldErrors?.[key];
        return message ? [{ field, message }] : [];
      });
      if (code === "REQUEST_IN_PROGRESS" || status === 503) {
        rejection.current = "processing";
        setUnknownSubmission(false);
      } else if (isUnresolvedMoneyError(error)) {
        rejection.current = undefined;
        setUnknownSubmission(true);
      } else if (code === "TPIN_LOCKED" || code === "MONEY_COOLDOWN" || status === 429) {
        rejection.current = "toast";
        setUnknownSubmission(false);
      } else if (isInlineApiError(error) && (fields.length || code === "AMOUNT_NOT_ALLOWED")) {
        rejection.current = "inline";
        setUnknownSubmission(false);
        if (!fields.length)
          fields.push({
            field: "amount",
            message: problem.data?.detail ?? "Choose another amount.",
          });
        for (const { field, message } of fields) setError(field, { type: "server", message });
        setStep(fields.some(({ field }) => field !== "amount") ? 0 : 1);
        setFocusTick((t) => t + 1);
        setSent(false);
      } else if (code !== "TPIN_INVALID") {
        rejection.current = "business";
        setUnknownSubmission(false);
      }
      throw error;
    }
  });

  useEffect(() => {
    if (focusTick === 0 || money.dialogProps.open) return;
    focusFirstError(formRef.current);
    const timer = setTimeout(() => focusFirstError(formRef.current), 220);
    return () => clearTimeout(timer);
  }, [focusTick, money.dialogProps.open]);

  const id = money.result?.id;
  const [observedState, setObservedState] = useState<{ id: string; state: string }>();
  const awaiting =
    id && (id === observedState?.id ? observedState.state : money.result?.state) === "pending";
  // The shell and standalone stream update this query cache. Poll when the stream is unavailable.
  const current = useGetTransactionQuery(
    { id: id ?? "" },
    {
      skip: !id,
      pollingInterval: awaiting ? 3000 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const result = current.currentData ?? money.result;
  const resultId = result?.id;
  const resultState = result?.state;
  const hasFinalResult = Boolean(resultState && resultState !== "pending");
  const leaveGuard = useLeaveGuard(
    !hasFinalResult &&
      (money.pending ||
        money.dialogProps.open ||
        unknownSubmission ||
        step > 0 ||
        Boolean(draft.number) ||
        Boolean(draft.amount) ||
        Boolean(plan)),
    {
      title: "Leave this recharge?",
      message: unknownSubmission
        ? "This recharge's status is unknown. Check Today before trying again."
        : "Your entered recharge details will be lost if you leave now.",
    },
  );
  useEffect(() => {
    if (resultId && resultState) setObservedState({ id: resultId, state: resultState });
  }, [resultId, resultState]);

  const error = money.dialogProps.open ? undefined : money.error;
  const toastMessage = rejection.current === "toast" ? error : undefined;
  useEffect(() => {
    if (toastMessage) notify({ message: toastMessage });
  }, [notify, toastMessage]);

  const outcome = result
    ? {
        status: result.state,
        title:
          result.state === "success"
            ? "Recharge successful"
            : result.state === "pending"
              ? "Recharge pending"
              : result.state === "reversed"
                ? "Recharge reversed"
                : "Recharge failed",
        message:
          result.message ??
          (result.state === "pending"
            ? "The status will update here."
            : result.state === "success"
              ? undefined
              : reasonText(result)),
      }
    : error && rejection.current === "processing"
      ? {
          status: "pending" as const,
          title: "Recharge pending",
          message: "The payment may have gone through. Check Today before trying again.",
        }
      : error && rejection.current === "business"
        ? { status: "failed" as const, title: "Recharge failed", message: error }
        : undefined;

  function update(field: keyof Draft, value: string) {
    setValue(field, value);
    clearErrors(field);
    setPlan(undefined);
  }

  function pay() {
    if (!payment) return;
    setResultClosed(false);
    money.start(payment);
  }

  function cancelTpin() {
    money.dialogProps.onCancel();
    if (!sent) money.reset();
  }

  const unresolved = outcome?.status === "pending" || unknownSubmission;

  function applyKind(nextKind: Kind) {
    money.reset();
    rejection.current = undefined;
    preselectedKey.current = undefined;
    setSent(false);
    setUnknownSubmission(false);
    setStep(0);
    setLookupNumber("");
    setPlan(undefined);
    setShowPlans(false);
    setResultClosed(false);
    setPendingKind(undefined);
    dthInfo.reset();
    resetDraft();
    onKindChange(nextKind);
  }

  function requestKindChange(nextKind: Kind) {
    if (nextKind === kind || sent || unresolved || money.pending || money.dialogProps.open) return;
    const hasDraft = Boolean(
      draft.number || draft.operatorCode || draft.circleCode || draft.email || draft.amount || plan,
    );
    if (hasDraft) {
      setPendingKind(nextKind);
      return;
    }
    applyKind(nextKind);
  }

  function startNew() {
    if (unresolved) return;
    applyKind("prepaid");
  }

  const catalogueMissing =
    (operators.isError && !operators.currentData) || (circles.isError && !circles.currentData);
  const numberLabel = mobile ? "Mobile number" : "Subscriber ID";
  const payLabel = payment ? `Pay ${amountLabel(payment.amount)}` : "Pay";

  const recipientName = operatorName ?? operatorCode;
  const masked = maskPaymentAccount(draft.number);
  const recipient = (
    <>
      {recipientName} ·{" "}
      <Box component="span" sx={monoSx}>
        {masked}
      </Box>
    </>
  );

  return (
    <ServicePaymentLayout
      testId="recharge-layout"
      form={
        <>
          <Paper
            variant="outlined"
            data-testid="recharge-form"
            sx={{ p: { xs: 2, sm: 3 }, minWidth: 0, borderRadius: "var(--rd-fx-radius-card)" }}
          >
            <StepperForm
              testId="recharge-stepper"
              activeStep={step}
              onStepChange={(next) => {
                if (sent || unresolved || money.pending || money.dialogProps.open) return;
                setStep(next);
              }}
              onSubmit={pay}
              keyboardShortcuts
              headingAction={
                <Button
                  component="a"
                  href="/reports?service=recharge"
                  data-testid="recharge-overview-reports"
                  variant="text"
                  size="small"
                  endIcon={<ArrowForwardOutlined fontSize="small" />}
                  sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
                >
                  View reports
                </Button>
              }
              completedSteps={
                step > 0 && (
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: {
                        xs: "minmax(0, 1fr)",
                        sm: "repeat(2, minmax(0, 1fr))",
                      },
                      gap: 1.25,
                    }}
                  >
                    <SummaryCard
                      testId="recharge-summary-recipient"
                      title={mobile ? "Recharge number" : "DTH account"}
                      name={kinds[kind]}
                      avatar={<ServiceIcon name="smartphone" />}
                      detail={
                        <>
                          <Box component="span" sx={monoSx}>
                            {masked}
                          </Box>{" "}
                          · {recipientName}
                          {circleName && ` · ${circleName}`}
                        </>
                      }
                      onChange={() => setStep(0)}
                      changeDisabled={sent || money.pending || money.dialogProps.open}
                    />
                    {step > 1 && payment && (
                      <SummaryCard
                        testId="recharge-summary-amount"
                        title="Selected amount"
                        name={amountLabel(payment.amount)}
                        detail={plan?.description}
                        avatar={<ServiceIcon name="wallet" />}
                        onChange={() => setStep(1)}
                        changeDisabled={sent || money.pending || money.dialogProps.open}
                      />
                    )}
                  </Box>
                )
              }
              submitLabel={payLabel}
              busyLabel="Checking…"
              busy={
                money.pending ||
                money.dialogProps.open ||
                (step === 0 && (catalogueMissing || operators.isLoading || circles.isLoading))
              }
              hideActions={step === 2 && sent}
              steps={[
                {
                  label: "Number",
                  validate: () =>
                    validateStep(
                      prepaid
                        ? [...numberFields]
                        : ott
                          ? ["number", "operatorCode", "email"]
                          : ["number", "operatorCode"],
                    ),
                  content: (
                    <Box
                      ref={formRef}
                      data-testid="recharge-step-number"
                      sx={{ display: "flex", flexDirection: "column", gap: 2, width: "100%" }}
                    >
                      <SegmentedTabs
                        testId="recharge-kind-tabs"
                        label="Recharge type"
                        value={kind}
                        onChange={requestKindChange}
                        wrap
                        prominent
                        tabs={(Object.keys(kinds) as Kind[]).map((value) => ({
                          value,
                          label: kinds[value],
                          icon: <ServiceIcon name={kindIcons[value]} />,
                        }))}
                      />
                      {catalogueMissing ? (
                        <EmptyState
                          testId="recharge-catalogue-error"
                          title="Recharge options unavailable"
                          description="Could not load operators or circles. Try again."
                          action={
                            <Button
                              variant="outlined"
                              testId="recharge-catalogue-retry-button"
                              onClick={() => {
                                if (operators.isError) void operators.refetch();
                                if (circles.isError) void circles.refetch();
                              }}
                            >
                              Retry
                            </Button>
                          }
                        />
                      ) : (
                        <Box
                          sx={{
                            ...formColumnSx,
                            gap: 2,
                          }}
                        >
                          <TextField
                            data-testid="recharge-number-field"
                            id="recharge-number"
                            label={numberLabel}
                            fullWidth
                            required
                            autoComplete="off"
                            inputProps={{
                              inputMode: mobile ? "numeric" : "text",
                              maxLength: mobile ? 10 : 16,
                              "data-testid": "recharge-number-input",
                            }}
                            value={draft.number}
                            error={Boolean(errors.number)}
                            helperText={
                              errors.number?.message ||
                              (lookup.isFetching ? "Detecting operator…" : undefined)
                            }
                            onChange={(event) => {
                              setLookupNumber("");
                              update("number", event.target.value);
                            }}
                          />
                          <TextField
                            data-testid="recharge-operator-field"
                            id="recharge-operator"
                            label="Operator"
                            autoComplete="off"
                            select
                            fullWidth
                            required
                            disabled={operators.isLoading}
                            value={operatorCode}
                            error={Boolean(errors.operatorCode)}
                            helperText={errors.operatorCode?.message}
                            InputLabelProps={{ shrink: true }}
                            SelectProps={{ native: true }}
                            inputProps={{ "data-testid": "recharge-operator-select" }}
                            onChange={(event) => update("operatorCode", event.target.value)}
                          >
                            <option value="" disabled>
                              Select operator
                            </option>
                            {operators.currentData?.items.map(({ code, name }) => (
                              <option key={code} value={code}>
                                {name}
                              </option>
                            ))}
                          </TextField>
                          {prepaid && (
                            <TextField
                              data-testid="recharge-circle-field"
                              id="recharge-circle"
                              label="Circle"
                              autoComplete="off"
                              select
                              fullWidth
                              required
                              disabled={circles.isLoading}
                              value={circleCode}
                              error={Boolean(errors.circleCode)}
                              helperText={errors.circleCode?.message}
                              InputLabelProps={{ shrink: true }}
                              SelectProps={{ native: true }}
                              inputProps={{ "data-testid": "recharge-circle-select" }}
                              onChange={(event) => update("circleCode", event.target.value)}
                            >
                              <option value="" disabled>
                                Select circle
                              </option>
                              {circles.currentData?.items.map(({ code, name }) => (
                                <option key={code} value={code}>
                                  {name}
                                </option>
                              ))}
                            </TextField>
                          )}
                          {ott && (
                            <TextField
                              data-testid="recharge-email-field"
                              id="recharge-email"
                              label="Email"
                              type="email"
                              fullWidth
                              required
                              autoComplete="off"
                              inputProps={{
                                maxLength: 100,
                                "data-testid": "recharge-email-input",
                              }}
                              value={draft.email}
                              error={Boolean(errors.email)}
                              helperText={errors.email?.message}
                              onChange={(event) => update("email", event.target.value)}
                            />
                          )}
                          {kind === "dth" && (
                            <Stack spacing={1} alignItems="flex-start">
                              <Button
                                variant="outlined"
                                testId="recharge-dth-info-button"
                                disabled={
                                  dthInfo.isLoading ||
                                  !operatorCode ||
                                  !/^[A-Za-z0-9]{6,16}$/.test(draft.number)
                                }
                                onClick={() =>
                                  void fetchDthInfo({
                                    body: { operatorCode, number: draft.number },
                                  })
                                }
                              >
                                {dthInfo.isLoading ? "Checking…" : "Check subscriber info"}
                              </Button>
                              {dthInfo.isError && (
                                <Alert severity="warning" data-testid="recharge-dth-info-error">
                                  Could not fetch subscriber info for this VC number.
                                </Alert>
                              )}
                              {dthInfo.data && (
                                <Paper
                                  variant="outlined"
                                  sx={{ p: 1.5, width: "100%" }}
                                  data-testid="recharge-dth-info"
                                >
                                  <Stack spacing={0.5}>
                                    <Typography variant="subtitle2">
                                      {dthInfo.data.customerName}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary">
                                      {dthInfo.data.planName ?? "Active plan"}
                                      {dthInfo.data.balance !== null &&
                                        ` · Balance ${amountLabel(dthInfo.data.balance)}`}
                                      {dthInfo.data.nextDueDate &&
                                        ` · Due ${formatDate(dthInfo.data.nextDueDate)}`}
                                    </Typography>
                                  </Stack>
                                </Paper>
                              )}
                            </Stack>
                          )}
                        </Box>
                      )}
                    </Box>
                  ),
                },
                {
                  label: "Amount",
                  validate: () => validateStep(["amount"]),
                  content: (
                    <Stack
                      ref={formRef}
                      spacing={{ xs: 1.5, sm: 1 }}
                      data-testid="recharge-step-amount"
                    >
                      <Box
                        sx={{
                          ...formColumnSx,
                          gap: { xs: 1.5, sm: 1 },
                          alignItems: "start",
                        }}
                      >
                        <PaymentAmountField
                          balanceSlot={<WalletBalance skip={!active} />}
                          id="recharge-amount"
                          testId="recharge-amount-input"
                          required={!plan}
                          disabled={planOnly}
                          value={
                            planOnly ? (plan ? (plan.amount / 100).toFixed(2) : "") : draft.amount
                          }
                          error={Boolean(errors.amount)}
                          helperText={
                            errors.amount?.message ||
                            (planOnly
                              ? "Amount is set by the selected plan."
                              : selectedOperator?.minAmountPaise && selectedOperator?.maxAmountPaise
                                ? `Allowed: ${amountLabel(selectedOperator.minAmountPaise)}–${amountLabel(selectedOperator.maxAmountPaise)}`
                                : undefined)
                          }
                          onChange={(event) => {
                            if (!planOnly) update("amount", event.target.value);
                          }}
                        />
                        {planOnly && (
                          <Button
                            variant="outlined"
                            testId="recharge-browse-plans-button"
                            onClick={() => setShowPlans(true)}
                            sx={{ justifySelf: { md: "start" } }}
                          >
                            {plan ? "Change plan" : "Browse plans"}
                          </Button>
                        )}
                      </Box>
                      {(lastSuggestion || popularSuggestions.length > 0) && (
                        <Stack
                          direction="row"
                          flexWrap="wrap"
                          alignItems="center"
                          gap={0.75}
                          aria-label="Suggested amounts"
                          data-testid="recharge-suggestions"
                        >
                          {lastSuggestion &&
                            lastSuggestion.amount > 0 &&
                            lastSuggestion.at &&
                            !Number.isNaN(Date.parse(lastSuggestion.at)) && (
                              <Typography variant="body2" color="text.secondary">
                                Last recharge {amountLabel(lastSuggestion.amount)} on{" "}
                                {formatDate(lastSuggestion.at)}
                              </Typography>
                            )}
                          {popularSuggestions.map(({ amount: suggested }) => {
                            const matchingPlan = prepaid
                              ? plansQuery.currentData?.items.find(
                                  (item) => item.amount === suggested,
                                )
                              : undefined;
                            const selected =
                              plan?.amount === suggested ||
                              (!plan && payment?.amount === suggested);
                            return (
                              <Chip
                                key={suggested}
                                data-testid={`recharge-suggestion-${suggested}`}
                                label={amountLabel(suggested)}
                                variant="outlined"
                                color={selected ? "primary" : "default"}
                                aria-pressed={selected}
                                sx={{ minHeight: { xs: 44, sm: 32 } }}
                                onClick={() => {
                                  if (matchingPlan) {
                                    update("amount", "");
                                    setPlan(matchingPlan);
                                    clearErrors("amount");
                                  } else if (!planOnly) {
                                    update("amount", (suggested / 100).toFixed(2));
                                  }
                                }}
                              />
                            );
                          })}
                        </Stack>
                      )}
                      {plan && (
                        <Paper
                          variant="outlined"
                          sx={{ px: 1.5, py: { xs: 1, sm: 0.75 } }}
                          data-testid="recharge-selected-plan"
                        >
                          <Stack
                            direction="row"
                            alignItems="baseline"
                            justifyContent="space-between"
                            flexWrap="wrap"
                            gap={1}
                          >
                            <Typography fontWeight={600} variant="body2">
                              {amountLabel(plan.amount)} · {plan.description}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {plan.validity}
                            </Typography>
                          </Stack>
                        </Paper>
                      )}
                    </Stack>
                  ),
                },
                {
                  label: "Confirm",
                  content: payment && (
                    <PaymentBreakdown testId="recharge-breakdown" amount={payment.amount} />
                  ),
                },
              ]}
            />
            {step === 2 && sent && (
              <Stack spacing={1.5} sx={{ mt: 2 }} data-testid="recharge-submitted">
                {!outcome && unknownSubmission && (
                  <Alert severity="warning" data-testid="recharge-unknown-status">
                    The recharge status is unknown and no transaction ID was returned. Do not pay
                    again — check Today or Reports before trying again, or retry the same recharge
                    with a fresh TPIN.
                  </Alert>
                )}
                <Stack justifyContent="flex-end" gap={1} sx={actionLayout}>
                  {outcome ? (
                    <>
                      <Button
                        variant={outcome.status === "pending" ? "contained" : "outlined"}
                        aria-keyshortcuts="Enter"
                        testId="recharge-view-result-button"
                        onClick={() => setResultClosed(false)}
                      >
                        View result
                      </Button>
                      {outcome.status !== "pending" && (
                        <Button variant="contained" onClick={startNew} testId="recharge-new-button">
                          New transaction
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button
                      variant="contained"
                      onClick={pay}
                      testId="recharge-retry-pay-button"
                      aria-keyshortcuts="Enter"
                      disabled={money.pending || money.dialogProps.open}
                    >
                      {money.pending && !money.dialogProps.open ? "Waiting to retry…" : payLabel}
                    </Button>
                  )}
                </Stack>
              </Stack>
            )}
            {active && showPlans && (
              <PlansDialog
                kind={ott ? "ott" : "prepaid"}
                operatorCode={operatorCode}
                circleCode={circleCode}
                onClose={() => setShowPlans(false)}
                onSelect={(selected) => {
                  update("amount", "");
                  setPlan(selected);
                  clearErrors("amount");
                  setShowPlans(false);
                }}
              />
            )}
            <TpinDialog
              testId="recharge-tpin"
              {...money.dialogProps}
              open={active && money.dialogProps.open}
              onCancel={cancelTpin}
              summary={
                payment && (
                  <Stack gap={0.5}>
                    <Typography fontWeight={600}>Recharging {recipient}</Typography>
                    <Typography variant="body2">
                      Collect from customer · {amountLabel(payment.amount)}
                    </Typography>
                  </Stack>
                )
              }
            />
            {outcome && payment && (
              <ServicePaymentReceipt
                testId="recharge-receipt"
                open={active && !resultClosed}
                {...outcome}
                support={
                  outcome.status !== "success"
                    ? support(
                        result?.completedAt ?? result?.createdAt ?? submissionSupport?.occurredAt,
                        submissionSupport?.requestId,
                      )
                    : undefined
                }
                amount={result?.amount ?? payment.amount}
                recipient={recipient}
                shareRecipient={`${recipientName} · ${masked}`}
                id={result?.id}
                timestamp={result?.completedAt ?? result?.createdAt}
                reference={
                  result?.partnerRef
                    ? { label: "Operator ref", value: result.partnerRef }
                    : undefined
                }
                onClose={() => setResultClosed(true)}
                onNew={unresolved ? undefined : startNew}
                onInvoice={
                  result?.state === "success"
                    ? () => {
                        setResultClosed(true);
                        setReceiptId(result.id);
                      }
                    : undefined
                }
                statusAction={
                  outcome.status === "pending" && result ? (
                    <Button
                      variant="contained"
                      disabled={current.isFetching}
                      testId="recharge-check-status-button"
                      onClick={() => void current.refetch()}
                      sx={{ flexBasis: "100%" }}
                    >
                      Check status
                    </Button>
                  ) : undefined
                }
              >
                {outcome.status === "pending" && current.isError && (
                  <Typography role="alert" variant="body2" data-testid="recharge-status-error">
                    Couldn&apos;t get the latest status. The payment may have gone through — check
                    Today before trying again.
                  </Typography>
                )}
              </ServicePaymentReceipt>
            )}
            {active && receiptId && (
              <InvoiceDialog
                service="recharge"
                id={receiptId}
                onClose={() => setReceiptId(undefined)}
              />
            )}
            <Dialog
              testId="recharge-switch-dialog"
              open={Boolean(pendingKind)}
              aria-labelledby="recharge-switch-title"
              onClose={() => setPendingKind(undefined)}
            >
              <DialogTitle id="recharge-switch-title">{msg.switchKindTitle}</DialogTitle>
              <DialogContent>
                <Typography>{msg.switchKindMessage}</Typography>
              </DialogContent>
              <DialogActions>
                <Button testId="recharge-switch-cancel" onClick={() => setPendingKind(undefined)}>
                  {msg.cancel}
                </Button>
                <Button
                  testId="recharge-switch-confirm"
                  variant="contained"
                  onClick={() => pendingKind && applyKind(pendingKind)}
                >
                  {msg.discardAndSwitch}
                </Button>
              </DialogActions>
            </Dialog>
            {leaveGuard}
          </Paper>
        </>
      }
    />
  );
}

function Recharge() {
  const [kind, setKind] = useState<Kind>("prepaid");
  const [params, setParams] = useSearchParams();
  const today = params.get("tab") === "today";
  const tab = today ? "today" : "flow";
  return (
    <Stack spacing={2} sx={{ minWidth: 0 }} data-testid="recharge-page">
      <ServicePaymentHeader
        testId="recharge-header"
        icon={<ServiceIcon name="smartphone" />}
        title="Recharge"
        description="Recharge prepaid and postpaid mobiles, DTH and OTT subscriptions."
        navigation={
          <SegmentedTabs
            revealOptions
            testId="recharge-tabs"
            label="Recharge"
            value={tab}
            onChange={(value) => {
              const next = new URLSearchParams(params);
              if (value === "today") next.set("tab", "today");
              else next.delete("tab");
              setParams(next);
            }}
            tabs={[
              {
                value: "flow",
                label: "Recharge",
                id: "recharge-tab-flow",
                panelId: "recharge-panel-flow",
              },
              {
                value: "today",
                label: "Today",
                id: "recharge-tab-today",
                panelId: "recharge-panel-today",
              },
            ]}
          />
        }
      />
      <Box
        id="recharge-panel-flow"
        data-testid="recharge-panel-flow"
        role="tabpanel"
        aria-labelledby="recharge-tab-flow"
        hidden={today}
      >
        <RechargeForm key={kind} active={!today} kind={kind} onKindChange={setKind} />
      </Box>
      <Box
        id="recharge-panel-today"
        data-testid="recharge-panel-today"
        role="tabpanel"
        aria-labelledby="recharge-tab-today"
        hidden={!today}
        sx={{ minWidth: 0 }}
      >
        {today && <TodayHistory service="recharge" testId="recharge-today" />}
      </Box>
    </Stack>
  );
}

export function Component() {
  return (
    <RechargeAccess>
      <Recharge />
    </RechargeAccess>
  );
}
