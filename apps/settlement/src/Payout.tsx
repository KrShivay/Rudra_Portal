import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Chip, FormControl, FormControlLabel, FormLabel, Radio, RadioGroup } from "@mui/material";
import { ThemeProvider as MuiThemeProvider, useTheme } from "@mui/material/styles";
import {
  useGetWalletQuery,
  useQuoteSettlementMutation,
  type QuoteSettlementApiResponse,
} from "@rd/api-client";
import { InvoiceDialog, ServicePageLayout, type ServicePageLayoutProps } from "@rd/history";
import {
  Amount,
  BankMark,
  Box,
  Button,
  EmptyState,
  maskPaymentAccount,
  monoSx,
  Paper,
  PaymentAmountField,
  SearchSelect,
  ServiceIcon,
  Stack,
  StatusPill,
  StepperForm,
  SummaryCard,
  TpinDialog,
  Typography,
} from "@rd/ui";
import { PaymentResult, useSettlementPayment } from "./Payment";
import { quoteExpiryLabel, RefreshQuote } from "./QuoteSummary";
import {
  accountLabel,
  amountLabel,
  availableFrom,
  formColumns,
  isCoolingDown,
  parsePaise,
  useAccountAvailability,
  type Account,
  type AccountsData,
  type Mode,
} from "./settlement";

export function Payout({
  accounts,
  limits,
  rules,
  onAccounts,
  onPayoutChanged,
  onBusyChange,
}: {
  accounts: Account[];
  limits: AccountsData["limits"];
  rules: ServicePageLayoutProps["rules"];
  onAccounts: () => void;
  onPayoutChanged: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [accountId, setAccountId] = useState<string>();
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<Mode>("imps");
  const [error, setError] = useState<string>();
  const [quote, setQuote] = useState<QuoteSettlementApiResponse>();
  const [dismissed, setDismissed] = useState(false);
  const [invoice, setInvoice] = useState(false);
  const [getQuote, pricing] = useQuoteSettlementMutation();
  const wallet = useGetWalletQuery(undefined, { refetchOnMountOrArgChange: true });
  const payment = useSettlementPayment(quote);
  const { remaining, expired } = payment;
  useAccountAvailability(accounts);
  const theme = useTheme();
  const pickerTheme = useMemo(
    () => ({
      ...theme,
      components: {
        ...theme.components,
        MuiAutocomplete: {
          ...theme.components?.MuiAutocomplete,
          defaultProps: {
            ...theme.components?.MuiAutocomplete?.defaultProps,
            getOptionDisabled: (option: unknown) => isCoolingDown(option as Account),
          },
        },
      },
    }),
    [theme],
  );

  const { result } = payment;
  const busy = pricing.isLoading || payment.pending || payment.dialogProps.open;
  const account = accounts.find(({ id }) => id === accountId);
  const daily = Math.max(0, limits.dailyMaxPaise - limits.dailyUsedPaise);
  const max = mode === "imps" ? limits.impsMaxPaise : limits.neftMaxPaise;
  const balance = wallet.currentData?.available ?? wallet.currentData?.balance;
  const resultState = result?.state;
  const paise = parsePaise(amount);
  const available = balance === undefined ? 0 : Math.min(balance, daily, max);
  const debit =
    quote?.total ?? (paise && paise >= limits.minPaise && paise <= available ? paise : undefined);
  const preview =
    !result && !payment.pending && !payment.uncertain && debit !== undefined
      ? { label: quote ? "After this payout" : "After payout amount (before fees)", delta: -debit }
      : undefined;
  const changeDisabled = busy || Boolean(result) || payment.uncertain;
  useEffect(() => {
    if (resultState) onPayoutChanged();
  }, [resultState, onPayoutChanged]);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  function goTo(next: number) {
    setError(undefined);
    if (next < 2) {
      setQuote(undefined);
      payment.reset();
    }
    setStep(next);
  }

  async function requestQuote() {
    const paise = parsePaise(amount);
    if (!account || isCoolingDown(account)) {
      goTo(0);
      setError("Select an available account.");
      return false;
    }
    const message =
      paise === undefined || paise < limits.minPaise || paise > max
        ? `Enter an amount from ${amountLabel(limits.minPaise)} to ${amountLabel(max)}.`
        : paise > daily
          ? `Only ${amountLabel(daily)} remains in your daily payout limit.`
          : balance !== undefined && paise > balance
            ? "Amount exceeds your available wallet balance."
            : undefined;
    setError(message);
    if (message || paise === undefined || balance === undefined) {
      setStep(1);
      return false;
    }
    const { data } = await getQuote({
      body: { kind: "payout", mode, accountId: account.id, amount: paise },
    });
    if (!data) return false;
    if (data.total > balance) {
      setError("Amount plus fee and GST exceeds your available wallet balance.");
      setStep(1);
      return false;
    }
    payment.reset();
    setQuote(data);
    return true;
  }

  function start() {
    if (!account || !quote || expired || Date.parse(quote.expiresAt) <= Date.now()) return;
    payment.start({
      service: "settlement",
      amount: quote.total,
      details: { kind: "payout", accountId: account.id, mode, quoteRef: quote.quoteRef },
    });
  }

  function newPayout() {
    payment.reset();
    setDismissed(false);
    setInvoice(false);
    setAccountId(undefined);
    setAmount("");
    setMode("imps");
    goTo(0);
  }

  const form = (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <StepperForm
        activeStep={step}
        keyboardShortcuts
        completedSteps={
          step > 0 &&
          account && (
            <Stack gap={1}>
              <SummaryCard
                title="Account"
                name={account.holderName}
                avatar={<ServiceIcon name="settlement" />}
                detail={
                  <>
                    {account.bankName} ·{" "}
                    <Box component="span" sx={monoSx}>
                      {maskPaymentAccount(account.accountNumber)}
                    </Box>
                  </>
                }
                onChange={() => goTo(0)}
                changeDisabled={changeDisabled}
              />
              {step === 2 && quote && (
                <SummaryCard
                  title="Amount & mode"
                  name={amountLabel(quote.amount)}
                  detail={mode.toUpperCase()}
                  avatar={<ServiceIcon name="wallet" />}
                  onChange={() => goTo(1)}
                  changeDisabled={changeDisabled}
                />
              )}
            </Stack>
          )
        }
        onStepChange={goTo}
        onSubmit={start}
        submitLabel="Continue to TPIN"
        busy={busy}
        hideActions={step === 2 && (expired || Boolean(result) || payment.uncertain)}
        steps={[
          {
            label: "Account",
            content: (
              <Box sx={formColumns}>
                {/* Scope option disabling to this picker. SearchSelect renders MUI Autocomplete. */}
                <MuiThemeProvider theme={pickerTheme}>
                  <SearchSelect
                    label="Settlement account"
                    options={accounts}
                    value={account ?? null}
                    getOptionKey={(option) => option.id}
                    getOptionLabel={accountLabel}
                    onChange={(value) => {
                      if (value && isCoolingDown(value)) return;
                      setAccountId(value?.id);
                      setError(undefined);
                    }}
                    error={Boolean(error)}
                    helperText={error}
                    renderOption={(option) => ({
                      primary: option.holderName,
                      secondary: (
                        <>
                          {option.bankName} · {option.accountNumber}
                          {isCoolingDown(option) && <Box>{availableFrom(option)}</Box>}
                        </>
                      ),
                      icon: <BankMark name={option.bankName} code={option.ifsc} size="small" />,
                    })}
                  />
                </MuiThemeProvider>
              </Box>
            ),
            validate: () => {
              const valid = Boolean(account && !isCoolingDown(account));
              if (!valid) setError("Select an available account.");
              return valid;
            },
          },
          {
            label: "Amount & mode",
            content: (
              <Box sx={formColumns}>
                <Stack spacing={1}>
                  <PaymentAmountField
                    value={amount}
                    disabled={busy}
                    onChange={(event) => {
                      setAmount(event.target.value);
                      setError(undefined);
                    }}
                    inputProps={{ maxLength: 12 }}
                    error={Boolean(error)}
                    helperText={
                      error ??
                      `Min ${amountLabel(limits.minPaise)} · ${mode.toUpperCase()} max ${amountLabel(max)}`
                    }
                  />
                  <Typography variant="body2" color="text.secondary">
                    Daily remaining {amountLabel(daily)}
                  </Typography>
                  {available >= limits.minPaise && (
                    <Chip
                      label={
                        <>
                          Available to settle <Amount value={available / 100} />
                        </>
                      }
                      onClick={() => {
                        setAmount((available / 100).toFixed(2));
                        setError(undefined);
                      }}
                      disabled={busy}
                      variant="outlined"
                      sx={{ alignSelf: "flex-start" }}
                    />
                  )}
                  {balance !== undefined ? (
                    <Typography variant="body2" color="text.secondary">
                      Available to spend {amountLabel(balance)}
                    </Typography>
                  ) : wallet.isError ? (
                    <Button onClick={() => void wallet.refetch()}>Retry wallet balance</Button>
                  ) : (
                    <Typography role="status">Loading wallet balance…</Typography>
                  )}
                </Stack>
                <FormControl disabled={busy}>
                  <FormLabel id="payout-mode">Mode</FormLabel>
                  <RadioGroup
                    row
                    aria-labelledby="payout-mode"
                    value={mode}
                    onChange={(_, value) => {
                      setMode(value === "neft" ? "neft" : "imps");
                      setError(undefined);
                    }}
                  >
                    <FormControlLabel value="imps" control={<Radio />} label="IMPS" />
                    <FormControlLabel value="neft" control={<Radio />} label="NEFT" />
                  </RadioGroup>
                </FormControl>
              </Box>
            ),
            validate: requestQuote,
          },
          {
            label: "Review payout",
            content: quote && (
              <Stack spacing={1}>
                <Typography>Account: {account ? accountLabel(account) : "Unavailable"}</Typography>
                <Typography>Mode: {mode.toUpperCase()}</Typography>
                <Typography>Bank receives: {amountLabel(quote.amount)}</Typography>
                <Typography>Fees and GST: {amountLabel(quote.fee + quote.gst)}</Typography>
                <Typography fontWeight={700}>
                  Total debited from wallet: {amountLabel(quote.total)}
                </Typography>
                {!result && <Typography role="timer">{quoteExpiryLabel(remaining)}</Typography>}
              </Stack>
            ),
          },
        ]}
      />
      {step === 2 && expired && !result && !payment.uncertain && (
        <RefreshQuote busy={busy} onBack={() => goTo(1)} onRefresh={() => void requestQuote()} />
      )}
      {step === 2 && payment.uncertain && (
        <Stack spacing={1} alignItems="start" sx={{ mt: 2 }}>
          <StatusPill status="pending" />
          <Typography>Check Today for this payout before starting another.</Typography>
          {!expired && (
            <Button variant="contained" disabled={busy} onClick={start}>
              Retry with TPIN
            </Button>
          )}
        </Stack>
      )}
      {result && dismissed && (
        <Stack direction="row" gap={1} justifyContent="flex-end" sx={{ mt: 2 }}>
          <StatusPill status={result.state} />
          <Button onClick={() => setDismissed(false)}>View result</Button>
          {result.state !== "pending" && <Button onClick={newPayout}>New payout</Button>}
        </Stack>
      )}
      <TpinDialog {...payment.dialogProps} amountLabel={quote && amountLabel(quote.total)} />
      {result && !dismissed && !invoice && quote && (
        <PaymentResult
          result={result}
          kind="Payout"
          amount={quote.amount}
          statusCheck={{
            failed: payment.isError,
            checking: payment.isFetching,
            onCheck: () => void payment.refetch(),
          }}
          onClose={() => setDismissed(true)}
          onInvoice={
            result.state === "success" && result.settlementReceipt
              ? () => setInvoice(true)
              : undefined
          }
          onNew={result.state === "success" ? newPayout : undefined}
        >
          {(result.state === "failed" || result.state === "reversed") && (
            <Stack spacing={1}>
              <Typography>
                Wallet debit or release is not confirmed in this result. Check the payout and wallet
                statement before making another attempt.
              </Typography>
              <Button
                component={Link}
                variant="contained"
                to={`/settlement?tab=today&transactionId=${encodeURIComponent(result.id)}`}
              >
                View this payout
              </Button>
              <Button onClick={newPayout}>New payout</Button>
            </Stack>
          )}
        </PaymentResult>
      )}
      {invoice && result && (
        <InvoiceDialog service="settlement" id={result.id} onClose={() => setInvoice(false)} />
      )}
    </Paper>
  );

  return (
    <ServicePageLayout
      service="settlement"
      rules={rules}
      payment={{ preview }}
      form={
        !accounts.length && !result && !busy ? (
          <Paper variant="outlined">
            <EmptyState title="No settlement accounts">
              <Button variant="contained" onClick={onAccounts}>
                Go to Accounts
              </Button>
            </EmptyState>
          </Paper>
        ) : (
          form
        )
      }
    />
  );
}
