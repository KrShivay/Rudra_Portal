import { useEffect, useRef, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { useStore } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { Box, TextField, ToggleButton, ToggleButtonGroup } from "@mui/material";
import {
  createTransaction,
  useGetTransactionQuery,
  useGetWalletQuery,
  useListRechargeCirclesQuery,
  useListRechargeOperatorsQuery,
  useLookupRechargeNumberQuery,
  type createApiStore,
} from "@rd/api-client";
import { InvoiceDialog, TodayHistory } from "@rd/history";
import { isInlineApiError, useMoneyForm } from "@rd/platform";
import {
  Alert,
  formColumnSx,
  Button,
  EmptyState,
  maskPaymentAccount,
  monoSx,
  PaymentAmountField,
  PaymentBreakdown,
  PaymentDetails,
  PaymentOverview,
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

const defaultValues: Draft = { number: "", operatorCode: "", circleCode: "", amount: "" };
const numberFields = ["number", "operatorCode", "circleCode"] as const;
const paymentFields = {
  "details.number": "number",
  "details.operatorCode": "operatorCode",
  "details.circleCode": "circleCode",
  amount: "amount",
} as const;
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
  const { notify } = useToast();
  const wallet = useGetWalletQuery(undefined, { skip: !active });
  const [step, setStep] = useState(0);
  const [lookupNumber, setLookupNumber] = useState("");
  const [showPlans, setShowPlans] = useState(false);
  const [plan, setPlan] = useState<Plan>();
  const [sent, setSent] = useState(false);
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [resultClosed, setResultClosed] = useState(false);
  const [receiptId, setReceiptId] = useState<string>();
  const rejection = useRef<"processing" | "toast" | "inline" | "business">();
  const prepaid = kind === "prepaid";
  const mobile = kind !== "dth";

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
      const { errors } = prepareRecharge(kind, withDetection(values));
      const fieldErrors: FieldErrors<Draft> = {};
      for (const field of [...numberFields, "amount"] as const) {
        if (errors[field]) fieldErrors[field] = { type: "validate", message: errors[field] };
      }
      return { values: Object.keys(fieldErrors).length ? {} : values, errors: fieldErrors };
    },
  });
  const draft = watch();
  const { errors } = formState;

  useEffect(() => {
    if (!mobile || !mobileNumber.test(draft.number)) return;
    const debounce = setTimeout(() => setLookupNumber(draft.number), 350);
    return () => clearTimeout(debounce);
  }, [draft.number, mobile]);

  const skipCatalogue = !active && step === 0;
  const operators = useListRechargeOperatorsQuery({ kind }, { skip: skipCatalogue });
  const circles = useListRechargeCirclesQuery(undefined, { skip: !prepaid || skipCatalogue });
  const lookup = useLookupRechargeNumberQuery(
    { body: { number: lookupNumber } },
    { skip: skipCatalogue || !mobile || !lookupNumber || lookupNumber !== draft.number },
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
  const operatorName = operators.currentData?.items.find(({ code }) => code === operatorCode)?.name;
  const circleName = circles.currentData?.items.find(({ code }) => code === circleCode)?.name;
  const payment = prepareRecharge(kind, {
    ...withDetection(draft),
    planId: plan?.id,
  }).body;

  const money = useMoneyForm<Payment>(async (args) => {
    setSent(true);
    rejection.current = undefined;
    try {
      const view = await store.dispatch(createTransaction(args));
      setUnknownSubmission(false);
      return view;
    } catch (error) {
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
      } else if (
        code === "TPIN_LOCKED" ||
        code === "MONEY_COOLDOWN" ||
        typeof status !== "number" ||
        status >= 500 ||
        status === 429
      ) {
        rejection.current = "toast";
        setUnknownSubmission(
          code !== "TPIN_LOCKED" &&
            code !== "MONEY_COOLDOWN" &&
            (typeof status !== "number" || status >= 500),
        );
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
        setSent(false);
      } else if (code !== "TPIN_INVALID") {
        rejection.current = "business";
        setUnknownSubmission(false);
      }
      throw error;
    }
  });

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
          result.state === "pending"
            ? "The status will update here."
            : result.state === "success"
              ? undefined
              : reasonText(result),
      }
    : error && rejection.current === "processing"
      ? {
          status: "pending" as const,
          title: "Recharge pending",
          message: "The payment status is still unknown.",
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

  function startNew() {
    money.reset();
    rejection.current = undefined;
    setSent(false);
    setUnknownSubmission(false);
    setStep(0);
    setLookupNumber("");
    setPlan(undefined);
    setResultClosed(false);
    resetDraft();
    onKindChange("prepaid");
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
  const contextRows = [
    ...(operatorName ? [{ label: "Operator", value: operatorName }] : []),
    ...(prepaid && circleName ? [{ label: "Circle", value: circleName }] : []),
  ];

  return (
    <ServicePaymentLayout
      context={
        active && (
          <PaymentOverview
            amount={sent ? undefined : payment?.amount}
            balance={wallet.currentData}
            reportHref="/reports?service=recharge"
            loading={wallet.isLoading}
          >
            {contextRows.length > 0 && (
              <PaymentDetails title="Recharge details" rows={contextRows} />
            )}
          </PaymentOverview>
        )
      }
      form={
        <>
          <Paper
            variant="outlined"
            sx={{ p: { xs: 2, sm: 3 }, minWidth: 0, borderRadius: "var(--rd-fx-radius-card)" }}
          >
            <Box
              sx={{
                "& > .MuiStack-root > section[aria-labelledby] + div.MuiStack-root": actionLayout,
              }}
            >
              <StepperForm
                activeStep={step}
                onStepChange={setStep}
                onSubmit={pay}
                keyboardShortcuts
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
                      trigger(prepaid ? [...numberFields] : ["number", "operatorCode"]),
                    content: (
                      <>
                        <ToggleButtonGroup
                          aria-label="Recharge type"
                          exclusive
                          size="small"
                          value={kind}
                          onChange={(_, value: Kind | null) => {
                            if (value) onKindChange(value);
                          }}
                          sx={{ alignSelf: { sm: "flex-start" } }}
                        >
                          {(Object.keys(kinds) as Kind[]).map((value) => (
                            <ToggleButton
                              key={value}
                              value={value}
                              sx={{ flex: { xs: 1, sm: "initial" } }}
                            >
                              {kinds[value]}
                            </ToggleButton>
                          ))}
                        </ToggleButtonGroup>
                        {catalogueMissing ? (
                          <Stack alignItems="center">
                            <EmptyState title="Recharge options unavailable" />
                            <Button
                              variant="outlined"
                              onClick={() => {
                                if (operators.isError) void operators.refetch();
                                if (circles.isError) void circles.refetch();
                              }}
                            >
                              Retry
                            </Button>
                          </Stack>
                        ) : (
                          <Box
                            sx={{
                              ...formColumnSx,
                              gap: 2,
                            }}
                          >
                            <TextField
                              id="recharge-number"
                              label={numberLabel}
                              fullWidth
                              required
                              autoComplete="off"
                              inputProps={{
                                inputMode: mobile ? "numeric" : "text",
                                maxLength: mobile ? 10 : 16,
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
                          </Box>
                        )}
                      </>
                    ),
                  },
                  {
                    label: "Amount",
                    validate: () => trigger(["amount"]),
                    content: (
                      <>
                        <Box
                          sx={{
                            ...formColumnSx,
                            gap: 2,
                            alignItems: "start",
                          }}
                        >
                          <PaymentAmountField
                            available={wallet.currentData?.available}
                            id="recharge-amount"
                            required={!plan}
                            value={plan ? (plan.amount / 100).toFixed(2) : draft.amount}
                            error={Boolean(errors.amount)}
                            helperText={errors.amount?.message}
                            onChange={(event) => update("amount", event.target.value)}
                          />
                          {prepaid && (
                            <Button
                              variant="outlined"
                              onClick={() => setShowPlans(true)}
                              sx={{ justifySelf: { md: "start" } }}
                            >
                              Browse plans
                            </Button>
                          )}
                        </Box>
                        {plan && (
                          <Paper variant="outlined" sx={{ p: 2 }}>
                            <Typography fontWeight={600}>
                              {amountLabel(plan.amount)} · {plan.description}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              {plan.validity}
                            </Typography>
                          </Paper>
                        )}
                        {payment && <PaymentBreakdown amount={payment.amount} />}
                      </>
                    ),
                  },
                  {
                    label: "Confirm",
                    content: payment && <PaymentBreakdown amount={payment.amount} />,
                  },
                ]}
              />
              {step === 2 && sent && (
                <Stack spacing={1.5} sx={{ mt: 2 }}>
                  {!outcome && unknownSubmission && (
                    <Alert severity="warning">
                      The recharge status is unknown and no transaction ID was returned. Do not pay
                      again — check Today or Reports before trying again, or retry the same recharge
                      with a fresh TPIN.
                    </Alert>
                  )}
                  <Stack justifyContent="flex-end" gap={1} sx={actionLayout}>
                    {outcome ? (
                      <>
                        <Button aria-keyshortcuts="Enter" onClick={() => setResultClosed(false)}>
                          View result
                        </Button>
                        <Button variant="contained" onClick={startNew}>
                          New transaction
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="contained"
                        onClick={pay}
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
                  operatorCode={operatorCode}
                  circleCode={circleCode}
                  onClose={() => setShowPlans(false)}
                  onSelect={(selected) => {
                    update("amount", "");
                    setPlan(selected);
                    setShowPlans(false);
                  }}
                />
              )}
              <TpinDialog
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
                  open={active && !resultClosed}
                  {...outcome}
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
                  onNew={startNew}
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
                        onClick={() => void current.refetch()}
                        sx={{ flexBasis: "100%" }}
                      >
                        Check status
                      </Button>
                    ) : undefined
                  }
                >
                  {outcome.status === "pending" && current.isError && (
                    <Typography role="alert" variant="body2">
                      Couldn&apos;t get the latest status. Check again before retrying.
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
            </Box>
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
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="smartphone" />}
        title="Recharge"
        description="Recharge prepaid and postpaid mobiles and DTH."
        navigation={
          <SegmentedTabs
            revealOptions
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
        role="tabpanel"
        aria-labelledby="recharge-tab-flow"
        hidden={today}
      >
        <RechargeForm key={kind} active={!today} kind={kind} onKindChange={setKind} />
      </Box>
      <Box
        id="recharge-panel-today"
        role="tabpanel"
        aria-labelledby="recharge-tab-today"
        hidden={!today}
        sx={{ minWidth: 0 }}
      >
        {today && <TodayHistory service="recharge" />}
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
