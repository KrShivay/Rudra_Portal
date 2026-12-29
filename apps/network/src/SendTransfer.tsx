import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableContainer,
  TextField,
} from "@mui/material";
import {
  useListNetworkMembersQuery,
  useLookupNetworkRecipientMutation,
  useQuoteNetworkTransferMutation,
  useCreateNetworkTransferMutation,
  useCreateNetworkReversalMutation,
  useFindNetworkReversalQuery,
  type LookupNetworkRecipientApiResponse as Recipient,
  type QuoteNetworkTransferApiResponse as Quote,
  type GetNetworkTransferApiResponse as Transfer,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  useLanguage,
  useLeaveGuard,
  useOutcomeSupport,
  WalletBalance,
} from "@rd/platform";
import {
  Alert,
  AmountBreakdown,
  ApiOutcomeDialog,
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
  const reversal = kind === "reversal";
  const support = useOutcomeSupport();
  const [search, setSearch] = useState("");
  const [memberCursor, setMemberCursor] = useState<string>();
  const [selected, setSelected] = useState<Recipient | null>(null);
  const [memberBalance, setMemberBalance] = useState<number>();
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
  const [trackingKey, setTrackingKey] = useState<string>();
  const [feedback, setFeedback] = useState<{
    message: string;
    requestId?: string;
    pending?: boolean;
  }>();
  const attempt = useRef<string>();
  const members = useListNetworkMembersQuery(
    { body: { search, cursor: memberCursor } },
    { skip: !(credit || reversal), refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const [lookup, lookupState] = useLookupNetworkRecipientMutation();
  const [getQuote, quoteState] = useQuoteNetworkTransferMutation();
  const [send, sendState] = useCreateNetworkTransferMutation();
  const [reverse, reverseState] = useCreateNetworkReversalMutation();
  const tracking = useFindNetworkReversalQuery(
    { key: trackingKey ?? "" },
    { skip: !trackingKey, pollingInterval: 2000 },
  );
  const busy =
    lookupState.isLoading || quoteState.isLoading || sendState.isLoading || reverseState.isLoading;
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
      title: reversal ? msg.reversalLeave : "Leave this network transfer?",
      message: reversal
        ? uncertain
          ? msg.reversalPending
          : msg.reversalDiscard
        : uncertain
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
      amount: reversal
        ? /^\d{1,6}$/.test(amount) && value >= 100 && value <= 500_000
          ? undefined
          : msg.reversalAmount
        : !amount.trim()
          ? msg.amountRequired
          : value < 100
            ? msg.amountMin
            : undefined,
      remarks: reversal && !/^[A-Za-z0-9 ]{0,30}$/.test(remarks) ? msg.remarksInvalid : undefined,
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
      else if (reversal) {
        if ((failure as { data?: { code?: string } }).data?.code === "NETWORK_LIMIT_EXCEEDED")
          showErrors({ amount: describeApiError(failure, language).message });
        else setFeedback(describeApiError(failure, language));
      } else setError(describeApiError(failure).message);
      return false;
    } finally {
      quoteState.reset();
    }
  }

  const finish = useCallback(
    (result?: Transfer) => {
      setTransfer(result);
      setStep(0);
      setSelected(null);
      setRecipient(undefined);
      setMemberBalance(undefined);
      setIdentifier("");
      setAmount("");
      setRemarks("");
      setTpin("");
      clearAll();
      setQuote(undefined);
      setUncertain(false);
      setTrackingKey(undefined);
      setFeedback(undefined);
      attempt.current = undefined;
      setLocked(false);
    },
    [clearAll, setLocked],
  );

  useEffect(() => {
    if (busy || !tracking.currentData) return;
    const { transfer: confirmed, failed } = tracking.currentData;
    if (confirmed) finish(confirmed);
    else if (failed) {
      finish();
      setFeedback(failed);
    }
  }, [busy, tracking.currentData, finish]);

  async function submit() {
    if (!quote || busy) return;
    if (!validate(() => ({ tpin: /^\d{6}$/.test(tpin) ? undefined : msg.tpinInvalid }))) return;
    setLocked(true);
    setError("");
    const key = (attempt.current ??= crypto.randomUUID());
    setTpin("");
    try {
      const input = {
        "idempotency-key": key,
        body: { quoteId: quote.id, expectedTotal: quote.total, remarks: remarks.trim(), tpin },
      };
      const result = await (reversal ? reverse(input) : send(input)).unwrap();
      if ("id" in result) finish(result);
      else {
        setUncertain(true);
        setTrackingKey(key);
        setFeedback({ message: result.message, requestId: result.requestId, pending: true });
      }
    } catch (failure) {
      const response = failure as { status?: unknown; data?: { code?: string } } | undefined;
      const unknown =
        typeof response?.status !== "number" ||
        response.status >= 500 ||
        response.data?.code === "REQUEST_IN_PROGRESS";
      const stillUncertain = unknown || (uncertain && response?.data?.code !== "QUOTE_INVALID");
      setUncertain(stillUncertain);
      setLocked(stillUncertain);
      if (reversal) setTrackingKey(stillUncertain ? key : undefined);
      const mapped = extractFieldErrors(failure, serverFieldMap);
      if (mapped) {
        if (mapped.recipient || mapped.identifier) setStep(0);
        else if (mapped.amount || mapped.remarks) setStep(1);
        showErrors(mapped);
      } else if (reversal) {
        const problem = describeApiError(failure, language);
        if (/^(TPIN_INVALID|TPIN_REQUIRED)$/.test(response?.data?.code ?? ""))
          showErrors({ tpin: problem.message });
        else
          setFeedback({
            ...problem,
            ...(stillUncertain && unknown && { pending: true, message: msg.reversalPending }),
          });
      } else setError(describeApiError(failure).message);
    } finally {
      if (reversal) reverseState.reset();
      else sendState.reset();
    }
  }

  const preview =
    quote && step === 2 && !transfer
      ? {
          label: reversal ? msg.afterReversal : "After this transfer",
          delta: reversal ? quote.total : -quote.total,
        }
      : undefined;

  return frame(
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <StepperForm
        testId={reversal ? "network-reversal" : "network-transfer"}
        nextLabel={reversal ? msg.next : undefined}
        activeStep={step}
        completedSteps={
          step > 0 &&
          recipient && (
            <SummaryCard
              testId={reversal ? "network-reversal-member" : "network-transfer-recipient"}
              title={reversal ? msg.member : "Recipient"}
              name={(step === 2 && quote?.recipient.name) || recipient.name || recipient.id}
              avatar={<ServiceIcon name="hub" />}
              detail={
                <Box component="span" sx={monoSx}>
                  {(step === 2 && quote?.recipient.mobile) || recipient.mobile}
                  {reversal && memberBalance !== undefined && ` · ${money(memberBalance)}`}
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
          reversal
            ? msg.checking
            : sendState.isLoading
              ? "Sending…"
              : quoteState.isLoading
                ? "Quoting…"
                : "Checking…"
        }
        hideActions={uncertain || (reversal && step === 0)}
        onStepChange={(next) => {
          if (uncertain) return;
          setStep(next);
          setError("");
          clearAll();
          setTpin("");
        }}
        submitLabel={reversal ? msg.submitReversal : "Confirm transfer"}
        onSubmit={() => void submit()}
        steps={[
          {
            label: reversal ? msg.members : "Recipient",
            validate: confirmRecipient,
            content: reversal ? (
              <Stack spacing={1} data-testid="network-members">
                <TextField
                  data-testid="network-members-search-field"
                  label={msg.searchMembers}
                  value={search}
                  autoComplete="off"
                  inputProps={{ maxLength: 100, "data-testid": "network-members-search" }}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setMemberCursor(undefined);
                  }}
                />
                {members.isError && (
                  <Button
                    data-testid="network-members-retry"
                    onClick={() => void members.refetch()}
                  >
                    {msg.retryMembers}
                  </Button>
                )}
                {members.isFetching && (
                  <Typography role="status" data-testid="network-members-loading">
                    {msg.loadingMembers}
                  </Typography>
                )}
                {members.currentData?.items.length === 0 && (
                  <Typography data-testid="network-members-empty">{msg.noMembers}</Typography>
                )}
                {!!members.currentData?.items.length && (
                  <TableContainer>
                    <Table
                      data-testid="network-members-table"
                      size="small"
                      aria-label={msg.members}
                    >
                      <TableHead>
                        <TableRow>
                          <TableCell>{msg.member}</TableCell>
                          <TableCell align="right">{msg.memberBalance}</TableCell>
                          <TableCell>{msg.consent}</TableCell>
                          <TableCell>{msg.action}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {members.currentData.items.map((member) => (
                          <TableRow
                            key={member.id}
                            data-testid={`network-members-row-${member.id}`}
                          >
                            <TableCell component="th" scope="row">
                              {member.name}
                              <Typography variant="caption" display="block">
                                {member.mobile}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">{money(member.balance)}</TableCell>
                            <TableCell>
                              {member.reversible ? msg.consented : msg.notConsented}
                            </TableCell>
                            <TableCell>
                              {member.reversible && member.status === "active" && (
                                <Button
                                  size="small"
                                  data-testid={`network-members-reverse-${member.id}`}
                                  onClick={() => {
                                    setRecipient(member);
                                    setMemberBalance(member.balance);
                                    setStep(1);
                                  }}
                                >
                                  {msg.reverse}
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
                {(memberCursor || members.currentData?.nextCursor) && (
                  <Stack direction="row">
                    {memberCursor && (
                      <Button
                        data-testid="network-members-first"
                        onClick={() => setMemberCursor(undefined)}
                      >
                        {msg.firstMembers}
                      </Button>
                    )}
                    {members.currentData?.nextCursor && (
                      <Button
                        data-testid="network-members-more"
                        onClick={() =>
                          setMemberCursor(members.currentData?.nextCursor ?? undefined)
                        }
                      >
                        {msg.moreMembers}
                      </Button>
                    )}
                  </Stack>
                )}
              </Stack>
            ) : credit ? (
              <Stack ref={formRef} spacing={1}>
                <Box sx={{ width: "100%" }}>
                  <SearchSelect
                    testId="network-transfer-agent"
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
                      primary: (
                        <span data-testid={`network-transfer-agent-option-${item.id}`}>
                          {item.name}
                        </span>
                      ),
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
                {selected && (
                  <Typography
                    data-testid={
                      selected.consented
                        ? "network-transfer-consent-accepted"
                        : "network-transfer-consent-required"
                    }
                  >
                    {memberStatus(selected)}
                  </Typography>
                )}
                {members.isError && (
                  <Button testId="network-agents-retry" onClick={() => void members.refetch()}>
                    Retry agent search
                  </Button>
                )}
                {(memberCursor || members.currentData?.nextCursor) && (
                  <Stack direction="row">
                    {memberCursor && (
                      <Button
                        testId="network-agents-first"
                        onClick={() => setMemberCursor(undefined)}
                      >
                        First matches
                      </Button>
                    )}
                    {members.currentData?.nextCursor && (
                      <Button
                        testId="network-agents-more"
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
                  data-testid="network-transfer-identifier-field"
                  name="identifier"
                  label="Agent ID or mobile number"
                  value={identifier}
                  autoComplete="off"
                  fullWidth
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    clearError("identifier");
                    setError("");
                  }}
                  FormHelperTextProps={{
                    ...{ "data-testid": "network-transfer-identifier-error" },
                    "aria-live": undefined,
                  }}
                  inputProps={{ "data-testid": "network-transfer-identifier", maxLength: 36 }}
                  disabled={busy}
                  error={errorFor("identifier")}
                  helperText={helperFor("identifier", "10-digit mobile number or agent UUID")}
                />
              </Stack>
            ),
          },
          {
            label: reversal ? msg.amountRemarks : "Amount and remarks",
            validate: review,
            content: (
              <Stack ref={formRef} spacing={2}>
                <PaymentAmountField
                  name="amount"
                  balanceSlot={reversal ? undefined : <WalletBalance />}
                  label={reversal ? msg.amount : undefined}
                  testId={reversal ? "network-reversal-amount" : "network-transfer-amount"}
                  value={amount}
                  inputProps={reversal ? { maxLength: 6, inputMode: "numeric" } : { maxLength: 10 }}
                  disabled={busy}
                  error={errorFor("amount")}
                  helperText={helperFor(
                    "amount",
                    reversal ? msg.reversalAmount : "Minimum ₹1, up to two decimal places",
                  )}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    clearError("amount");
                    setError("");
                  }}
                />
                <TextField
                  data-testid="network-transfer-remarks-field"
                  name="remarks"
                  label={reversal ? msg.remarks : "Remarks (optional)"}
                  autoComplete="off"
                  value={remarks}
                  inputProps={
                    reversal
                      ? { maxLength: 30, "data-testid": "network-reversal-remarks" }
                      : { maxLength: 140, "data-testid": "network-transfer-remarks" }
                  }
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
            label: reversal ? msg.review : "Review and confirm",
            content: quote && (
              <Stack data-testid="network-transfer-review" ref={formRef} spacing={2}>
                <AmountBreakdown
                  testId={reversal ? "network-reversal-breakdown" : "network-transfer-breakdown"}
                  label={reversal ? msg.review : "Transfer breakdown"}
                  rows={
                    reversal
                      ? [
                          { label: msg.memberDebit, value: quote.total },
                          { label: msg.walletCredit, value: quote.total, emphasized: true },
                        ]
                      : [
                          { label: "Amount", value: quote.amount },
                          { label: "Service fee", value: quote.fee },
                          { label: "Total wallet debit", value: quote.total, emphasized: true },
                        ]
                  }
                />
                {(!reversal || remarks.trim()) && (
                  <KeyValueList
                    rows={[
                      ...(reversal
                        ? []
                        : [
                            {
                              label: "Transfer limits",
                              value: `${money(quote.minAmount)}–${money(quote.maxAmount)}`,
                            },
                          ]),
                      ...(remarks.trim()
                        ? [{ label: reversal ? msg.remarks : "Remarks", value: remarks.trim() }]
                        : []),
                    ]}
                  />
                )}
                <SensitiveInput
                  testId={reversal ? "network-reversal-tpin" : "network-transfer-tpin"}
                  name="tpin"
                  FormHelperTextProps={{
                    ...{ "data-testid": "network-transfer-tpin-error" },
                    "aria-live": undefined,
                  }}
                  label="TPIN"
                  autoComplete="new-password"
                  value={tpin}
                  disabled={busy}
                  sx={{ maxWidth: fieldWidth.otp }}
                  inputProps={{
                    inputMode: "numeric",
                    maxLength: 6,
                  }}
                  error={errorFor("tpin")}
                  helperText={helperFor(
                    "tpin",
                    reversal ? msg.tpinInvalid : "6-digit numeric TPIN",
                  )}
                  onChange={(event) => {
                    setTpin(event.target.value.replace(/\D/g, ""));
                    clearError("tpin");
                    setError("");
                  }}
                />
                {error && (
                  <Alert data-testid="network-transfer-error" severity="error">
                    {error}
                  </Alert>
                )}
                {uncertain && reversal && (
                  <Stack spacing={1}>
                    <Alert severity="warning" data-testid="network-reversal-pending">
                      {msg.reversalPending}
                    </Alert>
                    <Button
                      data-testid="network-reversal-check-status"
                      disabled={!trackingKey || tracking.isFetching}
                      onClick={() => void tracking.refetch()}
                    >
                      {msg.checkStatus}
                    </Button>
                  </Stack>
                )}
                {uncertain && !reversal && (
                  <Alert data-testid="network-transfer-unknown" severity="warning">
                    The transfer outcome is unknown. Details are locked to avoid a duplicate
                    transfer. Check Transfer history below or enter a fresh TPIN to retry the same
                    request.
                  </Alert>
                )}
                {uncertain && (
                  <Button
                    variant="contained"
                    disabled={busy}
                    testId={reversal ? "network-reversal-retry" : "network-transfer-retry"}
                    onClick={() => void submit()}
                  >
                    {reversal ? msg.retryReversal : "Retry same transfer"}
                  </Button>
                )}
              </Stack>
            ),
          },
        ]}
      />
      {transfer && <TransferResult initial={transfer} onClose={() => setTransfer(undefined)} />}
      {feedback && (
        <ApiOutcomeDialog
          open
          testId="network-reversal-feedback"
          severity={feedback.pending ? "pending" : "error"}
          title={msg.reversal}
          message={feedback.message}
          support={support(undefined, feedback.requestId)}
          onClose={() => setFeedback(undefined)}
        />
      )}
      {leaveGuard}
    </Paper>,
    preview,
  );
}
