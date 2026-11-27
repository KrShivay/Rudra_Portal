import { useRef, useState, type ReactNode } from "react";
import { Box, TextField } from "@mui/material";
import {
  useGetWalletQuery,
  useListNetworkMembersQuery,
  useLookupNetworkRecipientMutation,
  useQuoteNetworkTransferMutation,
  useCreateNetworkTransferMutation,
  type LookupNetworkRecipientApiResponse as Recipient,
  type QuoteNetworkTransferApiResponse as Quote,
  type GetNetworkTransferApiResponse as Transfer,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  Alert,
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
  Typography,
} from "@rd/ui";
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

export function SendTransfer({
  kind,
  frame,
  setLocked,
}: {
  kind: Quote["kind"];
  frame: (form: ReactNode, preview?: { label: string; delta: number }) => ReactNode;
  setLocked: (locked: boolean) => void;
}) {
  const wallet = useGetWalletQuery(undefined);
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

  async function confirmRecipient() {
    setError("");
    try {
      if (!credit && !identifierPattern.test(identifier.trim())) {
        setError("Enter a valid agent ID or 10-digit mobile number.");
        return false;
      }
      const found = credit
        ? selected
        : await lookup({ body: { identifier: identifier.trim() } }).unwrap();
      if (!found || found.status !== "active" || (credit && !found.consented)) {
        setError(
          !found
            ? "Select a network agent."
            : credit
              ? memberStatus(found)
              : "This agent is inactive.",
        );
        return false;
      }
      setRecipient(found);
      return true;
    } catch (failure) {
      setError(describeApiError(failure).message);
      return false;
    } finally {
      lookupState.reset();
    }
  }

  async function review() {
    setError("");
    const value = amountInPaise(amount);
    if (value < 100) {
      setError("Enter at least ₹1, with up to two decimal places.");
      return false;
    }
    try {
      const result = await getQuote({
        body: { kind, recipientId: recipient!.id, amount: value },
      }).unwrap();
      setQuote(result);
      attempt.current = undefined;
      return true;
    } catch (failure) {
      setError(describeApiError(failure).message);
      return false;
    } finally {
      quoteState.reset();
    }
  }

  async function submit() {
    if (!quote || sendState.isLoading) return;
    if (!/^\d{6}$/.test(tpin)) {
      setError("Enter your six-digit TPIN.");
      return;
    }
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
      setError(describeApiError(failure).message);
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
                setTpin("");
              }}
              changeDisabled={busy || uncertain}
            />
          )
        }
        busy={busy}
        hideActions={uncertain}
        onStepChange={(next) => {
          if (uncertain) return;
          setStep(next);
          setError("");
          setTpin("");
        }}
        submitLabel="Confirm transfer"
        onSubmit={() => void submit()}
        steps={[
          {
            label: "Recipient",
            validate: confirmRecipient,
            content: credit ? (
              <Stack spacing={1}>
                <SearchSelect
                  label="Network agent"
                  value={selected}
                  onChange={setSelected}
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
                  onSearch={(value) => {
                    if (value !== search) {
                      setSearch(value);
                      setMemberCursor(undefined);
                    }
                  }}
                />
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
              <TextField
                label="Agent ID or mobile number"
                value={identifier}
                autoComplete="off"
                fullWidth
                onChange={(event) => setIdentifier(event.target.value)}
                inputProps={{ maxLength: 36 }}
                disabled={busy}
              />
            ),
          },
          {
            label: "Amount and remarks",
            validate: review,
            content: (
              <Stack spacing={2}>
                <PaymentAmountField
                  available={wallet.currentData?.available}
                  value={amount}
                  inputProps={{ maxLength: 10 }}
                  disabled={busy}
                  onChange={(event) => setAmount(event.target.value)}
                />
                <TextField
                  label="Remarks (optional)"
                  autoComplete="off"
                  value={remarks}
                  inputProps={{ maxLength: 140 }}
                  disabled={busy}
                  onChange={(event) => setRemarks(event.target.value)}
                />
              </Stack>
            ),
          },
          {
            label: "Review and confirm",
            content: quote && (
              <Stack spacing={2}>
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
                <TextField
                  label="TPIN"
                  type="password"
                  autoComplete="new-password"
                  value={tpin}
                  disabled={busy}
                  inputProps={{ inputMode: "numeric", maxLength: 6 }}
                  onChange={(event) => setTpin(event.target.value.replace(/\D/g, ""))}
                />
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
      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
      {transfer && <TransferResult initial={transfer} onClose={() => setTransfer(undefined)} />}
    </Paper>,
    preview,
  );
}
