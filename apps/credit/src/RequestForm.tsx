import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { Link } from "react-router-dom";
import {
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  TextField,
  Tooltip,
} from "@mui/material";
import { api, type GetCreditAccountsApiResponse } from "@rd/api-client";
import { ServicePageLayout } from "@rd/history";
import { describeApiError, isUnresolvedMoneyError } from "@rd/platform";
import {
  Alert,
  formColumnSx,
  BankMark,
  Box,
  Button,
  monoSx,
  Paper,
  PaymentAmountField,
  ServiceIcon,
  ServicePaymentReceipt,
  Stack,
  StepperForm,
  SummaryCard,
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

type FormValues = Draft & { slip: File | null };
type Attempt = { payload: string; file?: File; key: string; slipId?: string };

const stepFields = [
  ["accountId"],
  ["mode", "amount", "depositDate", "utr", "branch"],
  ["slip", "remarks"],
] as const satisfies ReadonlyArray<ReadonlyArray<keyof FormValues>>;

function firstInvalidField(feedback: Feedback) {
  for (const [step, fields] of stepFields.entries()) {
    const field = fields.find((name) => feedback[name]);
    const message = field && feedback[field];
    if (field && message) return { step, field, message };
  }
}

function CopyValue({ label, bank, value }: { label: string; bank: string; value: string }) {
  const [feedback, setFeedback] = useState<string>();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("Copied");
    } catch {
      setFeedback("Could not copy");
    }
  }

  return (
    <Tooltip title={feedback ?? ""} open={Boolean(feedback)} onClose={() => setFeedback(undefined)}>
      <Button size="small" aria-label={`Copy ${label} for ${bank}`} onClick={() => void copy()}>
        Copy {label}
      </Button>
    </Tooltip>
  );
}

export function RequestForm({
  accounts,
  limits,
  visible,
  onViewRequests,
}: GetCreditAccountsApiResponse & { visible: boolean; onViewRequests: (id: string) => void }) {
  const [step, setStep] = useState(0);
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
      );
      const messages = {
        ...prepared.errors,
        slip: values.slip ? checkSlip(values.slip) : undefined,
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

  useEffect(() => {
    if (!focusField || !visible) return;
    setFocus(focusField);
    setFocusField(undefined);
  }, [focusField, setFocus, visible]);

  function update<Field extends keyof FormValues>(field: Field, value: FormValues[Field]) {
    setUnknownSubmission(false);
    setValue<keyof FormValues>(field, value);
    clearErrors(field);
  }

  function chooseMode(mode: Draft["mode"]) {
    update("mode", mode);
    update("utr", "");
    update("branch", "");
  }

  function changeSlip(file?: File) {
    update("slip", file ?? null);
    const message = file && checkSlip(file);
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

  async function submit() {
    if (inFlight.current || remaining) return;
    const values = getValues();
    const file = values.slip ?? undefined;
    const prepared = prepareRequest(values, account, limits);
    if (!prepared.body) {
      const invalid = firstInvalidField(prepared.errors);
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
      if (file && !operation.slipId)
        operation.slipId = (await upload({ body: file }).unwrap()).slipId;
      creatingRequest = true;
      const request = await create({
        body: { ...prepared.body, slipId: operation.slipId },
        "idempotency-key": operation.key,
      }).unwrap();
      setUnknownSubmission(false);
      setSubmitted(request);
      setResultOpen(true);
    } catch (error) {
      setUnknownSubmission(creatingRequest && isUnresolvedMoneyError(error));
      const invalid = firstInvalidField(submitFeedback(error));
      if (invalid) {
        if (invalid.field === "slip") attempt.current = undefined;
        setError(invalid.field, { type: "server", message: invalid.message });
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

  function textField(field: "amount" | "depositDate" | "utr" | "branch" | "remarks") {
    return {
      id: `credit-${field}`,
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

  const review = step === 2 ? prepareRequest(draft, account, limits).body : undefined;
  const steps = [
    {
      label: "Company account",
      content: (
        <FormControl error={Boolean(errors.accountId)}>
          <RadioGroup
            aria-label="Company account"
            aria-describedby={errors.accountId ? "credit-account-error" : undefined}
            value={draft.accountId}
            onChange={(_, value) => {
              update("accountId", value);
              chooseMode("");
            }}
            sx={{
              ...formColumnSx,
              gap: 1.5,
            }}
          >
            {accounts.map((item, index) => (
              <Paper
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
                      inputRef={index === 0 ? register("accountId").ref : undefined}
                      inputProps={{ "aria-label": item.bankName }}
                    />
                  }
                  label={
                    <Stack direction="row" alignItems="center" gap={1.25} sx={{ minWidth: 0 }}>
                      <BankMark name={item.bankName} code={item.ifsc} size="medium" />
                      <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Typography fontWeight={700}>{item.bankName}</Typography>
                        <Typography variant="body2">Account ending {item.accountLast4}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          IFSC {item.ifsc}
                        </Typography>
                      </Box>
                    </Stack>
                  }
                  sx={{ width: "100%", m: 0, alignItems: "flex-start" }}
                />
                <Box sx={{ pl: 4 }}>
                  <Stack direction="row" flexWrap="wrap" gap={0.5} mt={0.5}>
                    <CopyValue
                      label="account ending"
                      bank={item.bankName}
                      value={item.accountLast4}
                    />
                    <CopyValue label="IFSC" bank={item.bankName} value={item.ifsc} />
                  </Stack>
                </Box>
              </Paper>
            ))}
          </RadioGroup>
          {errors.accountId && (
            <FormHelperText id="credit-account-error">{errors.accountId.message}</FormHelperText>
          )}
        </FormControl>
      ),
    },
    {
      label: "Deposit",
      content: (
        <>
          <FormControl component="fieldset" required error={Boolean(errors.mode)}>
            <FormLabel component="legend">Payment mode</FormLabel>
            <RadioGroup
              row
              aria-label="Payment mode"
              aria-describedby={errors.mode ? "credit-mode-error" : undefined}
              value={draft.mode}
              onChange={(_, value) => chooseMode(value as Draft["mode"])}
            >
              {account?.modes.map((mode, index) => (
                <FormControlLabel
                  key={mode}
                  value={mode}
                  control={<Radio inputRef={index === 0 ? register("mode").ref : undefined} />}
                  label={modeLabels[mode]}
                />
              ))}
            </RadioGroup>
            {errors.mode && (
              <FormHelperText id="credit-mode-error">{errors.mode.message}</FormHelperText>
            )}
          </FormControl>
          <Box
            sx={{
              ...formColumnSx,
              gap: 2,
            }}
          >
            <PaymentAmountField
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
              inputProps={{ min: istDay(30), max: istDay() }}
            />
            {draft.mode && draft.mode !== "cash" && (
              <TextField
                {...textField("utr")}
                required
                label="UTR / reference"
                inputProps={{ maxLength: 22, autoCapitalize: "characters" }}
                helperText={errors.utr?.message ?? "6–22 letters or digits"}
              />
            )}
            {draft.mode === "cash" && (
              <TextField
                {...textField("branch")}
                label="Branch (optional)"
                inputProps={{ maxLength: 60 }}
              />
            )}
          </Box>
        </>
      ),
    },
    {
      label: "Slip & review",
      content: (
        <>
          <FormControl error={Boolean(errors.slip)}>
            <FormLabel>Deposit slip (optional)</FormLabel>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" mt={0.5}>
              <Button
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
                {draft.slip && !checkSlip(draft.slip) ? "Replace slip" : "Choose slip"}
                <Box
                  component="input"
                  ref={register("slip").ref}
                  type="file"
                  accept={slipTypes.join(",")}
                  aria-label="Deposit slip"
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
                <Button size="small" disabled={busy} onClick={() => changeSlip()}>
                  Remove slip
                </Button>
              )}
              {draft.slip && !checkSlip(draft.slip) && (
                <Typography variant="body2" sx={{ overflowWrap: "anywhere", maxWidth: "100%" }}>
                  {draft.slip.name}
                </Typography>
              )}
            </Stack>
            <FormHelperText id="credit-slip-help">
              {errors.slip?.message ?? "PNG, JPEG or PDF, up to 1 MB"}
            </FormHelperText>
          </FormControl>
          <TextField
            {...textField("remarks")}
            label="Remarks (optional)"
            inputProps={{ maxLength: 140 }}
          />
          {unknownSubmission && (
            <Alert
              severity="warning"
              action={
                <Button component={Link} to="/credit?tab=today" size="small">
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
          <Paper
            variant="outlined"
            sx={{
              p: { xs: 2, sm: 2.5 },
              "& > .MuiStack-root > div.MuiStack-root:last-child": {
                flexDirection: { xs: "column", sm: "row" },
                "& > .MuiButton-root": { width: { xs: "100%", sm: "auto" } },
              },
            }}
          >
            <StepperForm
              steps={steps.map((item, index) => ({
                ...item,
                validate: () => trigger([...stepFields[index]], { shouldFocus: true }),
              }))}
              activeStep={step}
              keyboardShortcuts
              completedSteps={
                step > 0 &&
                account && (
                  <Stack gap={1}>
                    <SummaryCard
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
                    {step === 2 && review && (
                      <SummaryCard
                        title="Deposit"
                        name={amountLabel(review.amount)}
                        avatar={<ServiceIcon name="wallet" />}
                        detail={
                          <Stack gap={0.5}>
                            <span>
                              {draft.mode && modeLabels[draft.mode]} · {draft.depositDate} (IST)
                            </span>
                            {draft.utr && (
                              <Box component="span" sx={monoSx}>
                                UTR / reference {draft.utr}
                              </Box>
                            )}
                            {draft.branch && <span>Branch {draft.branch}</span>}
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
              onSubmit={() => void submit()}
              submitLabel={busy ? "Submitting…" : "Submit request"}
              busy={busy || (step === 2 && remaining > 0)}
            />
            {result && (
              <ServicePaymentReceipt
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
                  result.state === "pending"
                    ? "We’ll update your wallet after it is approved."
                    : requestStatus(result).reason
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
                      variant="contained"
                      onClick={() => {
                        setResultOpen(false);
                        onViewRequests(result.id);
                      }}
                    >
                      Track this request
                    </Button>
                    {supportHref(result.id) && (
                      <Button component={Link} to={supportHref(result.id)!}>
                        Get help with this request
                      </Button>
                    )}
                    <Button onClick={resetForm}>New request</Button>
                    <Button onClick={() => setResultOpen(false)}>Close</Button>
                  </>
                }
                onClose={() => setResultOpen(false)}
              />
            )}
          </Paper>
        </>
      }
    />
  );
}
