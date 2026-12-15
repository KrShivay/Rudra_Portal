import { useRef, useState, type ReactNode } from "react";
import { Box, TextField } from "@mui/material";
import {
  useListNetworkMembersQuery,
  useLookupNetworkRecipientMutation,
  useQuoteNetworkTransferMutation,
  useCreateNetworkTransferMutation,
  type LookupNetworkRecipientApiResponse as Recipient,
  type QuoteNetworkTransferApiResponse as Quote,
  type GetNetworkTransferApiResponse as Transfer,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  useLanguage,
  useLeaveGuard,
  WalletBalance,
} from "@rd/platform";
import {
  Alert,
  Button,
  fieldWidth,
  KeyValueList,
  monoSx,
  Paper,
  PaymentAmountField,
  SearchSelect,
  SensitiveInput,
  ServiceIcon,
  Stack,
  StepperForm,
  SummaryCard,
  Typography,
  useFieldErrors,
} from "@rd/ui";
import { networkMessages } from "./messages";
import { TransferResult, money } from "./TransferResult";

const identifierPattern =
  /^(?:[6-9]\d{9}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function memberStatus(member: Recipient) {
  if (member.status !== "active")
    return member.status === "pending" ? "Pending activation" : "Inactive";
  return member.consented ? "Consent accepted" : "Consent required";
}

function amountInPaise(value: string) {
  return /^\d{1,7}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : 0;
}

const serverFieldMap = {
  identifier: "identifier",
  recipientId: "recipient",
  amount: "amount",
  remarks: "remarks",
  tpin: "tpin",
} as const;

export function SendTransfer({
  kind,
  frame,
  setLocked,
}: {
  kind: Quote["kind"];
  frame: (form: ReactNode, preview?: { label: string; delta: number }) => ReactNode;
  setLocked: (locked: boolean) => void;
}) {
  const { language } = useLanguage();
  const msg = networkMessages[language];
  const {
    formRef,
    errorFor,
    helperFor,
    validate,
    showErrors,
    setFieldError,
    clearError,
    clearAll,
  } = useFieldErrors<"recipient" | "identifier" | "amount" | "remarks" | "tpin">();
  const credit = kind === "credit";
  const [search, setSearch] = useState("");
  const [memberCursor, setMemberCursor] = useState<string>();
  const [selected, setSelected] = useState<Recipient | null>(null);
  const [recipient, setRecipient] = useState<Recipient>();
  const [identifier, setIdentifier] = useState("");
  const [amount, setAmount] = useState("");
  const [remarks, setRemarks] = useState("");
  const [tpin, setTpin] = useState("");
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [quote, setQuote] = useState<Quote>();
  const [transfer, setTransfer] = useState<Transfer>();
  const [uncertain, setUncertain] = useState(false);
  const attempt = useRef<string>();
  const members = useListNetworkMembersQuery(
    { body: { search, cursor: memberCursor } },
    { skip: !credit, refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const [lookup, lookupState] = useLookupNetworkRecipientMutation();
  const [getQuote, quoteState] = useQuoteNetworkTransferMutation();
  const [send, sendState] = useCreateNetworkTransferMutation();
  const busy = lookupState.isLoading || quoteState.isLoading || sendState.isLoading;
  const leaveGuard = useLeaveGuard(
    !transfer &&
      (busy ||
        uncertain ||
        step > 0 ||
        Boolean(selected) ||
        identifier.length > 0 ||
        amount.length > 0 ||
        remarks.length > 0),
    {
      title: "Leave this network transfer?",
      message: uncertain
        ? "This transfer's status is unknown. Check Transfer history before trying again."
        : "Your entered transfer details will be lost if you leave now.",
      blockSearch: true,
    },
  );

  async function confirmRecipient() {
    setError("");
    if (credit) {
      const ok = validate(() => ({
        recipient: !selected
          ? msg.recipientRequired
          : selected.status !== "active" || !selected.consented
            ? memberStatus(selected)
            : undefined,
      }));
      if (!ok || !selected) return false;
      setRecipient(selected);
      return true;
    }
    const trimmed = identifier.trim();
    const ok = validate(() => ({
      identifier: !trimmed
        ? msg.identifierRequired
        : identifierPattern.test(trimmed)
          ? undefined
          : msg.identifierInvalid,
    }));
    if (!ok) return false;
    try {
      const found = await lookup({ body: { identifier: trimmed } }).unwrap();
      if (!found || found.status !== "active") {
        setFieldError("identifier", msg.agentInactive);
        return false;
      }
      setRecipient(found);
      return true;
    } catch (failure) {
      const mapped = extractFieldErrors(failure, serverFieldMap);
      if (mapped) showErrors(mapped);
      else setFieldError("identifier", describeApiError(failure).message);
      return false;
    } finally {
      lookupState.reset();
    }
  }

  async function review() {
    setError("");
    const value = amountInPaise(amount);
    const ok = validate(() => ({
      amount: !amount.trim() ? msg.amountRequired : value < 100 ? msg.amountMin : undefined,
    }));
    if (!ok) return false;
    try {
      const result = await getQuote({
        body: { kind, recipientId: recipient!.id, amount: value },
      }).unwrap();
      setQuote(result);
      attempt.current = undefined;
      return true;
    } catch (failure) {
      const mapped = extractFieldErrors(failure, serverFieldMap);
      if (mapped) showErrors(mapped);
      else setError(describeApiError(failure).message);
      return false;
    } finally {
      quoteState.reset();
    }
  }

  async function submit() {
    if (!quote || sendState.isLoading) return;
    if (!validate(() => ({ tpin: /^\d{6}$/.test(tpin) ? undefined : msg.tpinInvalid }))) return;
    setLocked(true);
    setError("");
    attempt.current ??= crypto.randomUUID();
    setTpin("");
    try {
      const result = await send({
        "idempotency-key": attempt.current,
        body: { quoteId: quote.id, expectedTotal: quote.total, remarks: remarks.trim(), tpin },
      }).unwrap();
      setTransfer(result);
      setStep(0);
      setSelected(null);
      setRecipient(undefined);
      setIdentifier("");
      setAmount("");
      setRemarks("");
      clearAll();
      setQuote(undefined);
      setUncertain(false);
      attempt.current = undefined;
      setLocked(false);
    } catch (failure) {
      const response = failure as { status?: unknown; data?: { code?: string } } | undefined;
      const unknown =
        typeof response?.status !== "number" ||
        response.status >= 500 ||
        response.data?.code === "REQUEST_IN_PROGRESS";
      const stillUncertain = unknown || (uncertain && response?.data?.code !== "QUOTE_INVALID");
      setUncertain(stillUncertain);
      setLocked(stillUncertain);
      const mapped = extractFieldErrors(failure, serverFieldMap);
      if (mapped) {
        if (mapped.recipient || mapped.identifier) setStep(0);
        else if (mapped.amount || mapped.remarks) setStep(1);
        showErrors(mapped);
      } else {
        setError(describeApiError(failure).message);
      }
    } finally {
      sendState.reset();
    }
  }

  const preview =
    quote && step === 2 && !transfer
      ? { label: "After this transfer", delta: -quote.total }
      : undefined;

  return frame(
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <StepperForm
        activeStep={step}
        completedSteps={
          step > 0 &&
          recipient && (
            <SummaryCard
              title="Recipient"
              name={recipient.name ?? recipient.id}
              avatar={<ServiceIcon name="hub" />}
              detail={
                <Box component="span" sx={monoSx}>
                  {recipient.mobile}
                </Box>
              }
              onChange={() => {
                if (uncertain) return;
                setStep(0);
                setError("");
                clearAll();
                setTpin("");
              }}
              changeDisabled={busy || uncertain}
            />
          )
        }
        busy={busy}
        busyLabel={
          sendState.isLoading ? "Sending…" : quoteState.isLoading ? "Quoting…" : "Checking…"
        }
        hideActions={uncertain}
        onStepChange={(next) => {
          if (uncertain) return;
          setStep(next);
          setError("");
          clearAll();
          setTpin("");
        }}
        submitLabel="Confirm transfer"
        onSubmit={() => void submit()}
        steps={[
          {
            label: "Recipient",
            validate: confirmRecipient,
            content: credit ? (
              <Stack ref={formRef} spacing={1}>
                <Box sx={{ width: "100%", maxWidth: fieldWidth.name }}>
                  <SearchSelect
                    name="recipient"
                    label="Network agent"
                    value={selected}
                    onChange={(value) => {
                      setSelected(value);
                      clearError("recipient");
                      setError("");
                    }}
                    options={members.currentData?.items ?? []}
                    getOptionKey={(item) => item.id}
                    getOptionLabel={(item) => `${item.name} (${item.mobile})`}
                    renderOption={(item) => ({
                      primary: item.name,
                      secondary: `${item.mobile} · ${memberStatus(item)}`,
                    })}
                    loading={members.isFetching}
                    minChars={0}
                    maxLength={100}
                    error={errorFor("recipient")}
                    helperText={helperFor("recipient", "Choose a consented network agent")}
                    onSearch={(value) => {
                      if (value !== search) {
                        setSearch(value);
                        setMemberCursor(undefined);
                      }
                    }}
                  />
                </Box>
                {selected && <Typography>{memberStatus(selected)}</Typography>}
                {members.isError && (
                  <Button onClick={() => void members.refetch()}>Retry agent search</Button>
                )}
                {(memberCursor || members.currentData?.nextCursor) && (
                  <Stack direction="row">
                    {memberCursor && (
                      <Button onClick={() => setMemberCursor(undefined)}>First matches</Button>
                    )}
                    {members.currentData?.nextCursor && (
                      <Button
                        onClick={() =>
                          setMemberCursor(members.currentData?.nextCursor ?? undefined)
                        }
                      >
                        More matches
                      </Button>
                    )}
                  </Stack>
                )}
              </Stack>
            ) : (
              <Stack ref={formRef}>
                <TextField
                  name="identifier"
                  label="Agent ID or mobile number"
                  value={identifier}
                  autoComplete="off"
                  fullWidth
                  sx={{ maxWidth: fieldWidth.name }}
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    clearError("identifier");
                    setError("");
                  }}
                  inputProps={{ maxLength: 36 }}
                  disabled={busy}
                  error={errorFor("identifier")}
                  helperText={helperFor("identifier", "10-digit mobile number or agent UUID")}
                />
              </Stack>
            ),
          },
          {
            label: "Amount and remarks",
            validate: review,
            content: (
              <Stack ref={formRef} spacing={2}>
                <PaymentAmountField
                  name="amount"
                  balanceSlot={<WalletBalance />}
                  value={amount}
                  sx={{ maxWidth: fieldWidth.amount }}
                  inputProps={{ maxLength: 10 }}
                  disabled={busy}
                  error={errorFor("amount")}
                  helperText={helperFor("amount", "Minimum ₹1, up to two decimal places")}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    clearError("amount");
                    setError("");
                  }}
                />
                <TextField
                  name="remarks"
                  label="Remarks (optional)"
                  autoComplete="off"
                  value={remarks}
                  sx={{ maxWidth: fieldWidth.name }}
                  inputProps={{ maxLength: 140 }}
                  disabled={busy}
                  error={errorFor("remarks")}
                  helperText={helperFor("remarks")}
                  onChange={(event) => {
                    setRemarks(event.target.value);
                    clearError("remarks");
                  }}
                />
              </Stack>
            ),
          },
          {
            label: "Review and confirm",
            content: quote && (
              <Stack ref={formRef} spacing={2}>
                <KeyValueList
                  rows={[
                    { label: "Recipient", value: quote.recipient.name },
                    { label: "Mobile number", value: quote.recipient.mobile },
                    { label: "Amount", value: money(quote.amount) },
                    { label: "Service fee", value: money(quote.fee) },
                    { label: "Total wallet debit", value: money(quote.total) },
                    {
                      label: "Transfer limits",
                      value: `${money(quote.minAmount)}–${money(quote.maxAmount)}`,
                    },
                    ...(remarks.trim() ? [{ label: "Remarks", value: remarks.trim() }] : []),
                  ]}
                />
                <SensitiveInput
                  name="tpin"
                  label="TPIN"
                  autoComplete="new-password"
                  value={tpin}
                  disabled={busy}
                  sx={{ maxWidth: fieldWidth.otp }}
                  inputProps={{ inputMode: "numeric", maxLength: 6 }}
                  error={errorFor("tpin")}
                  helperText={helperFor("tpin", "6-digit numeric TPIN")}
                  onChange={(event) => {
                    setTpin(event.target.value.replace(/\D/g, ""));
                    clearError("tpin");
                    setError("");
                  }}
                />
                {error && <Alert severity="error">{error}</Alert>}
                {uncertain && (
                  <Alert severity="warning">
                    The transfer outcome is unknown. Details are locked to avoid a duplicate
                    transfer. Check Transfer history below or enter a fresh TPIN to retry the same
                    request.
                  </Alert>
                )}
                {uncertain && (
                  <Button variant="contained" disabled={busy} onClick={() => void submit()}>
                    Retry same transfer
                  </Button>
                )}
              </Stack>
            ),
          },
        ]}
      />
      {transfer && <TransferResult initial={transfer} onClose={() => setTransfer(undefined)} />}
      {leaveGuard}
    </Paper>,
    preview,
  );
}
