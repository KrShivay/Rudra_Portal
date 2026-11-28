import { useEffect, useRef, useState } from "react";
import { TextField } from "@mui/material";
import {
  useAddSettlementAccountMutation,
  useLookupSettlementIfscQuery,
  useQuoteSettlementMutation,
  type QuoteSettlementApiResponse,
} from "@rd/api-client";
import { Box, Button, Stack, StepperForm, TpinDialog, Typography } from "@rd/ui";
import { PaymentResult, useSettlementPayment } from "./Payment";
import { QuoteSummary, RefreshQuote } from "./QuoteSummary";
import { amountLabel, errorCode, formColumns, type Account } from "./settlement";

const ifscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const verificationExpired =
  "Account verification is invalid or has expired. Verify again, then confirm and add the account within 30 minutes.";

export function AddAccount({
  onCancel,
  onAdded,
  onBusyChange,
}: {
  onCancel: () => void;
  onAdded: (account: Account) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [ifsc, setIfsc] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirm, setConfirm] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [quote, setQuote] = useState<QuoteSettlementApiResponse>();
  const [dismissed, setDismissed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [validating, setValidating] = useState(false);
  const advancing = useRef(false);
  const lookup = useLookupSettlementIfscQuery({ ifsc }, { skip: !ifscPattern.test(ifsc) });
  const [getQuote, pricing] = useQuoteSettlementMutation();
  const [add, addition] = useAddSettlementAccountMutation();
  const payment = useSettlementPayment(quote);
  const { remaining, expired } = payment;

  const busy =
    pricing.isLoading || payment.pending || payment.dialogProps.open || addition.isLoading;
  const bank = lookup.currentData;
  const { result } = payment;
  const receipt = result?.state === "success" ? result.settlementReceipt : undefined;
  const verifiedName = receipt?.verifiedName;
  const verificationRef = receipt?.verificationRef;
  const verified = Boolean(verifiedName && verificationRef);
  const activeStep = verified ? 2 : step;
  const ifscError = !ifscPattern.test(ifsc)
    ? "Enter a valid 11-character IFSC."
    : errorCode(lookup.error) === "NOT_FOUND"
      ? "This IFSC was not found."
      : undefined;
  const accountError = !/^\d{9,18}$/.test(accountNumber) ? "Enter 9 to 18 digits." : undefined;
  const confirmError = confirm !== accountNumber ? "The account numbers do not match." : undefined;

  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  function back() {
    setQuote(undefined);
    setInvalid(false);
    setDismissed(false);
    setAttempted(false);
    payment.reset();
    setStep(0);
  }

  async function requestQuote() {
    const { data } = await getQuote({ body: { kind: "verify" } });
    if (!data) return false;
    payment.reset();
    setQuote(data);
    return true;
  }

  async function next() {
    if (busy || advancing.current) return;
    setAttempted(true);
    if (!bank || ifscError || accountError || confirmError) return;
    advancing.current = true;
    setValidating(true);
    try {
      if (await requestQuote()) setStep(1);
    } finally {
      advancing.current = false;
      setValidating(false);
    }
  }

  function verify() {
    if (!quote || expired || Date.parse(quote.expiresAt) <= Date.now()) return;
    payment.start({
      service: "settlement",
      amount: quote.total,
      details: { kind: "verify", account: { accountNumber, ifsc } },
    });
  }

  async function confirmAdd() {
    if (!verificationRef || addition.isLoading || invalid) return;
    setDismissed(true);
    const response = await add({ body: { accountNumber, ifsc, verificationRef } });
    if (response.data) onAdded(response.data);
    else if (errorCode(response.error) === "VERIFICATION_INVALID") setInvalid(true);
  }

  return (
    <Stack spacing={2}>
      <StepperForm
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
                  <TextField
                    label="IFSC"
                    autoComplete="off"
                    value={ifsc}
                    disabled={busy}
                    onChange={(event) => setIfsc(event.target.value.trim().toUpperCase())}
                    inputProps={{ maxLength: 11 }}
                    error={Boolean(attempted && ifscError)}
                    helperText={
                      attempted && ifscError ? ifscError : bank && `${bank.bank} · ${bank.branch}`
                    }
                  />
                  {lookup.isFetching && <Typography role="status">Looking up IFSC…</Typography>}
                  {lookup.isError && !ifscError && (
                    <Button onClick={() => void lookup.refetch()}>Retry IFSC lookup</Button>
                  )}
                </Stack>
                <TextField
                  label="Account number"
                  autoComplete="off"
                  value={accountNumber}
                  disabled={busy}
                  onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, ""))}
                  inputProps={{ inputMode: "numeric", maxLength: 18 }}
                  error={Boolean(attempted && accountError)}
                  helperText={attempted && accountError}
                />
                <TextField
                  label="Confirm account number"
                  autoComplete="off"
                  value={confirm}
                  disabled={busy}
                  onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ""))}
                  onPaste={(event) => event.preventDefault()}
                  inputProps={{ inputMode: "numeric", maxLength: 18 }}
                  error={Boolean(attempted && confirmError)}
                  helperText={attempted && confirmError}
                />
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
                remaining={result ? undefined : remaining}
              />
            ),
          },
          {
            label: "Confirm account",
            content: (
              <>
                <Typography>Name at bank: {verifiedName}</Typography>
                {invalid && <Typography role="alert">{verificationExpired}</Typography>}
              </>
            ),
          },
        ]}
      />
      {activeStep === 0 && (
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          <Button disabled={busy || validating} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="contained" disabled={busy || validating} onClick={() => void next()}>
            Next
          </Button>
        </Stack>
      )}
      {activeStep === 1 && !result && expired && !payment.uncertain && (
        <RefreshQuote busy={busy} onBack={back} onRefresh={() => void requestQuote()} />
      )}
      {activeStep === 1 && !result && (!expired || payment.uncertain) && (
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          {!payment.uncertain && (
            <Button disabled={busy} onClick={back}>
              Back
            </Button>
          )}
          {!expired && (
            <Button variant="contained" disabled={busy} onClick={verify}>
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
            <Button onClick={back}>Back</Button>
          )}
          <Button onClick={() => setDismissed(false)}>View result</Button>
        </Stack>
      )}
      {activeStep > 0 && (activeStep !== 2 || dismissed) && (
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          <Button disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          {activeStep === 2 &&
            (invalid ? (
              <Button variant="outlined" disabled={busy} onClick={back}>
                Verify again
              </Button>
            ) : (
              <Button variant="contained" disabled={busy} onClick={() => void confirmAdd()}>
                Confirm &amp; add
              </Button>
            ))}
        </Stack>
      )}
      <TpinDialog {...payment.dialogProps} amountLabel={quote && amountLabel(quote.total)} />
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
          {verified && <Typography>Name at bank: {verifiedName}</Typography>}
        </PaymentResult>
      )}
    </Stack>
  );
}
