import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Alert, Box, Chip, TextField } from "@mui/material";
import { useForm } from "react-hook-form";
import {
  useGetDmtConfigQuery,
  useGetDmtSenderQuery,
  useGetWalletQuery,
  useListDmtBanksQuery,
} from "@rd/api-client";
import { useLanguage, useLeaveGuard } from "@rd/platform";
import { InvoiceDialog, TodayHistory } from "@rd/history";
import {
  Button,
  EmptyState,
  Paper,
  ServiceIcon,
  SegmentedTabs,
  ServicePaymentHeader,
  SummaryCard,
  Stack,
  StepperForm,
  Typography,
  focusFirstError,
  formColumnSx,
  monoSx,
  useRemainingSeconds,
} from "@rd/ui";
import { Beneficiaries } from "./Beneficiaries";
import { DmtAccess } from "./DmtAccess";
import { useDmtPayment } from "./DmtPayment";
import { digitsOnly, isMobile, type Beneficiary, type Mode, type Quote, type Sender } from "./dmt";
import { dmtMessages } from "./messages";
import { KycPanel } from "./KycPanel";
import { maskedNumber, SenderCard } from "./SenderCard";
import { SenderRegistration } from "./SenderRegistration";
import { amountError, Transfer, TransferReview, useTransferQuote } from "./Transfer";
import { TransferContext } from "./TransferContext";
import { TransferPaymentStatus, pendingCooldownMessage } from "./TransferPaymentStatus";

const stepLabels = ["Sender", "Beneficiary", "Amount", "Confirm"] as const;
const pendingCooldownMs = 10 * 60_000;

function TransferProgress({ step }: { step: number }) {
  return (
    <Box component="section" aria-label="Transfer progress">
      <Chip
        label={`Step ${step + 1} of ${stepLabels.length} · ${stepLabels[step] ?? ""}`}
        aria-current="step"
        sx={{
          display: { xs: "inline-flex", md: "none" },
          alignSelf: "flex-start",
          bgcolor: "var(--rd-primary-tint)",
          color: "text.primary",
          fontWeight: 600,
        }}
      />
      <Stack
        component="ol"
        direction="row"
        useFlexGap
        flexWrap="wrap"
        sx={{
          display: { xs: "none", md: "flex" },
          m: 0,
          p: 0,
          listStyle: "none",
          columnGap: { xs: 1, sm: 2 },
          rowGap: 1,
        }}
      >
        {stepLabels.map((label, index) => (
          <Stack
            key={label}
            component="li"
            direction="row"
            gap={0.75}
            alignItems="center"
            aria-current={index === step ? "step" : undefined}
            sx={{
              color: index <= step ? "text.primary" : "text.secondary",
              fontSize: "var(--rd-fx-type-small)",
              fontWeight: index === step ? 700 : 500,
            }}
          >
            <Box
              component="span"
              aria-hidden="true"
              sx={{
                display: "grid",
                placeItems: "center",
                width: 24,
                height: 24,
                borderRadius: "50%",
                border: 1,
                borderColor: index === step ? "primary.main" : "divider",
                bgcolor: index < step ? "var(--rd-fx-brand-soft)" : "background.paper",
                color: index <= step ? "var(--rd-fx-brand-text)" : "text.secondary",
                outline: index === step ? "2px solid var(--rd-fx-brand-text)" : undefined,
                outlineOffset: "2px",
              }}
            >
              {index < step ? "✓" : index + 1}
            </Box>
            {label}
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

function useTransferShortcuts() {
  const scope = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        (event.key !== "Enter" && event.key !== "Escape")
      )
        return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const target = event.target instanceof Element ? event.target : document.activeElement;
      if (target && target !== document.body && !scope.current?.contains(target)) return;
      if (
        target?.closest(
          'textarea, select, [contenteditable="true"], [aria-expanded="true"][role="combobox"]',
        )
      )
        return;
      const action = scope.current?.querySelector<HTMLButtonElement>(
        `button[aria-keyshortcuts="${event.key}"]:not(:disabled)`,
      );
      if (event.key === "Enter") {
        if (
          target?.closest(
            'button, a, [role="button"], [role="option"], input[type="radio"], [role="combobox"]',
          )
        )
          return;
        const form = target?.closest("form");
        if (form && !form.contains(action ?? null)) return;
      }
      if (action) {
        event.preventDefault();
        action.click();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  return scope;
}

type TransferFields = { mobile: string; beneficiaryId: string; amount: string; mode: Mode };

function MoneyTransfer({
  cooldowns,
  onPending,
}: {
  cooldowns: Record<string, number>;
  onPending: (id: string) => void;
}) {
  const shortcutScope = useTransferShortcuts();
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const config = useGetDmtConfigQuery(undefined, { refetchOnMountOrArgChange: true });
  useListDmtBanksQuery(undefined, { refetchOnMountOrArgChange: true });
  const [step, setStep] = useState(0);
  const [mobile, setMobile] = useState<string>();
  const [updated, setUpdated] = useState<Sender>();
  const [kyc, setKyc] = useState(false);
  const [beneficiary, setBeneficiary] = useState<Beneficiary>();
  const [accounts, setAccounts] = useState<Record<string, string>>({});
  const [reviewQuote, setReviewQuote] = useState<Quote>();
  const [expiredRef, setExpiredRef] = useState<string>();
  const form = useForm<TransferFields>({
    defaultValues: { mobile: "", beneficiaryId: "", amount: "", mode: "imps" },
  });
  const {
    formState: { errors },
    register,
    clearErrors,
    reset,
    setValue,
    setError,
    trigger,
    watch,
  } = form;
  const input = watch("mobile");
  const amount = watch("amount");
  const mode = watch("mode");
  const lookup = useGetDmtSenderQuery(
    { body: { mobile: mobile ?? "" } },
    {
      skip: !mobile,
      refetchOnMountOrArgChange: true,
    },
  );
  const sender = updated ?? lookup.currentData;
  const active = sender?.status === "active";
  const notFound = (lookup.error as { status?: unknown } | undefined)?.status === 404;
  const wallet = useGetWalletQuery(undefined);
  const balance = wallet.currentData?.available;
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setRevealed(false), 30_000);
    return () => clearTimeout(timer);
  }, [revealed]);
  const balanceProps = {
    revealed,
    onToggle: () => setRevealed((value) => !value),
    onRefresh: () => void wallet.refetch(),
    refreshing: wallet.isFetching,
  };
  const available = Math.min(sender?.limits.available ?? 0, balance ?? Infinity);
  const pricing = useTransferQuote(step === 2, sender, amount, mode, balance);
  const payment = useDmtPayment(refetchSender);
  const quote = pricing.quote;
  const expired = Boolean(quote && expiredRef === quote.quoteRef);
  const blocked = payment.money.pending || payment.money.dialogProps.open;
  const isFinalResult = Boolean(payment.outcome && payment.outcome !== "pending");
  const leaveGuard = useLeaveGuard(
    !isFinalResult && (blocked || step > 0 || input.length > 0 || kyc || Boolean(payment.outcome)),
    {
      title: "Leave this transfer?",
      message:
        payment.outcome === "pending"
          ? "This transfer is still pending. You can check its status in Transfer history."
          : "Your entered transfer details will be lost if you leave now.",
      blockSearch: true,
    },
  );
  const coolingDown = useRemainingSeconds(cooldowns[beneficiary?.id ?? ""] ?? 0) > 0;
  const cooldownRecorded = useRef<ReturnType<typeof useDmtPayment>["attempt"]>();
  const { attempt, outcome } = payment;
  useEffect(() => {
    const id = attempt?.details.beneficiaryId;
    if (outcome === "pending" && typeof id === "string" && cooldownRecorded.current !== attempt) {
      cooldownRecorded.current = attempt;
      onPending(id);
    }
  }, [attempt, outcome, onPending]);

  useEffect(() => {
    if (!quote) return;
    const timeout = setTimeout(
      () => setExpiredRef(quote.quoteRef),
      Math.max(0, Date.parse(quote.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [quote]);

  register("mobile", {
    validate: (value) => isMobile(value) || msg.lookupMobileInvalid,
  });
  register("beneficiaryId", { required: msg.beneficiarySelectionRequired });
  register("amount", {
    validate: (value) => amountError(value, sender?.limits.available ?? 0, balance) ?? true,
  });
  register("mode", { validate: (value) => value === "imps" || value === "neft" });

  function refetchSender() {
    if (mobile)
      void lookup.refetch().then(({ data }) => {
        if (data) setUpdated((current) => (current?.mobile === data.mobile ? data : current));
      });
  }

  function clearSender() {
    setMobile(undefined);
    setUpdated(undefined);
    setKyc(false);
    setBeneficiary(undefined);
    setAccounts({});
    setReviewQuote(undefined);
    pricing.refresh();
    reset({ mobile: "", beneficiaryId: "", amount: "", mode: "imps" });
  }

  function newTransaction() {
    payment.reset();
    clearSender();
    setStep(0);
  }

  async function findSender(event: FormEvent) {
    event.preventDefault();
    if (await trigger(["mobile"])) setMobile(input);
    else focusFirstError();
  }

  function onSelect(item: Beneficiary | undefined) {
    setBeneficiary(item);
    setValue("beneficiaryId", item?.id ?? "");
    clearErrors("beneficiaryId");
  }

  async function validateAmount() {
    if (coolingDown) return false;
    if (!(await trigger(["amount", "mode"]))) {
      focusFirstError();
      return false;
    }
    if (!quote) return false;
    if (balance !== undefined && quote.total > balance) {
      setError("amount", { message: msg.insufficientWallet });
      focusFirstError(document, ["amount"]);
      return false;
    }
    if (Date.parse(quote.expiresAt) <= Date.now()) {
      setExpiredRef(quote.quoteRef);
      return false;
    }
    setReviewQuote(quote);
    return true;
  }

  function confirm() {
    if (payment.outcome) {
      if (payment.outcome === "pending" && payment.result) payment.checkStatus();
      else payment.showResult();
      return;
    }
    if (!sender || !beneficiary || !reviewQuote) return;
    if (payment.attempt) {
      payment.start(payment.attempt);
      return;
    }
    if (coolingDown) return;
    if (Date.parse(reviewQuote.expiresAt) <= Date.now()) {
      setExpiredRef(reviewQuote.quoteRef);
      setStep(2);
      return;
    }
    payment.start({
      service: "bc",
      amount: reviewQuote.total,
      details: {
        kind: "transfer",
        senderMobile: sender.mobile,
        beneficiaryId: beneficiary.id,
        mode,
        quoteRef: reviewQuote.quoteRef,
      },
    });
  }

  function afterRegistration(value: Sender) {
    setUpdated(value);
    setKyc(value.kyc === "none");
  }

  const changeMobile = mobile && (
    <Button
      testId="dmt-sender-change-mobile"
      onClick={clearSender}
      sx={{ alignSelf: { sm: "flex-start" } }}
    >
      Change mobile number
    </Button>
  );
  const senderContent = !mobile ? (
    <Stack
      component="form"
      data-testid="dmt-sender-lookup-form"
      onSubmit={(event) => void findSender(event)}
      noValidate
      direction="column"
      spacing={2}
      alignItems={{ sm: "flex-start" }}
      sx={{ width: "100%", maxWidth: formColumnSx.maxWidth }}
    >
      <TextField
        data-testid="dmt-sender-mobile-field"
        label="Customer mobile number"
        value={input}
        onChange={(event) => {
          setValue("mobile", digitsOnly(event.target.value, 10));
          clearErrors("mobile");
        }}
        error={Boolean(errors.mobile)}
        helperText={errors.mobile ? msg.lookupMobileInvalid : "10-digit mobile starting with 6–9"}
        inputProps={{
          inputMode: "numeric",
          autoComplete: "off",
          maxLength: 10,
          "data-testid": "dmt-sender-mobile",
        }}
        fullWidth
      />
      <Button
        testId="dmt-sender-lookup"
        aria-keyshortcuts="Enter"
        type="submit"
        variant="contained"
      >
        Look up
      </Button>
    </Stack>
  ) : active ? (
    kyc ? (
      <>
        <KycPanel mobile={mobile} onVerified={afterRegistration} />
        <Button
          testId="dmt-kyc-back"
          aria-keyshortcuts="Escape"
          onClick={() => setKyc(false)}
          sx={{ alignSelf: { sm: "flex-start" } }}
        >
          Back to sender
        </Button>
      </>
    ) : (
      <SenderCard
        sender={sender}
        actions={
          <>
            {sender.kyc === "none" && (
              <Button testId="dmt-kyc-open" variant="outlined" onClick={() => setKyc(true)}>
                Complete Aadhaar KYC
              </Button>
            )}
            {changeMobile}
          </>
        }
      />
    )
  ) : notFound || sender?.status === "otp_pending" ? (
    <>
      {config.currentData ? (
        <SenderRegistration
          key={mobile}
          mobile={mobile}
          requiredFields={config.currentData.requiredSenderFields}
          onActive={afterRegistration}
        />
      ) : config.isError ? (
        <EmptyState
          testId="dmt-config-error"
          title={msg.configUnavailable}
          actionLabel={msg.retry}
          onAction={() => void config.refetch()}
        />
      ) : (
        <Typography role="status" data-testid="dmt-config-loading">
          {msg.configLoading}
        </Typography>
      )}
      {changeMobile}
    </>
  ) : lookup.isFetching ? (
    <Typography role="status" data-testid="dmt-sender-loading">
      Looking up sender…
    </Typography>
  ) : (
    <>
      <EmptyState testId="dmt-sender-error" title="Sender unavailable">
        <Button testId="dmt-sender-retry" variant="outlined" onClick={() => void lookup.refetch()}>
          Retry
        </Button>
      </EmptyState>
      {changeMobile}
    </>
  );

  const lockedReview = step === 3 && Boolean(payment.attempt);
  const fullAccount = beneficiary && (beneficiary.accountNumber ?? accounts[beneficiary.id]);
  const contextQuote =
    step === 3 && !payment.outcome && !expired
      ? reviewQuote
      : step === 2 && !expired
        ? quote
        : undefined;
  return (
    <Box
      ref={shortcutScope}
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 7fr) minmax(0, 5fr)" },
        gap: 2,
        alignItems: "start",
      }}
    >
      <Paper
        variant="outlined"
        sx={{
          p: { xs: 0, sm: 3 },
          borderWidth: { xs: 0, sm: 1 },
          bgcolor: { xs: "transparent", sm: "background.paper" },
          minWidth: 0,
          borderRadius: "var(--rd-fx-radius-card)",
        }}
      >
        <StepperForm
          testId="dmt-transfer-form"
          fill
          activeStep={step}
          onStepChange={setStep}
          onSubmit={confirm}
          submitLabel="Continue to TPIN"
          nextLabel={step === 2 ? "Review and confirm →" : "Next"}
          busy={blocked || (step === 0 && lookup.isFetching) || (step === 2 && pricing.waiting)}
          backDisabled={blocked}
          busyLabel={
            step === 0 && lookup.isFetching
              ? "Looking up…"
              : step === 2 && pricing.waiting
                ? "Getting fee…"
                : blocked
                  ? "Submitting…"
                  : undefined
          }
          hideActions={(step === 0 && (!active || kyc)) || lockedReview}
          progress={<TransferProgress step={step} />}
          keyboardShortcuts
          actionHint={
            step === 2 && (
              <Typography variant="caption" color="text.secondary">
                <kbd>Esc</kbd> back · <kbd>Enter</kbd> continue
              </Typography>
            )
          }
          completedSteps={
            sender &&
            step > 0 && (
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
                  gap: 1.25,
                }}
              >
                <SummaryCard
                  testId="dmt-sender-summary"
                  title="Sender"
                  name={sender.name}
                  initials={sender.name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((name) => name[0])
                    .join("")
                    .toUpperCase()}
                  detail={
                    <Box component="span" sx={monoSx}>
                      {maskedNumber(sender.mobile)}
                    </Box>
                  }
                  verified={sender.kyc === "verified"}
                  verifiedLabel="KYC verified"
                  onChange={() => setStep(0)}
                  changeDisabled={lockedReview || blocked}
                />
                {step > 1 && beneficiary && (
                  <SummaryCard
                    testId="dmt-beneficiary-summary"
                    title="Beneficiary"
                    name={beneficiary.verifiedName || beneficiary.name}
                    avatar={<ServiceIcon name="settlement" />}
                    detail={
                      <Box component="span" sx={monoSx}>
                        {beneficiary.bankName} · {maskedNumber(beneficiary.accountMasked)} ·{" "}
                        {beneficiary.ifsc}
                      </Box>
                    }
                    verified={beneficiary.verified}
                    verifiedLabel="Name matched by bank"
                    onChange={() => setStep(1)}
                    changeDisabled={lockedReview || blocked}
                  />
                )}
              </Box>
            )
          }
          steps={[
            {
              label: stepLabels[0],
              content: senderContent,
              validate: async () => Boolean((await trigger(["mobile"])) && active),
            },
            {
              label: stepLabels[1],
              content: sender && (
                <Beneficiaries
                  sender={sender}
                  selectedId={beneficiary?.id}
                  onSelect={onSelect}
                  onSenderChanged={refetchSender}
                  accounts={accounts}
                  onAccountAdded={(id, account) =>
                    setAccounts((previous) => ({ ...previous, [id]: account }))
                  }
                  error={errors.beneficiaryId ? msg.beneficiarySelectionRequired : undefined}
                />
              ),
              validate: () => trigger(["beneficiaryId"]),
            },
            {
              label: stepLabels[2],
              content: (
                <>
                  {coolingDown && (
                    <Alert severity="warning" data-testid="dmt-transfer-cooldown">
                      {pendingCooldownMessage}
                    </Alert>
                  )}
                  <Transfer
                    amount={amount}
                    mode={mode}
                    error={errors.amount?.message}
                    available={available}
                    senderLimit={sender?.limits.available}
                    balance={balance}
                    balanceProps={balanceProps}
                    pricing={pricing}
                    expired={expired}
                    onAmount={(value) => {
                      setValue("amount", value);
                      clearErrors("amount");
                    }}
                    onMode={(value) => setValue("mode", value)}
                  />
                </>
              ),
              validate: validateAmount,
            },
            {
              label: stepLabels[3],
              content: reviewQuote && <TransferReview mode={mode} quote={reviewQuote} />,
            },
          ]}
        />
        {payment.unknownSubmission && (
          <Alert severity="warning" data-testid="dmt-transfer-unknown" sx={{ mt: 2 }}>
            The transfer status is unknown and no transaction ID was returned. Retry the same
            transfer with a fresh TPIN, or check Transfer history before starting another transfer.
          </Alert>
        )}
        {lockedReview && coolingDown && !payment.resultOpen && !payment.invoiceId && (
          <Alert severity="warning" data-testid="dmt-transfer-cooldown" sx={{ mt: 2 }}>
            {pendingCooldownMessage}
          </Alert>
        )}
        {lockedReview && (
          <Stack direction="row" justifyContent="flex-end" spacing={1} sx={{ mt: 2 }}>
            {payment.quoteInvalid && (
              <Button
                testId="dmt-transfer-requote"
                onClick={() => {
                  payment.reset();
                  pricing.refresh();
                  setStep(2);
                }}
              >
                Get new fee
              </Button>
            )}
            {isFinalResult ? (
              <>
                <Button
                  testId="dmt-transfer-view-result"
                  variant="outlined"
                  disabled={blocked}
                  onClick={confirm}
                >
                  View result
                </Button>
                <Button testId="dmt-transfer-new" variant="contained" onClick={newTransaction}>
                  New transfer
                </Button>
              </>
            ) : (
              <Button
                variant="contained"
                testId="dmt-transfer-retry"
                aria-keyshortcuts="Enter"
                disabled={blocked}
                onClick={confirm}
              >
                {payment.outcome === "pending" && payment.result
                  ? "Check status"
                  : "Retry transfer"}
              </Button>
            )}
          </Stack>
        )}
        {sender && beneficiary && reviewQuote && (
          <TransferPaymentStatus
            payment={payment}
            quote={reviewQuote}
            sender={sender}
            beneficiary={beneficiary}
            mode={mode}
            coolingDown={coolingDown}
            onNew={newTransaction}
          />
        )}
      </Paper>
      <TransferContext
        balance={balance}
        balanceProps={balanceProps}
        sender={active ? sender : undefined}
        beneficiary={beneficiary}
        account={fullAccount}
        quote={contextQuote}
      />
      {leaveGuard}
    </Box>
  );
}

export function HistoryRedirect() {
  return <Navigate to="/dmt?tab=today" replace />;
}

export function Component() {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const [params, setParams] = useSearchParams();
  const history = params.get("tab") === "today";
  const transactionId = history ? params.get("transactionId") : null;
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  return (
    <DmtAccess>
      <Stack spacing={2} data-testid="dmt-screen" sx={{ minWidth: 0 }}>
        <ServicePaymentHeader
          icon={<ServiceIcon name="transfer" />}
          title="Money transfer"
          description="Send to any bank account in India by IMPS or NEFT"
          testId="dmt-header"
          navigation={
            <SegmentedTabs
              revealOptions
              testId="dmt-tabs"
              label="Money transfer"
              value={history ? "today" : "transfer"}
              onChange={(value) =>
                setParams(value === "today" ? { tab: "today" } : {}, { preventScrollReset: true })
              }
              tabs={[
                {
                  value: "transfer",
                  label: msg.tabTransfer,
                  id: "dmt-tab-transfer",
                  panelId: "dmt-panel",
                },
                {
                  value: "today",
                  label: msg.tabHistory,
                  id: "dmt-tab-today",
                  panelId: "dmt-panel",
                },
              ]}
            />
          }
        />
        <Box
          id="dmt-panel"
          data-testid="dmt-panel"
          role="tabpanel"
          aria-labelledby={history ? "dmt-tab-today" : "dmt-tab-transfer"}
        >
          {history ? (
            <>
              <TodayHistory
                testId="dmt-today"
                service="bc"
                transactionHref={({ id }) =>
                  `/dmt?tab=today&transactionId=${encodeURIComponent(id)}`
                }
              />
              {transactionId && (
                <InvoiceDialog
                  service="bc"
                  id={transactionId}
                  onClose={() =>
                    setParams({ tab: "today" }, { replace: true, preventScrollReset: true })
                  }
                />
              )}
            </>
          ) : (
            <MoneyTransfer
              cooldowns={cooldowns}
              onPending={(id) =>
                setCooldowns((previous) => ({ ...previous, [id]: Date.now() + pendingCooldownMs }))
              }
            />
          )}
        </Box>
      </Stack>
    </DmtAccess>
  );
}
