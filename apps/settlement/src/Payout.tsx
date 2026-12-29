import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ThemeProvider as MuiThemeProvider, useTheme } from "@mui/material/styles";
import {
  useGetWalletQuery,
  useQuoteSettlementMutation,
  type QuoteSettlementApiResponse,
} from "@rd/api-client";
import { InvoiceDialog, ServicePageLayout, type ServicePageLayoutProps } from "@rd/history";
import { extractFieldErrors, useLanguage, useLeaveGuard, WalletBalance } from "@rd/platform";
import {
  Alert,
  BankMark,
  Box,
  Button,
  formatDateTime,
  KeyValueList,
  maskPaymentAccount,
  monoSx,
  Paper,
  PaymentAmountField,
  SearchSelect,
  SegmentedTabs,
  ServiceIcon,
  Stack,
  StatusPill,
  StepperForm,
  SummaryCard,
  TpinDialog,
  Typography,
  useFieldErrors,
} from "@rd/ui";
import { settlementMessages } from "./messages";
import { AddAccount } from "./AddAccount";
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
  savedAccounts,
  limits,
  rules,
  onAdded,
  onAccounts,
  onPayoutChanged,
  onBusyChange,
}: {
  savedAccounts: Account[];
  limits: AccountsData["limits"];
  rules: ServicePageLayoutProps["rules"];
  onAdded: (account: Account) => void;
  onAccounts: () => void;
  onPayoutChanged: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { language } = useLanguage();
  const msg = settlementMessages[language];
  const accounts = savedAccounts.filter(({ status }) => status === "active");
  const atLimit =
    savedAccounts.filter(({ status }) => status === "active" || status === "pending").length >=
    limits.maxAccounts;
  const {
    formRef,
    errorFor,
    helperFor,
    validate,
    showErrors,
    setFieldError,
    clearError,
    clearAll,
  } = useFieldErrors<"account" | "amount">();
  const [step, setStep] = useState(0);
  const [accountId, setAccountId] = useState<string>();
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<Mode>("imps");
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
  const leaveGuard = useLeaveGuard(
    !result &&
      (busy || payment.uncertain || step > 0 || amount.length > 0 || accountId !== undefined),
    {
      title: "Leave this payout?",
      message: payment.uncertain
        ? "This payout's status is unknown. Check Today before starting another."
        : "Your entered payout details will be lost if you leave now.",
      blockSearch: true,
    },
  );
  const singleAccountId =
    accounts.length === 1 && !isCoolingDown(accounts[0]) ? accounts[0].id : undefined;
  const effectiveAccountId = accountId !== undefined ? accountId : singleAccountId;
  const account = accounts.find(({ id }) => id === effectiveAccountId);
  const allWaiting = accounts.length > 0 && accounts.every(isCoolingDown);
  const earliestCooling = accounts
    .filter((item) => isCoolingDown(item) && item.payoutAllowedAt)
    .sort((a, b) => Date.parse(a.payoutAllowedAt!) - Date.parse(b.payoutAllowedAt!))[0];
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
    if (!allWaiting && account && !isCoolingDown(account)) clearError("account");
  }, [account, allWaiting, clearError]);
  useEffect(() => {
    if (resultState) onPayoutChanged();
  }, [resultState, onPayoutChanged]);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  function goTo(next: number) {
    clearAll();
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
      setFieldError("account", msg.accountRequired);
      return false;
    }
    const ok = validate(() => ({
      amount:
        paise === undefined || paise < limits.minPaise || paise > max
          ? msg.amountRange(amountLabel(limits.minPaise), amountLabel(max))
          : paise > daily
            ? msg.amountDaily(amountLabel(daily))
            : balance !== undefined && paise > balance
              ? msg.amountBalance
              : undefined,
    }));
    if (!ok || paise === undefined || balance === undefined) {
      setStep(1);
      return false;
    }
    const { data, error: quoteError } = await getQuote({
      body: { kind: "payout", mode, accountId: account.id, amount: paise },
    });
    if (quoteError) {
      const mapped = extractFieldErrors(quoteError, { accountId: "account", amount: "amount" });
      if (mapped) {
        if (mapped.account) setStep(0);
        showErrors(mapped);
      }
      return false;
    }
    if (!data) return false;
    if (data.total > balance) {
      setFieldError("amount", msg.amountTotalBalance);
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
    setAccountId(singleAccountId);
    setAmount("");
    setMode("imps");
    goTo(0);
  }

  const form = (
    <Paper
      data-testid="settlement-payout"
      variant="outlined"
      sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}
    >
      <StepperForm
        testId="settlement-payout-form"
        activeStep={step}
        keyboardShortcuts
        completedSteps={
          step > 0 &&
          account && (
            <Stack gap={1}>
              <SummaryCard
                testId="settlement-payout-account-summary"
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
                  testId="settlement-payout-amount-summary"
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
        busyLabel="Checking…"
        busy={busy}
        hideActions={step === 2 && (expired || Boolean(result) || payment.uncertain)}
        steps={[
          {
            label: "Account",
            content: (
              <Box data-testid="settlement-payout-account-step" ref={formRef} sx={formColumns}>
                {/* Scope option disabling to this picker. SearchSelect renders MUI Autocomplete. */}
                <MuiThemeProvider theme={pickerTheme}>
                  <SearchSelect
                    testId="settlement-payout-account"
                    name="account"
                    label="Settlement account"
                    options={accounts}
                    value={account ?? null}
                    getOptionKey={(option) => option.id}
                    getOptionLabel={accountLabel}
                    onChange={(value) => {
                      if (value && isCoolingDown(value)) return;
                      setAccountId(value?.id ?? "");
                      clearError("account");
                    }}
                    error={errorFor("account")}
                    helperText={helperFor("account")}
                    renderOption={(option) => ({
                      primary: option.holderName,
                      secondary: (
                        <>
                          {option.bankName} · {option.accountNumber}
                          {isCoolingDown(option) && (
                            <Box data-testid="settlement-payout-account-cooldown">
                              {availableFrom(option, language)}
                            </Box>
                          )}
                        </>
                      ),
                      icon: <BankMark name={option.bankName} code={option.ifsc} size="small" />,
                    })}
                  />
                </MuiThemeProvider>
                {allWaiting && (
                  <Alert
                    severity="info"
                    data-testid="settlement-payout-all-waiting"
                    sx={{ gridColumn: "1 / -1" }}
                    action={
                      <Button
                        testId="settlement-payout-waiting-manage"
                        size="small"
                        onClick={onAccounts}
                      >
                        {msg.manageAccounts}
                      </Button>
                    }
                  >
                    {earliestCooling?.payoutAllowedAt
                      ? msg.allAccountsWaiting(formatDateTime(earliestCooling.payoutAllowedAt))
                      : msg.payoutUnavailable}
                  </Alert>
                )}
              </Box>
            ),
            validate: () =>
              validate(() => ({
                account: account && !isCoolingDown(account) ? undefined : msg.accountRequired,
              })),
          },
          {
            label: "Amount & mode",
            content: (
              <Box data-testid="settlement-payout-amount-step" ref={formRef} sx={formColumns}>
                <Stack spacing={1}>
                  <PaymentAmountField
                    testId="settlement-payout-amount"
                    name="amount"
                    value={amount}
                    disabled={busy}
                    onChange={(event) => {
                      setAmount(event.target.value);
                      clearError("amount");
                    }}
                    inputProps={{ maxLength: 12 }}
                    error={errorFor("amount")}
                    helperText={helperFor(
                      "amount",
                      `Min ${amountLabel(limits.minPaise)} · ${mode.toUpperCase()} max ${amountLabel(max)}`,
                    )}
                  />
                  <Typography variant="body2" color="text.secondary">
                    Daily remaining {amountLabel(daily)}
                  </Typography>
                  {available >= limits.minPaise && (
                    <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                      <WalletBalance amount={available} label="Available to settle" />
                      <Button
                        testId="settlement-payout-max"
                        variant="outlined"
                        disabled={busy}
                        onClick={() => {
                          setAmount((available / 100).toFixed(2));
                          clearError("amount");
                        }}
                      >
                        Use max
                      </Button>
                    </Stack>
                  )}
                  {balance !== undefined ? (
                    <WalletBalance />
                  ) : wallet.isError ? (
                    <Button
                      testId="settlement-payout-wallet-retry"
                      onClick={() => void wallet.refetch()}
                    >
                      Retry wallet balance
                    </Button>
                  ) : (
                    <Typography data-testid="settlement-payout-wallet-loading" role="status">
                      Loading wallet balance…
                    </Typography>
                  )}
                </Stack>
                <Stack spacing={0.75} alignItems="flex-start">
                  <Typography variant="body2" color="text.secondary" id="payout-mode">
                    Mode
                  </Typography>
                  <SegmentedTabs
                    testId="settlement-payout-mode"
                    label="Mode"
                    value={mode}
                    onChange={(next) => {
                      if (busy) return;
                      setMode(next);
                      clearError("amount");
                    }}
                    tabs={[
                      { value: "imps", label: "IMPS", disabled: busy },
                      { value: "neft", label: "NEFT", disabled: busy },
                    ]}
                  />
                </Stack>
              </Box>
            ),
            validate: requestQuote,
          },
          {
            label: "Review payout",
            content: quote && (
              <Stack data-testid="settlement-payout-review" spacing={1}>
                <KeyValueList
                  rows={[
                    { label: "Account", value: account ? accountLabel(account) : "Unavailable" },
                    { label: "Mode", value: mode.toUpperCase() },
                    { label: "Bank receives", value: amountLabel(quote.amount) },
                    { label: "Fees and GST", value: amountLabel(quote.fee + quote.gst) },
                    { label: "Total debited from wallet", value: amountLabel(quote.total) },
                  ]}
                />
                {!result && (
                  <Typography role="timer" data-testid="settlement-payout-quote-timer">
                    {quoteExpiryLabel(remaining)}
                  </Typography>
                )}
              </Stack>
            ),
          },
        ]}
      />
      {step === 2 && expired && !result && !payment.uncertain && (
        <RefreshQuote busy={busy} onBack={() => goTo(1)} onRefresh={() => void requestQuote()} />
      )}
      {step === 2 && payment.uncertain && (
        <Stack
          data-testid="settlement-payout-unknown"
          spacing={1}
          alignItems="start"
          sx={{ mt: 2 }}
        >
          <StatusPill status="pending" />
          <Typography>Check Today for this payout before starting another.</Typography>
          {!expired && (
            <Button
              testId="settlement-payout-retry"
              variant="contained"
              disabled={busy}
              onClick={start}
            >
              Retry with TPIN
            </Button>
          )}
        </Stack>
      )}
      {result && dismissed && (
        <Stack direction="row" gap={1} justifyContent="flex-end" sx={{ mt: 2 }}>
          <StatusPill status={result.state} />
          <Button testId="settlement-payout-view-result" onClick={() => setDismissed(false)}>
            View result
          </Button>
          {result.state !== "pending" && (
            <Button testId="settlement-payout-start-over" onClick={newPayout}>
              New payout
            </Button>
          )}
        </Stack>
      )}
      <TpinDialog
        testId="settlement-payout-tpin"
        {...payment.dialogProps}
        amountLabel={quote && amountLabel(quote.total)}
      />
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
                testId="settlement-payout-view-report"
                component={Link}
                variant="contained"
                to={`/settlement?tab=today&transactionId=${encodeURIComponent(result.id)}`}
              >
                View this payout
              </Button>
              <Button testId="settlement-payout-new" onClick={newPayout}>
                New payout
              </Button>
            </Stack>
          )}
        </PaymentResult>
      )}
      {invoice && result && (
        <InvoiceDialog service="settlement" id={result.id} onClose={() => setInvoice(false)} />
      )}
      {leaveGuard}
    </Paper>
  );

  return (
    <ServicePageLayout
      service="settlement"
      rules={rules}
      payment={{ preview }}
      form={
        !accounts.length && !result && !busy ? (
          <Paper
            data-testid="settlement-payout-empty"
            variant="outlined"
            sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}
          >
            <Stack spacing={2}>
              {atLimit ? (
                <>
                  <Typography color="text.secondary">
                    {msg.accountLimit(limits.maxAccounts)}
                  </Typography>
                  <Button testId="settlement-payout-manage-accounts" onClick={onAccounts}>
                    {msg.manageAccounts}
                  </Button>
                </>
              ) : (
                <>
                  <Typography color="text.secondary">
                    Add a bank account to receive payouts.
                  </Typography>
                  <AddAccount
                    onCancel={onAccounts}
                    onAdded={(added) => {
                      onAdded(added);
                      if (added.status !== "active") onAccounts();
                    }}
                    onBusyChange={onBusyChange}
                  />
                </>
              )}
            </Stack>
          </Paper>
        ) : (
          form
        )
      }
    />
  );
}
