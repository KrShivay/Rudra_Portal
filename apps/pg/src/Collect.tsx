import { useRef, useState, type ReactNode } from "react";
import { MenuItem, TextField } from "@mui/material";
import { Link, useNavigate } from "react-router-dom";
import {
  useCreatePgSessionMutation,
  useLookupPgBinMutation,
  useQuotePgMutation,
  type GetPgConfigApiResponse,
  type LookupPgBinApiResponse,
  type QuotePgApiArg,
  type QuotePgApiResponse,
} from "@rd/api-client";
import { describeApiError, isUnresolvedMoneyError } from "@rd/platform";
import {
  Alert,
  Button,
  KeyValueList,
  Paper,
  PaymentAmountField,
  SearchSelect,
  ServiceIcon,
  Stack,
  StepperForm,
  SummaryCard,
  Typography,
} from "@rd/ui";
import {
  accountLabel,
  hostedUrl,
  methodLabel,
  money,
  parsePaise,
  validBin,
  type Account,
} from "./pg";

export function Collect({
  config,
  accounts,
  frame,
}: {
  config: GetPgConfigApiResponse;
  accounts: Account[];
  frame: (form: ReactNode, preview?: { label: string; delta: number }) => ReactNode;
}) {
  const [step, setStep] = useState(0);
  const [method, setMethod] = useState<"card" | "net_banking">("card");
  const [bin, setBin] = useState("");
  const [card, setCard] = useState<LookupPgBinApiResponse>();
  const [amount, setAmount] = useState("");
  const [destination, setDestination] = useState<"wallet" | "bank" | "">("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [tpin, setTpin] = useState("");
  const [quote, setQuote] = useState<QuotePgApiResponse>();
  const [error, setError] = useState("");
  const [unknownSubmission, setUnknownSubmission] = useState(false);
  const [lookup, lookupState] = useLookupPgBinMutation();
  const [requestQuote, quoting] = useQuotePgMutation();
  const [create, creating] = useCreatePgSessionMutation();
  const attempt = useRef<{ body: string; key: string }>();
  const navigate = useNavigate();
  const account = accounts.find((item) => item.id === accountId);
  const busy = lookupState.isLoading || quoting.isLoading || creating.isLoading;

  async function lookupCard() {
    setError("");
    if (method !== "card") return true;
    if (!validBin(bin)) {
      setError("Enter the first 6–8 digits of the card.");
      return false;
    }
    try {
      setCard(await lookup({ body: { bin } }).unwrap());
      return true;
    } catch (failure) {
      setError(describeApiError(failure).message);
      return false;
    } finally {
      lookupState.reset();
    }
  }

  function quoteInput(value: number): QuotePgApiArg["body"] {
    return method === "card" ? { method, bin, amount: value } : { method, amount: value };
  }

  async function review() {
    const value = parsePaise(amount);
    if (value === undefined || value < config.minAmount || value > config.maxAmount) {
      setError(
        `Enter an amount between ${money(config.minAmount)} and ${money(config.maxAmount)}.`,
      );
      return false;
    }
    if (!destination || (destination === "bank" && !account)) {
      setError("Select a settlement destination.");
      return false;
    }
    try {
      setQuote(await requestQuote({ body: quoteInput(value) }).unwrap());
      setError("");
      return true;
    } catch (failure) {
      setError(describeApiError(failure).message);
      return false;
    } finally {
      quoting.reset();
    }
  }

  async function launch() {
    if (!quote) return;
    const body = {
      ...quoteInput(quote.amount),
      accountId: destination === "bank" ? accountId : null,
      expectedFee: quote.fee,
    };
    const signature = JSON.stringify(body);
    if (attempt.current?.body !== signature)
      attempt.current = { body: signature, key: crypto.randomUUID() };
    setError("");
    setTpin("");
    try {
      const result = await create({
        body: { ...body, tpin },
        "idempotency-key": attempt.current.key,
      }).unwrap();
      setBin("");
      setUnknownSubmission(false);
      attempt.current = undefined;
      if (result.redirectUrl) window.location.assign(hostedUrl(result.redirectUrl));
      else navigate(`/pg/return?id=${result.id}`);
    } catch (failure) {
      const code = (failure as { data?: { code?: string } } | undefined)?.data?.code;
      if (isUnresolvedMoneyError(failure)) {
        setUnknownSubmission(true);
      } else {
        if (code !== "TPIN_INVALID") setUnknownSubmission(false);
        setError(describeApiError(failure).message);
      }
    } finally {
      creating.reset();
    }
  }

  const preview =
    quote && step === 2 && destination === "wallet"
      ? { label: "After this settlement", delta: quote.settlementAmount }
      : undefined;
  const parsed = parsePaise(amount);

  return frame(
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <StepperForm
        activeStep={step}
        completedSteps={
          step > 0 && (
            <Stack gap={1}>
              <SummaryCard
                title="Payment method"
                name={
                  method === "card"
                    ? card
                      ? `${card.network} ${card.type} card`
                      : "Card"
                    : "Net banking"
                }
                avatar={<ServiceIcon name="card" />}
                onChange={() => {
                  setError("");
                  setUnknownSubmission(false);
                  setStep(0);
                }}
                changeDisabled={busy}
              />
              {step === 2 && quote && parsed !== undefined && (
                <SummaryCard
                  title="Amount and settlement"
                  name={destination === "bank" && account ? accountLabel(account) : "Agent wallet"}
                  avatar={<ServiceIcon name="wallet" />}
                  detail={`Customer pays ${money(quote.amount)}`}
                  onChange={() => {
                    setError("");
                    setUnknownSubmission(false);
                    setStep(1);
                  }}
                  changeDisabled={busy}
                />
              )}
            </Stack>
          )
        }
        onStepChange={(next) => {
          setError("");
          setUnknownSubmission(false);
          setStep(next);
        }}
        busy={busy}
        onSubmit={() => void launch()}
        submitLabel="Open payment gateway"
        steps={[
          {
            label: "Payment method",
            validate: lookupCard,
            content: (
              <Stack spacing={2}>
                <TextField
                  select
                  label="Method"
                  value={method}
                  disabled={busy}
                  onChange={(event) => {
                    setMethod(event.target.value === "card" ? "card" : "net_banking");
                    setBin("");
                    setCard(undefined);
                    setError("");
                  }}
                >
                  <MenuItem value="card">Card</MenuItem>
                  <MenuItem value="net_banking">Net banking</MenuItem>
                </TextField>
                {method === "card" && (
                  <TextField
                    label="First 6–8 digits of the card"
                    value={bin}
                    disabled={busy}
                    autoComplete="off"
                    inputProps={{ inputMode: "numeric", maxLength: 8 }}
                    onChange={(event) => {
                      setBin(event.target.value);
                      setError("");
                    }}
                    error={!!error}
                    helperText={`${error ? `${error} ` : ""}Enter only the first 6–8 digits; the customer enters the full card details on the hosted page.`}
                  />
                )}
              </Stack>
            ),
          },
          {
            label: "Amount and settlement",
            validate: review,
            content: (
              <Stack spacing={2}>
                <PaymentAmountField
                  value={amount}
                  disabled={busy}
                  autoComplete="off"
                  inputProps={{ maxLength: 10 }}
                  helperText={`${money(config.minAmount)} to ${money(config.maxAmount)}`}
                  onChange={(event) => setAmount(event.target.value)}
                />
                <TextField
                  select
                  label="Settlement destination"
                  value={destination}
                  disabled={busy}
                  onChange={(event) =>
                    setDestination(event.target.value === "bank" ? "bank" : "wallet")
                  }
                >
                  <MenuItem value="wallet">Agent wallet</MenuItem>
                  <MenuItem value="bank">Bank account</MenuItem>
                </TextField>
                {destination === "bank" && (
                  <SearchSelect
                    label="Settlement account"
                    options={accounts}
                    value={account ?? null}
                    getOptionKey={(item) => item.id}
                    getOptionLabel={accountLabel}
                    onChange={(item) => {
                      if (!busy) setAccountId(item?.id ?? null);
                    }}
                  />
                )}
                {destination === "bank" && !accounts.length && (
                  <Link to="/pg?tab=accounts">Add and verify a beneficiary</Link>
                )}
                {error && <Alert severity="error">{error}</Alert>}
              </Stack>
            ),
          },
          {
            label: "Review and confirm",
            validate: () => {
              if (/^\d{6}$/.test(tpin)) return true;
              setError("Enter your six-digit TPIN.");
              return false;
            },
            content: quote && (
              <Stack spacing={2}>
                <Typography variant="body2">
                  After TPIN, the customer completes payment on the hosted page. Return here to
                  check the result in Today.
                </Typography>
                <KeyValueList
                  rows={[
                    { label: "Method", value: methodLabel(quote) },
                    { label: "Customer pays", value: money(quote.amount) },
                    { label: "Gateway fee", value: money(quote.fee) },
                    { label: "Net settlement", value: money(quote.settlementAmount) },
                    ...(destination === "wallet"
                      ? [{ label: "Wallet credit", value: money(quote.settlementAmount) }]
                      : []),
                    {
                      label: "Destination",
                      value:
                        destination === "bank" && account ? accountLabel(account) : "Agent wallet",
                    },
                  ]}
                />
                <TextField
                  label="TPIN"
                  type="password"
                  value={tpin}
                  disabled={busy}
                  autoComplete="new-password"
                  inputProps={{ inputMode: "numeric", maxLength: 6 }}
                  onChange={(event) => setTpin(event.target.value)}
                />
                {unknownSubmission && (
                  <Alert
                    severity="warning"
                    action={
                      <Button component={Link} to="/pg?tab=today" size="small">
                        Check Today
                      </Button>
                    }
                  >
                    The payment status is unknown and no payment ID was returned. Do not pay again —
                    check Today or Reports before trying again, or retry the same request with a
                    fresh TPIN.
                  </Alert>
                )}
                {error && (
                  <Alert
                    severity="error"
                    action={
                      <Button component={Link} to="/pg?tab=today" size="small">
                        Check Today
                      </Button>
                    }
                  >
                    {error}
                  </Alert>
                )}
              </Stack>
            ),
          },
        ]}
      />
    </Paper>,
    preview,
  );
}
