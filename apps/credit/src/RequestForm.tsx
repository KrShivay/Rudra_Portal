import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { Link } from "react-router-dom";
import {
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  IconButton,
  Radio,
  RadioGroup,
  TextField,
  Tooltip,
} from "@mui/material";
import CheckOutlined from "@mui/icons-material/CheckOutlined";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import { api, type GetCreditAccountsApiResponse } from "@rd/api-client";
import { ServicePageLayout } from "@rd/history";
import {
  describeApiError,
  isUnresolvedMoneyError,
  useLanguage,
  useLeaveGuard,
  useOutcomeSupport,
} from "@rd/platform";
import {
  Alert,
  formColumnSx,
  BankMark,
  Box,
  Button,
  Dialog,
  focusFirstError,
  formatDate,
  monoSx,
  Paper,
  PaymentAmountField,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentReceipt,
  Stack,
  StepperForm,
  SummaryCard,
  TpinDialog,
  Typography,
  useRemainingSeconds,
} from "@rd/ui";
import {
  amountLabel,
  checkSlip,
  emptyDraft,
  istDay,
  modeLabels,
  prepareRequest,
  requestStatus,
  slipTypes,
  submitFeedback,
  supportHref,
  type CreditRequest,
  type Draft,
  type Feedback,
} from "./credit";

import { creditMessages } from "./messages";
import { useCreditTpin } from "./credit-tpin";

type FormValues = Draft & { slip: File | null };
type Attempt = { payload: string; file?: File; key: string; slipId?: string };

const stepFields = [
  ["accountId"],
  ["mode", "amount", "depositDate", "utr", "branchName", "branchCode"],
  ["slip", "remarks"],
] as const satisfies ReadonlyArray<ReadonlyArray<keyof FormValues>>;

function firstInvalidField(feedback: Feedback) {
  for (const [step, fields] of stepFields.entries()) {
    const field = fields.find((name) => feedback[name]);
    const message = field && feedback[field];
    if (field && message) return { step, field };
  }
}

function CopyValue({
  label,
  bank,
  value,
  testId,
}: {
  label: string;
  bank: string;
  value: string;
  testId: string;
}) {
  const [feedback, setFeedback] = useState<string>();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("Copied");
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback("Could not copy");
    }
  }

  return (
    <Tooltip
      title={feedback ?? `Copy ${label}`}
      onClose={() => {
        if (feedback) setFeedback(undefined);
      }}
    >
      <IconButton
        data-testid={testId}
        size="small"
        aria-label={`Copy ${label} for ${bank}`}
        onClick={() => void copy()}
        sx={{ "@media print": { display: "none" } }}
      >
        {copied ? (
          <CheckOutlined fontSize="small" color="success" />
        ) : (
          <ContentCopyOutlined fontSize="small" />
        )}
      </IconButton>
    </Tooltip>
  );
}

export function RequestForm({
  accounts,
  limits,
  visible,
  onViewRequests,
}: GetCreditAccountsApiResponse & { visible: boolean; onViewRequests: (id: string) => void }) {
  const { language } = useLanguage();
  const msg = creditMessages[language];
  const tpinPrompt = useCreditTpin();
  const support = useOutcomeSupport();
  const [step, setStep] = useState(0);
  const [pendingChange, setPendingChange] = useState<
    { kind: "mode"; mode: Draft["mode"] } | { kind: "account"; accountId: string }
  >();
  const [submitted, setSubmitted] = useState<CreditRequest>();
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [resultOpen, setResultOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const [focusField, setFocusField] = useState<keyof FormValues>();
  const inFlight = useRef(false);
  const attempt = useRef<Attempt>();
  const remaining = useRemainingSeconds(retryUntil);
  const [upload] = api.endpoints.uploadCreditSlip.useMutation();
  const [create] = api.endpoints.createCreditRequest.useMutation();
  const detail = api.endpoints.getCreditRequest.useQuery(
    { id: submitted?.id ?? "" },
    { skip: !submitted || !resultOpen || !visible, refetchOnMountOrArgChange: true },
  );
  const result = detail.currentData ?? submitted;
  const {
    register,
    watch,
    getValues,
    setValue,
    clearErrors,
    setError,
    setFocus,
    trigger,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: { ...emptyDraft(), slip: null },
    resolver: (values) => {
      const prepared = prepareRequest(
        values,
        accounts.find(({ id }) => id === values.accountId),
        limits,
        language,
      );
      const messages = {
        ...prepared.errors,
        slip: values.slip ? checkSlip(values.slip, language) : msg.slipRequired,
      };
      const fieldErrors: FieldErrors<FormValues> = {};
      for (const field of stepFields.flat()) {
        const message = messages[field];
        if (message) fieldErrors[field] = { type: "validate", message };
      }
      return Object.keys(fieldErrors).length
        ? { values: {}, errors: fieldErrors }
        : { values, errors: {} };
    },
  });
  const draft = watch();
  const account = accounts.find(({ id }) => id === draft.accountId);
  const leaveGuard = useLeaveGuard(
    !submitted &&
      (busy ||
        unknownSubmission ||
        step > 0 ||
        Boolean(draft.amount) ||
        Boolean(draft.utr) ||
        Boolean(draft.slip)),
    {
      title: "Leave this deposit request?",
      message: unknownSubmission
        ? "This request's status is unknown. Check Today before submitting another."
        : "Your entered deposit details will be lost if you leave now.",
    },
  );

  useEffect(() => {
    if (!focusField || !visible) return;
    setFocus(focusField);
    focusFirstError();
    setFocusField(undefined);
  }, [focusField, setFocus, visible]);

  function update<Field extends keyof FormValues>(field: Field, value: FormValues[Field]) {
    setUnknownSubmission(false);
    setValue<keyof FormValues>(field, value);
    clearErrors(field);
  }

  function applyMode(mode: Draft["mode"]) {
    update("mode", mode);
    update("utr", "");
  }

  function applyAccount(accountId: string) {
    update("accountId", accountId);
    update("mode", "");
    update("utr", "");
  }

  function requestModeChange(mode: Draft["mode"]) {
    if (busy || mode === draft.mode) return;
    if (draft.utr.trim()) {
      setPendingChange({ kind: "mode", mode });
      return;
    }
    applyMode(mode);
  }

  function requestAccountChange(accountId: string) {
    if (busy || accountId === draft.accountId) return;
    if (draft.mode || draft.utr.trim()) {
      setPendingChange({ kind: "account", accountId });
      return;
    }
    applyAccount(accountId);
  }

  function confirmChange() {
    if (!pendingChange) return;
    if (pendingChange.kind === "mode") applyMode(pendingChange.mode);
    else applyAccount(pendingChange.accountId);
    setPendingChange(undefined);
  }

  function changeSlip(file?: File) {
    update("slip", file ?? null);
    const message = file && checkSlip(file, language);
    if (message) setError("slip", { type: "validate", message });
  }

  function resetForm() {
    attempt.current = undefined;
    setUnknownSubmission(false);
    setSubmitted(undefined);
    setResultOpen(false);
    setRetryUntil(0);
    reset();
    setStep(0);
  }

  async function submit(tpin: string) {
    if (inFlight.current || remaining) return;
    const values = getValues();
    const file = values.slip ?? undefined;
    const prepared = prepareRequest(values, account, limits, language);
    const slipError = file ? checkSlip(file, language) : msg.slipRequired;
    if (!prepared.body || !file || slipError) {
      tpinPrompt.close();
      const invalid = firstInvalidField({ ...prepared.errors, slip: slipError });
      if (invalid) {
        await trigger([...stepFields[invalid.step]]);
        setStep(invalid.step);
        setFocusField(invalid.field);
      }
      return;
    }
    const payload = JSON.stringify(prepared.body);
    let operation = attempt.current;
    if (!operation || operation.payload !== payload || operation.file !== file) {
      operation = { payload, file, key: crypto.randomUUID() };
      attempt.current = operation;
    }

    inFlight.current = true;
    setBusy(true);
    let creatingRequest = false;
    try {
      if (!operation.slipId) operation.slipId = (await upload({ body: file }).unwrap()).slipId;
      creatingRequest = true;
      const task = create({
        body: { ...prepared.body, slipId: operation.slipId, tpin },
        "idempotency-key": operation.key,
      }).unwrap();
      tpin = "";
      const request = await task;
      tpinPrompt.close();
      setUnknownSubmission(false);
      setSubmitted(request);
      setResultOpen(true);
    } catch (error) {
      if (tpinPrompt.handle(error)) return;
      setUnknownSubmission(creatingRequest && isUnresolvedMoneyError(error));
      const feedback = submitFeedback(error, language);
      const invalid = firstInvalidField(feedback);
      if (invalid) {
        if (invalid.field === "slip") attempt.current = undefined;
        for (const field of stepFields.flat()) {
          const message = feedback[field];
          if (message) setError(field, { type: "server", message });
        }
        setStep(invalid.step);
        setFocusField(invalid.field);
      }
      const { retryAfter } = describeApiError(error);
      setRetryUntil(retryAfter ? Date.now() + retryAfter * 1000 : 0);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function textField(
    field: "amount" | "depositDate" | "utr" | "branchName" | "branchCode" | "remarks",
  ) {
    return {
      id: `credit-${field}`,
      name: field,
      fullWidth: true,
      size: "small" as const,
      autoComplete: "off",
      inputRef: register(field).ref,
      value: draft[field],
      disabled: busy,
      error: Boolean(errors[field]),
      helperText: errors[field]?.message,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        update(field, field === "utr" ? event.target.value.toUpperCase() : event.target.value),
    };
  }

  const steps = [
    {
      label: "Company account",
      content: (
        <FormControl error={Boolean(errors.accountId)}>
          <RadioGroup
            data-testid="credit-account-options"
            aria-label="Company account"
            aria-describedby={errors.accountId ? "credit-account-error" : undefined}
            value={draft.accountId}
            onChange={(_, value) => requestAccountChange(value)}
            sx={{
              ...formColumnSx,
              gap: 1.5,
            }}
          >
            {accounts.map((item, index) => (
              <Paper
                data-testid={`credit-account-row-${item.id}`}
                key={item.id}
                variant="outlined"
                sx={{
                  p: 1.5,
                  borderColor: item.id === draft.accountId ? "primary.main" : "divider",
                }}
              >
                <FormControlLabel
                  value={item.id}
                  control={
                    <Radio
                      data-testid="credit-account-radio"
                      inputRef={index === 0 ? register("accountId").ref : undefined}
                      inputProps={{
                        ...{ "data-testid": `credit-account-option-${item.id}` },
                        "aria-label": item.bankName,
                      }}
                    />
                  }
                  label={
                    <Stack direction="row" alignItems="center" gap={1.25} sx={{ minWidth: 0 }}>
                      <BankMark name={item.bankName} code={item.ifsc} size="medium" />
                      <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
                        {item.bankName}
                      </Typography>
                    </Stack>
                  }
                  sx={{ width: "100%", m: 0, alignItems: "center" }}
                />
                <Stack spacing={0.25} sx={{ pl: 4.75, mt: 0.25, minWidth: 0 }}>
                  <Stack direction="row" alignItems="center" gap={0.5} flexWrap="wrap">
                    <Typography variant="body2">
                      Account ending{" "}
                      <Box component="span" sx={monoSx}>
                        {item.accountLast4}
                      </Box>
                    </Typography>
                    <CopyValue
                      testId={`credit-account-copy-ending-${item.id}`}
                      label="account ending"
                      bank={item.bankName}
                      value={item.accountLast4}
                    />
                  </Stack>
                  <Stack direction="row" alignItems="center" gap={0.5} flexWrap="wrap">
                    <Typography variant="body2" color="text.secondary">
                      IFSC{" "}
                      <Box component="span" sx={monoSx}>
                        {item.ifsc}
                      </Box>
                    </Typography>
                    <CopyValue
                      testId={`credit-account-copy-ifsc-${item.id}`}
                      label="IFSC"
                      bank={item.bankName}
                      value={item.ifsc}
                    />
                  </Stack>
                </Stack>
              </Paper>
            ))}
          </RadioGroup>
          {errors.accountId && (
            <FormHelperText data-testid="credit-account-error" id="credit-account-error">
              {errors.accountId.message}
            </FormHelperText>
          )}
        </FormControl>
      ),
    },
    {
      label: "Deposit",
      content: (
        <>
          <FormControl
            component="fieldset"
            required
            error={Boolean(errors.mode)}
            aria-invalid={errors.mode ? true : undefined}
            aria-describedby={errors.mode ? "credit-mode-error" : undefined}
          >
            <FormLabel component="legend" sx={{ mb: 0.75 }}>
              Payment mode
            </FormLabel>
            <SegmentedTabs
              testId="credit-mode"
              revealOptions
              label="Payment mode"
              value={(draft.mode || false) as Draft["mode"]}
              onChange={(value) => requestModeChange(value)}
              tabs={(account?.modes ?? []).map((mode) => ({
                value: mode,
                label: modeLabels[mode],
              }))}
            />
            {errors.mode && (
              <FormHelperText data-testid="credit-mode-error" id="credit-mode-error">
                {errors.mode.message}
              </FormHelperText>
            )}
          </FormControl>
          <Box
            sx={{
              ...formColumnSx,
              gap: 2,
            }}
          >
            <PaymentAmountField
              testId="credit-amount"
              {...textField("amount")}
              required
              helperText={
                errors.amount?.message ??
                `${amountLabel(limits.minAmount)} to ${amountLabel(limits.maxAmount)}`
              }
            />
            <TextField
              {...textField("depositDate")}
              required
              type="date"
              label="Deposit date (IST)"
              InputLabelProps={{ shrink: true }}
              inputProps={{
                "data-testid": "credit-deposit-date",
                min: istDay(limits.depositDateWindowDays),
                max: istDay(),
              }}
            />
            <TextField
              {...textField("utr")}
              required={Boolean(draft.mode && draft.mode !== "cash")}
              label={msg.utr}
              inputProps={{
                "data-testid": "credit-utr",
                maxLength: 22,
                autoCapitalize: "characters",
              }}
              helperText={errors.utr?.message ?? "6–22 letters or digits"}
            />
            <TextField
              {...textField("branchName")}
              required
              label={msg.branchName}
              inputProps={{ "data-testid": "credit-branch-name", maxLength: 55 }}
            />
            <TextField
              {...textField("branchCode")}
              required
              label={msg.branchCode}
              inputProps={{ "data-testid": "credit-branch-code", maxLength: 15 }}
            />
          </Box>
        </>
      ),
    },
    {
      label: "Slip & review",
      content: (
        <>
          <FormControl required error={Boolean(errors.slip)}>
            <FormLabel>{msg.slip}</FormLabel>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" mt={0.5}>
              <Button
                testId="credit-slip-choose"
                component="label"
                variant="outlined"
                size="small"
                disabled={busy}
                tabIndex={-1}
                sx={{
                  "&:focus-within": {
                    outline: "2px solid",
                    outlineColor: "primary.main",
                    outlineOffset: 2,
                  },
                }}
              >
                {draft.slip && !checkSlip(draft.slip, language) ? "Replace slip" : "Choose slip"}
                <Box
                  data-testid="credit-slip-input"
                  component="input"
                  ref={register("slip").ref}
                  type="file"
                  accept={slipTypes.join(",")}
                  aria-label={msg.slip}
                  aria-invalid={Boolean(errors.slip)}
                  aria-describedby="credit-slip-help"
                  disabled={busy}
                  onChange={(event) => {
                    changeSlip(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                  sx={{ position: "absolute", width: "1px", height: "1px", clipPath: "inset(50%)" }}
                />
              </Button>
              {(draft.slip || errors.slip) && (
                <Button
                  testId="credit-slip-remove"
                  size="small"
                  disabled={busy}
                  onClick={() => changeSlip()}
                >
                  Remove slip
                </Button>
              )}
              {draft.slip && !checkSlip(draft.slip, language) && (
                <Typography variant="body2" sx={{ overflowWrap: "anywhere", maxWidth: "100%" }}>
                  {draft.slip.name}
                </Typography>
              )}
            </Stack>
            <FormHelperText data-testid="credit-slip-feedback" id="credit-slip-help">
              {errors.slip?.message ?? msg.slipHelp}
            </FormHelperText>
          </FormControl>
          <TextField
            {...textField("remarks")}
            required
            label={msg.remarks}
            inputProps={{ "data-testid": "credit-remarks", maxLength: 140 }}
          />
          {unknownSubmission && (
            <Alert
              data-testid="credit-submit-unknown"
              severity="warning"
              action={
                <Button
                  testId="credit-check-today"
                  component={Link}
                  to="/credit?tab=today"
                  size="small"
                >
                  Check Today
                </Button>
              }
            >
              The credit request status is unknown and no request ID was returned. Do not submit
              again — check Today or Reports before trying again, or retry the same request.
            </Alert>
          )}
          {remaining > 0 && (
            <Typography role="timer" variant="body2" color="text.secondary">
              Try again in {remaining} {remaining === 1 ? "second" : "seconds"}.
            </Typography>
          )}
        </>
      ),
    },
  ];

  const modes = [...new Set((account ? [account] : accounts).flatMap((item) => item.modes))];
  const rules = [
    ["Minimum amount", amountLabel(limits.minAmount)],
    ["Maximum amount", amountLabel(limits.maxAmount)],
    ["Allowed modes", modes.map((mode) => modeLabels[mode]).join(", ")],
  ] as const;

  return (
    <ServicePageLayout
      service="credit"
      showContext={visible}
      reserveContext
      payment={{}}
      rules={rules}
      form={
        <>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
            <StepperForm
              testId="credit-request"
              steps={steps.map((item, index) => ({
                ...item,
                validate: async () => {
                  const ok = await trigger([...stepFields[index]], { shouldFocus: true });
                  if (!ok) focusFirstError();
                  return ok;
                },
              }))}
              activeStep={step}
              keyboardShortcuts
              completedSteps={
                step > 0 &&
                account && (
                  <Stack gap={1}>
                    <SummaryCard
                      testId="credit-account-summary"
                      title="Company account"
                      name={account.bankName}
                      avatar={<ServiceIcon name="settlement" />}
                      detail={
                        <Box component="span" sx={monoSx}>
                          Account ending {account.accountLast4} · {account.ifsc}
                        </Box>
                      }
                      onChange={() => setStep(0)}
                      changeDisabled={busy}
                    />
                    {step === 2 && (
                      <SummaryCard
                        testId="credit-deposit-summary"
                        title="Deposit"
                        name={amountLabel(Math.round(Number(draft.amount) * 100))}
                        avatar={<ServiceIcon name="wallet" />}
                        detail={
                          <Stack gap={0.5}>
                            <span>
                              {draft.mode && modeLabels[draft.mode]} ·{" "}
                              {formatDate(draft.depositDate)}
                            </span>
                            {draft.utr && (
                              <Box component="span" sx={monoSx}>
                                UTR / reference {draft.utr}
                              </Box>
                            )}
                            {draft.branchName && (
                              <span>
                                {draft.branchName} · {draft.branchCode}
                              </span>
                            )}
                          </Stack>
                        }
                        onChange={() => setStep(1)}
                        changeDisabled={busy}
                      />
                    )}
                  </Stack>
                )
              }
              onStepChange={setStep}
              onSubmit={tpinPrompt.start}
              submitLabel="Submit request"
              busyLabel={busy ? "Submitting…" : undefined}
              busy={busy || (step === 2 && remaining > 0)}
            />
            <TpinDialog
              testId="credit-tpin"
              open={tpinPrompt.open && visible}
              busy={busy}
              onCancel={tpinPrompt.close}
              onSubmit={(tpin) => void submit(tpin)}
              {...tpinPrompt.feedback}
            />
            {result && (
              <ServicePaymentReceipt
                testId={`credit-request-outcome-${result.state}`}
                open={resultOpen && visible}
                status={result.state}
                title={
                  result.state === "pending"
                    ? "Request submitted"
                    : `Request ${requestStatus(result).label.toLowerCase()}`
                }
                amount={result.amount}
                id={result.id}
                idLabel="Request ID"
                timestamp={result.decidedAt ?? result.createdAt}
                customerCollection={false}
                reference={
                  result.utrLast4
                    ? { label: "UTR / reference", value: "•••• " + result.utrLast4 }
                    : undefined
                }
                newLabel="New request"
                message={
                  result.message ??
                  (result.state === "pending"
                    ? "We’ll update your wallet after it is approved."
                    : requestStatus(result).reason)
                }
                support={
                  result.state !== "success"
                    ? support(result.decidedAt ?? result.createdAt)
                    : undefined
                }
                statusCheck={
                  result.state === "pending"
                    ? {
                        failed: detail.isError,
                        checking: detail.isFetching,
                        onCheck: () => void detail.refetch(),
                      }
                    : undefined
                }
                actions={
                  <>
                    <Button
                      testId={`credit-request-outcome-${result.state}-track`}
                      variant="contained"
                      onClick={() => {
                        setResultOpen(false);
                        onViewRequests(result.id);
                      }}
                    >
                      Track this request
                    </Button>
                    {supportHref(result.id) && (
                      <Button
                        testId="credit-request-help"
                        component={Link}
                        to={supportHref(result.id)!}
                      >
                        Get help with this request
                      </Button>
                    )}
                    <Button testId="credit-request-new" onClick={resetForm}>
                      New request
                    </Button>
                    <Button testId="credit-request-close" onClick={() => setResultOpen(false)}>
                      Close
                    </Button>
                  </>
                }
                onClose={() => setResultOpen(false)}
              />
            )}
            <Dialog
              testId="credit-switch-dialog"
              open={Boolean(pendingChange)}
              aria-labelledby="credit-switch-title"
              onClose={() => setPendingChange(undefined)}
            >
              <DialogTitle id="credit-switch-title">{msg.switchTitle}</DialogTitle>
              <DialogContent>
                <Typography>
                  {pendingChange?.kind === "account"
                    ? msg.switchAccountMessage
                    : msg.switchModeMessage}
                </Typography>
              </DialogContent>
              <DialogActions>
                <Button testId="credit-switch-cancel" onClick={() => setPendingChange(undefined)}>
                  {msg.cancel}
                </Button>
                <Button testId="credit-switch-confirm" variant="contained" onClick={confirmChange}>
                  {msg.discardAndChange}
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
