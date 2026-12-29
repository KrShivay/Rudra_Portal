import { useEffect, useRef, useState } from "react";
import { DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import {
  useAddSettlementAccountMutation,
  useAddManualSettlementAccountMutation,
  useUploadSettlementSlipMutation,
  type AddSettlementAccountApiResponse,
  useLookupSettlementIfscQuery,
  useQuoteSettlementMutation,
  type QuoteSettlementApiResponse,
} from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage, useSessionActions } from "@rd/platform";
import {
  Alert,
  Box,
  Dialog,
  SegmentedTabs,
  useRemainingSeconds,
  Button,
  SensitiveInput,
  Stack,
  StepperForm,
  TpinDialog,
  Typography,
  useFieldErrors,
} from "@rd/ui";
import { useNavigate } from "react-router-dom";
import { BankDirectory } from "./BankDirectory";
import { settlementMessages } from "./messages";
import { PaymentResult, useSettlementPayment } from "./Payment";
import { QuoteSummary } from "./QuoteSummary";
import { amountLabel, errorCode, formColumns, type Account } from "./settlement";

const ifscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/;
type OtpPrompt = Extract<AddSettlementAccountApiResponse, { otpSent: boolean }>;
type AddField = "ifsc" | "accountNumber" | "confirm" | "holderName" | "bankName" | "slip" | "code";
const slipTypes = "image/png,image/jpeg,application/pdf";

export function AddAccount({
  onCancel,
  onAdded,
  onBusyChange,
}: {
  onCancel: () => void;
  onAdded: (account: Account) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { language } = useLanguage();
  const msg = settlementMessages[language];
  const { formRef, errorFor, helperFor, validate, showErrors, clearError, clearAll } =
    useFieldErrors<AddField>();
  const navigate = useNavigate();
  const { refresh } = useSessionActions();
  const [mode, setMode] = useState<"quick" | "manual">("quick");
  const [pendingMode, setPendingMode] = useState<"quick" | "manual">();
  const [holderName, setHolderName] = useState("");
  const [slip, setSlip] = useState<File>();
  const uploaded = useRef<{ file: File; id: string }>();
  const [manualPrompt, setManualPrompt] = useState(false);
  const [tpinError, setTpinError] = useState<{ error: string; attemptsLeft?: number }>();
  const [problem, setProblem] = useState<string>();
  const [otp, setOtp] = useState<OtpPrompt>();
  const [code, setCode] = useState("");
  const [otpAttempts, setOtpAttempts] = useState<number>();
  const [otpBlocked, setOtpBlocked] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const resend = useRemainingSeconds(resendAt);
  const expires = useRemainingSeconds(expiresAt);
  const [directory, setDirectory] = useState(false);
  const submitting = useRef(false);
  const [manualAdd, manualResult] = useAddManualSettlementAccountMutation();
  const [upload, uploading] = useUploadSettlementSlipMutation();
  const [step, setStep] = useState(0);
  const [ifsc, setIfsc] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirm, setConfirm] = useState("");
  const [quote, setQuote] = useState<QuoteSettlementApiResponse>();
  const [dismissed, setDismissed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [validating, setValidating] = useState(false);
  const [feeUpdated, setFeeUpdated] = useState(false);
  const advancing = useRef(false);
  const pendingVerifyRef = useRef<string>();
  const lookup = useLookupSettlementIfscQuery({ ifsc }, { skip: !ifscPattern.test(ifsc) });
  const [getQuote, pricing] = useQuoteSettlementMutation();
  const [add, addition] = useAddSettlementAccountMutation();
  const payment = useSettlementPayment(quote);
  const { expired } = payment;

  const busy =
    pricing.isLoading ||
    payment.pending ||
    payment.dialogProps.open ||
    addition.isLoading ||
    manualResult.isLoading ||
    uploading.isLoading;
  const bank = lookup.currentData;
  const { result } = payment;
  const receipt = result?.state === "success" ? result.settlementReceipt : undefined;
  const verifiedName = receipt?.verifiedName;
  const verificationRef = receipt?.verificationRef;
  const verified = Boolean(verifiedName && verificationRef);
  const activeStep = verified ? 2 : step;
  const ifscLookupError =
    ifscPattern.test(ifsc) && errorCode(lookup.error) === "NOT_FOUND"
      ? msg.ifscNotFound
      : undefined;

  useEffect(() => {
    onBusyChange(busy || manualPrompt || Boolean(otp) || directory || Boolean(pendingMode));
    return () => onBusyChange(false);
  }, [busy, manualPrompt, otp, directory, pendingMode, onBusyChange]);

  useEffect(() => {
    if (!quote || !pendingVerifyRef.current || quote.quoteRef !== pendingVerifyRef.current) return;
    if (expired || Date.parse(quote.expiresAt) <= Date.now()) return;
    pendingVerifyRef.current = undefined;
    payment.start({
      service: "settlement",
      amount: quote.total,
      details: { kind: "verify", account: { accountNumber, ifsc } },
    });
  }, [accountNumber, expired, ifsc, payment, quote]);

  function back() {
    pendingVerifyRef.current = undefined;
    setQuote(undefined);
    setFeeUpdated(false);
    setInvalid(false);
    setDismissed(false);
    setHolderName("");
    resetOtp();
    clearAll();
    payment.reset();
    setStep(0);
  }

  function applyMode(nextMode: "quick" | "manual") {
    back();
    setMode(nextMode);
    if (nextMode === "quick") {
      setSlip(undefined);
      uploaded.current = undefined;
    }
    setPendingMode(undefined);
  }

  function switchMethod(nextMode: "quick" | "manual") {
    if (busy || nextMode === mode) return;
    if (nextMode === "quick" && (holderName.trim().length > 0 || Boolean(slip))) {
      setPendingMode(nextMode);
      return;
    }
    applyMode(nextMode);
  }

  function clearStaleVerification() {
    if (!quote && !result && !otp && !invalid && !problem) return;
    pendingVerifyRef.current = undefined;
    setQuote(undefined);
    setFeeUpdated(false);
    setInvalid(false);
    setDismissed(false);
    resetOtp();
    payment.reset();
  }

  async function requestQuote() {
    const { data } = await getQuote({ body: { kind: "verify" } });
    if (!data) return undefined;
    payment.reset();
    setQuote(data);
    return data;
  }

  async function next() {
    if (busy || advancing.current) return;
    const ok = validate(() => ({
      ifsc: !ifscPattern.test(ifsc) ? msg.ifscInvalid : ifscLookupError,
      accountNumber: /^[A-Z0-9]{6,25}$/.test(accountNumber) ? undefined : msg.accountInvalid,
      confirm: !confirm || confirm !== accountNumber ? msg.confirmMismatch : undefined,
      ...(mode === "manual" && {
        bankName: bank ? undefined : msg.bankRequired,
        holderName: validHolder() ? undefined : msg.holderRequired,
        slip: !slip
          ? msg.slipRequired
          : !slipTypes.split(",").includes(slip.type) || !slip.size || slip.size > 1_048_576
            ? msg.slipInvalid
            : undefined,
      }),
    }));
    if (!ok || !bank) return;
    if (mode === "manual") {
      setTpinError(undefined);
      setManualPrompt(true);
      return;
    }
    advancing.current = true;
    setValidating(true);
    try {
      setFeeUpdated(false);
      if (await requestQuote()) setStep(1);
    } finally {
      advancing.current = false;
      setValidating(false);
    }
  }

  async function verify() {
    if (busy || advancing.current) return;
    if (!quote || expired || Date.parse(quote.expiresAt) <= Date.now()) {
      advancing.current = true;
      setValidating(true);
      try {
        const previous = quote;
        const fresh = await requestQuote();
        if (!fresh) return;
        const changed =
          previous &&
          (fresh.fee !== previous.fee ||
            fresh.gst !== previous.gst ||
            fresh.total !== previous.total);
        if (changed) {
          setFeeUpdated(true);
          return;
        }
        setFeeUpdated(false);
        pendingVerifyRef.current = fresh.quoteRef;
      } finally {
        advancing.current = false;
        setValidating(false);
      }
      return;
    }
    setFeeUpdated(false);
    payment.start({
      service: "settlement",
      amount: quote.total,
      details: { kind: "verify", account: { accountNumber, ifsc } },
    });
  }

  function validHolder() {
    return /^[A-Za-z0-9][A-Za-z0-9 ./]{0,79}$/.test(holderName.trim());
  }

  function resetOtp() {
    setOtp(undefined);
    setCode("");
    setOtpAttempts(undefined);
    setOtpBlocked(false);
    setExpiresAt(0);
    setResendAt(0);
    clearError("code");
    setProblem(undefined);
  }

  async function confirmAdd(action?: "send" | "verify") {
    if (!verificationRef || submitting.current || invalid) return;
    if (action === "verify" && (!otp?.otpSent || !/^\d{6}$/.test(code))) {
      showErrors({ code: msg.otpRequired });
      return;
    }
    if (!validHolder()) {
      showErrors({ holderName: msg.holderRequired });
      return;
    }
    setDismissed(true);
    submitting.current = true;
    setProblem(undefined);
    try {
      const data = await add({
        body: {
          accountNumber,
          ifsc,
          verificationRef,
          holderName: holderName.trim(),
          ...(action === "send" && { sendOtp: true }),
          ...(action === "verify" &&
            otp?.otpSent && { otp: { challengeId: otp.challengeId, code } }),
        },
      }).unwrap();
      if ("id" in data) {
        resetOtp();
        onAdded(data);
      } else {
        setOtp(data);
        setCode("");
        setOtpAttempts(undefined);
        clearError("code");
        if (data.otpSent) {
          setResendAt(data.resendIn ? Date.now() + data.resendIn * 1000 : 0);
          setExpiresAt(Date.now() + data.expiresIn * 1000);
        }
      }
    } catch (error) {
      const failure = error as { data?: { code?: string; attemptsLeft?: number } };
      const { attemptsLeft } = failure.data ?? {};
      if (errorCode(error) === "VERIFICATION_INVALID") {
        resetOtp();
        setInvalid(true);
      } else if (errorCode(error) === "OTP_INVALID") {
        setOtpAttempts(attemptsLeft);
        showErrors({
          code: extractFieldErrors(error)?.["otp.code"] ?? describeApiError(error).message,
        });
      } else {
        if (errorCode(error) === "OTP_LIMIT_REACHED") setOtpBlocked(true);
        if (errorCode(error) === "OTP_EXPIRED") setExpiresAt(0);
        const mapped = extractFieldErrors<AddField>(error);
        if (mapped && !otp) showErrors(mapped);
        else {
          const { message, retryAfter } = describeApiError(error);
          if (retryAfter && action === "send") setResendAt(Date.now() + retryAfter * 1000);
          setProblem(message);
        }
      }
    } finally {
      submitting.current = false;
    }
  }

  async function submitManual(tpin: string) {
    if (!bank || !slip || submitting.current) return;
    submitting.current = true;
    setProblem(undefined);
    try {
      if (uploaded.current?.file !== slip) {
        const { slipId } = await upload({ body: slip }).unwrap();
        uploaded.current = { file: slip, id: slipId };
      }
      const pending = manualAdd({
        body: {
          bankName: bank.bank,
          ifsc,
          accountNumber,
          holderName: holderName.trim(),
          slipId: uploaded.current.id,
          tpin,
        },
      }).unwrap();
      tpin = "";
      onAdded(await pending);
    } catch (error) {
      const { code, attemptsLeft } =
        (error as { data?: { code?: string; attemptsLeft?: number } }).data ?? {};
      if (code === "TPIN_INVALID") {
        setTpinError({ error: msg.tpinInvalid, attemptsLeft });
      } else {
        setManualPrompt(false);
        if (code === "TPIN_SETUP_REQUIRED") {
          void refresh();
          void navigate("/setup", { replace: true });
        } else {
          const mapped = extractFieldErrors<AddField>(error, { slipId: "slip", file: "slip" });
          if (code === "INVALID_SLIP") uploaded.current = undefined;
          if (mapped) showErrors(mapped);
          else if (
            code === "UNSUPPORTED_FILE" ||
            code === "FILE_TOO_LARGE" ||
            code === "PAYLOAD_TOO_LARGE"
          )
            showErrors({ slip: msg.slipInvalid });
          else setProblem(describeApiError(error).message);
        }
      }
    } finally {
      submitting.current = false;
    }
  }

  const holderInput = (
    <TextField
      data-testid="settlement-add-holder-field"
      name="holderName"
      label={msg.holderName}
      value={holderName}
      disabled={busy}
      inputProps={{ "data-testid": "settlement-add-holder", maxLength: 80 }}
      onChange={(event) => {
        setHolderName(event.target.value);
        clearError("holderName");
      }}
      error={errorFor("holderName")}
      helperText={helperFor("holderName")}
    />
  );

  return (
    <Stack spacing={2} ref={otp || (verified && !dismissed) ? undefined : formRef}>
      {activeStep === 0 && (
        <Stack
          spacing={1}
          sx={{
            p: 1.5,
            borderRadius: "var(--rd-fx-radius-tile, 12px)",
            border: "1px solid var(--rd-fx-border)",
            bgcolor: "var(--rd-fx-surface-raised)",
          }}
        >
          <Typography
            component="h3"
            variant="body2"
            fontWeight={600}
            color="text.secondary"
            data-testid="settlement-add-method-heading"
          >
            {msg.addMethod}
          </Typography>
          <SegmentedTabs
            testId="settlement-add-method"
            label={msg.addMethod}
            value={mode}
            tabs={[
              { value: "quick", label: msg.quick },
              { value: "manual", label: msg.manual },
            ]}
            onChange={switchMethod}
          />
          <Typography
            variant="body2"
            color="text.secondary"
            data-testid="settlement-add-method-guide"
          >
            {mode === "quick" ? msg.quickGuide : msg.manualGuide}
          </Typography>
        </Stack>
      )}
      {problem && !otp && (
        <Alert data-testid="settlement-add-error" severity="error">
          {problem}
        </Alert>
      )}
      <StepperForm
        testId="settlement-add"
        activeStep={activeStep}
        onStepChange={(next) => (next === 0 ? back() : setStep(next))}
        onSubmit={() => void confirmAdd()}
        submitLabel="Confirm & add"
        busy={busy}
        hideActions
        steps={[
          {
            label: "Account details",
            content: (
              <Box sx={formColumns}>
                <Stack spacing={1}>
                  <Button
                    testId="settlement-add-find-ifsc"
                    name="bankName"
                    aria-describedby={errorFor("bankName") ? "settlement-bank-error" : undefined}
                    disabled={busy}
                    onClick={() => setDirectory(true)}
                  >
                    {msg.findIfsc}
                  </Button>
                  {helperFor("bankName") && (
                    <Typography id="settlement-bank-error" color="error" variant="body2">
                      {helperFor("bankName")}
                    </Typography>
                  )}
                  <TextField
                    data-testid="settlement-add-ifsc-field"
                    name="ifsc"
                    label="IFSC"
                    autoComplete="off"
                    value={ifsc}
                    disabled={busy}
                    onChange={(event) => {
                      clearStaleVerification();
                      setIfsc(event.target.value.trim().toUpperCase());
                      clearError("ifsc");
                    }}
                    inputProps={{ "data-testid": "settlement-add-ifsc", maxLength: 11 }}
                    error={errorFor("ifsc") || Boolean(ifscLookupError)}
                    helperText={
                      helperFor("ifsc", ifscLookupError) ??
                      (bank && `${bank.bank} · ${bank.branch}`)
                    }
                  />
                  {lookup.isFetching && (
                    <Typography data-testid="settlement-add-ifsc-loading" role="status">
                      Looking up IFSC…
                    </Typography>
                  )}
                  {lookup.isError && !ifscLookupError && (
                    <Button
                      testId="settlement-add-ifsc-retry"
                      onClick={() => void lookup.refetch()}
                    >
                      Retry IFSC lookup
                    </Button>
                  )}
                </Stack>
                <SensitiveInput
                  testId="settlement-add-account"
                  name="accountNumber"
                  label="Account number"
                  value={accountNumber}
                  disabled={busy}
                  onChange={(event) => {
                    clearStaleVerification();
                    setAccountNumber(event.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase());
                    clearError("accountNumber");
                  }}
                  inputProps={{ maxLength: 25 }}
                  error={errorFor("accountNumber")}
                  helperText={helperFor("accountNumber")}
                />
                <SensitiveInput
                  testId="settlement-add-confirm-account"
                  FormHelperTextProps={{
                    ...{ "data-testid": "settlement-add-confirm-error" },
                    "aria-live": undefined,
                  }}
                  name="confirm"
                  label="Confirm account number"
                  value={confirm}
                  disabled={busy}
                  onChange={(event) => {
                    setConfirm(event.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase());
                    clearError("confirm");
                  }}
                  onPaste={(event) => event.preventDefault()}
                  inputProps={{ maxLength: 25 }}
                  error={errorFor("confirm")}
                  helperText={helperFor("confirm")}
                />
                {mode === "manual" && (
                  <>
                    {holderInput}
                    <Stack spacing={0.5}>
                      <label htmlFor="settlement-slip">{msg.cheque}</label>
                      <input
                        data-testid="settlement-add-cheque"
                        id="settlement-slip"
                        name="slip"
                        type="file"
                        accept={slipTypes}
                        disabled={busy}
                        aria-invalid={errorFor("slip")}
                        aria-describedby="settlement-slip-help"
                        onChange={(event) => {
                          setSlip(event.target.files?.[0]);
                          clearError("slip");
                        }}
                      />
                      <Typography
                        id="settlement-slip-help"
                        variant="body2"
                        color={errorFor("slip") ? "error" : "text.secondary"}
                      >
                        {helperFor("slip", msg.slipHelp)}
                      </Typography>
                    </Stack>
                  </>
                )}
              </Box>
            ),
          },
          {
            label: "Review verification",
            content: quote && (
              <QuoteSummary
                quote={quote}
                fields={[
                  ["Bank", bank?.bank ?? ""],
                  ["IFSC", ifsc],
                  ["Account number", accountNumber],
                ]}
                showExpiry={false}
                note={feeUpdated ? "Fee updated" : undefined}
              />
            ),
          },
          {
            label: "Confirm account",
            content: (
              <>
                <Typography data-testid="settlement-add-review-name">
                  Name at bank: {verifiedName}
                </Typography>
                {invalid ? (
                  <Typography data-testid="settlement-add-expired" role="alert">
                    {msg.verificationExpired}
                  </Typography>
                ) : (
                  dismissed && holderInput
                )}
              </>
            ),
          },
        ]}
      />
      {activeStep === 0 && (
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          <Button testId="settlement-add-cancel" disabled={busy || validating} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            testId="settlement-add-next"
            variant="contained"
            disabled={busy || validating}
            onClick={() => void next()}
          >
            {mode === "manual" ? msg.continueTpin : "Next"}
          </Button>
        </Stack>
      )}
      {activeStep === 1 && !result && (
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          {!payment.uncertain && (
            <Button
              testId="settlement-add-review-back"
              disabled={busy || validating}
              onClick={back}
            >
              Back
            </Button>
          )}
          {!(payment.uncertain && expired) && (
            <Button
              testId="settlement-add-verify"
              variant="contained"
              disabled={busy || validating}
              onClick={() => void verify()}
            >
              {payment.uncertain ? "Retry with TPIN" : "Continue to TPIN"}
            </Button>
          )}
          {payment.uncertain && (
            <Typography>Check Today for this verification before verifying again.</Typography>
          )}
        </Stack>
      )}
      {activeStep === 1 && result && dismissed && (
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          {result.state !== "pending" && result.state !== "success" && (
            <Button testId="settlement-add-result-back" onClick={back}>
              Back
            </Button>
          )}
          <Button testId="settlement-add-view-result" onClick={() => setDismissed(false)}>
            View result
          </Button>
        </Stack>
      )}
      {activeStep > 0 && (activeStep !== 2 || dismissed) && (
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          <Button testId="settlement-add-verified-cancel" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          {activeStep === 2 &&
            (invalid ? (
              <Button
                testId="settlement-add-verify-again"
                variant="outlined"
                disabled={busy}
                onClick={back}
              >
                Verify again
              </Button>
            ) : (
              <Button
                testId="settlement-add-submit"
                variant="contained"
                disabled={busy}
                onClick={() => void confirmAdd()}
              >
                Confirm &amp; add
              </Button>
            ))}
        </Stack>
      )}
      {directory && (
        <BankDirectory
          onClose={() => setDirectory(false)}
          onSelect={(value) => {
            setIfsc(value);
            clearError("ifsc");
            clearError("bankName");
            setDirectory(false);
          }}
        />
      )}
      <Dialog
        testId="settlement-add-switch-dialog"
        open={Boolean(pendingMode)}
        aria-labelledby="settlement-add-switch-title"
        onClose={() => setPendingMode(undefined)}
      >
        <DialogTitle id="settlement-add-switch-title">{msg.switchMethodTitle}</DialogTitle>
        <DialogContent>
          <Typography>{msg.switchMethodMessage}</Typography>
        </DialogContent>
        <DialogActions>
          <Button testId="settlement-add-switch-cancel" onClick={() => setPendingMode(undefined)}>
            {msg.cancel}
          </Button>
          <Button
            testId="settlement-add-switch-confirm"
            variant="contained"
            onClick={() => pendingMode && applyMode(pendingMode)}
          >
            {msg.discardAndSwitch}
          </Button>
        </DialogActions>
      </Dialog>
      <TpinDialog
        testId="settlement-add-verify-tpin"
        open={manualPrompt}
        busy={manualResult.isLoading || uploading.isLoading}
        {...tpinError}
        onSubmit={(tpin) => void submitManual(tpin)}
        onCancel={() => {
          if (!submitting.current) setManualPrompt(false);
        }}
      />
      <Dialog
        testId="settlement-add-otp-dialog"
        open={Boolean(otp)}
        aria-labelledby="settlement-otp-title"
        onClose={resetOtp}
      >
        <DialogTitle id="settlement-otp-title">{msg.otpTitle}</DialogTitle>
        <DialogContent>
          <Stack gap={2} ref={otp ? formRef : undefined}>
            <Typography>
              {otp?.message} {otp?.mobileMasked}
            </Typography>
            {problem && (
              <Alert data-testid="settlement-add-otp-error" severity="error">
                {problem}
              </Alert>
            )}
            {otp?.otpSent && (
              <>
                <SensitiveInput
                  testId="settlement-add-otp"
                  autoFocus
                  name="code"
                  label={msg.otpCode}
                  value={code}
                  disabled={busy || !expires || otpBlocked || otpAttempts === 0}
                  inputProps={{ inputMode: "numeric", maxLength: 6, autoComplete: "one-time-code" }}
                  onChange={(event) => {
                    setCode(event.target.value.replace(/\D/g, ""));
                    clearError("code");
                  }}
                  error={errorFor("code")}
                  helperText={[
                    helperFor("code"),
                    otpAttempts !== undefined && msg.attempts(otpAttempts),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
                <Typography
                  data-testid="settlement-add-otp-sends"
                  variant="body2"
                  color="text.secondary"
                >
                  {msg.sendsLeft(otp.sendsLeft)}
                </Typography>
                {otpBlocked || otpAttempts === 0 ? (
                  <Alert data-testid="settlement-add-otp-exhausted" severity="warning">
                    {msg.otpAttemptsExhausted}
                  </Alert>
                ) : !expires && otp.sendsLeft === 0 ? (
                  <Alert data-testid="settlement-add-otp-exhausted" severity="warning">
                    {msg.otpExpiredNoResends}
                  </Alert>
                ) : !expires ? (
                  <Typography data-testid="settlement-add-otp-expired">{msg.otpExpired}</Typography>
                ) : otp.sendsLeft === 0 ? (
                  <Typography
                    data-testid="settlement-add-otp-last-send"
                    variant="body2"
                    color="text.secondary"
                  >
                    {msg.otpLastSend}
                  </Typography>
                ) : null}
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button testId="settlement-add-otp-cancel" disabled={busy} onClick={resetOtp}>
            {msg.cancel}
          </Button>
          <Button
            testId="settlement-add-otp-send"
            disabled={busy || otpBlocked || resend > 0 || (otp?.otpSent && otp.sendsLeft === 0)}
            onClick={() => void confirmAdd("send")}
          >
            {otp?.otpSent ? (resend ? msg.resendIn(resend) : msg.resend) : msg.sendOtp}
          </Button>
          {otp?.otpSent && (
            <Button
              testId="settlement-add-otp-verify"
              variant="contained"
              disabled={busy || !expires || otpBlocked || otpAttempts === 0}
              onClick={() => void confirmAdd("verify")}
            >
              {msg.verifyOtp}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      <TpinDialog
        testId="settlement-add-tpin"
        {...payment.dialogProps}
        amountLabel={quote && amountLabel(quote.total)}
      />
      {result && !dismissed && quote && (
        <PaymentResult
          result={result}
          kind="Verification"
          amount={quote.total}
          statusCheck={{
            failed: payment.isError,
            checking: payment.isFetching,
            onCheck: () => void payment.refetch(),
          }}
          onClose={verified ? onCancel : () => setDismissed(true)}
          actions={
            verified
              ? [
                  { label: "Confirm & add", onClick: () => void confirmAdd() },
                  { label: "Cancel", onClick: onCancel, variant: "text" },
                ]
              : [
                  ...(result.state === "failed" || result.state === "reversed"
                    ? [{ label: "Back", onClick: back }]
                    : []),
                  { label: "Close", onClick: () => setDismissed(true), variant: "text" },
                ]
          }
        >
          {verified && (
            <Stack gap={1} ref={formRef}>
              <Typography data-testid="settlement-add-verified-name">
                Name at bank: {verifiedName}
              </Typography>
              {holderInput}
            </Stack>
          )}
        </PaymentResult>
      )}
    </Stack>
  );
}
