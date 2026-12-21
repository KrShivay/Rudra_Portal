import { useState } from "react";
import { MenuItem } from "@mui/material";
import {
  useCreatePgImpsTransferMutation,
  useQuotePgImpsTransferMutation,
  type CreatePgImpsTransferApiResponse,
  type GetPgTransferConfigApiResponse,
  type QuotePgImpsTransferApiResponse,
} from "@rd/api-client";
import { extractFieldErrors } from "@rd/platform";
import { Button, KeyValueList, Stack } from "@rd/ui";
import { PgField, PgProblem, usePgForm, usePgMessages } from "../PgForm";
import { MoneyConfirm, TransferAmount, TransferForm, transferAmountError } from "../TransferForm";
import { money, parsePaise } from "../pg";
import { ImpsOtp } from "./ImpsOtp";
import { validNickname, type Beneficiary, type SenderKey } from "./types";

const fields = {
  amount: "amount",
  nickname: "nickname",
  expectedCharges: "amount",
  isMerchantOtp: "isMerchantOtp",
} as const;

export function ImpsTransfer({
  sender,
  beneficiary,
  config,
  remaining,
  onBack,
  onReceipt,
}: {
  sender: SenderKey;
  beneficiary: Beneficiary;
  config: GetPgTransferConfigApiResponse["imps"];
  remaining: number;
  onBack: () => void;
  onReceipt: (receipt: CreatePgImpsTransferApiResponse) => void;
}) {
  const msg = usePgMessages();
  const form = usePgForm<"amount" | "nickname" | "isMerchantOtp">();
  const [amount, setAmount] = useState("");
  const [nickname, setNickname] = useState(beneficiary.nickname);
  const [merchant, setMerchant] = useState(false);
  const [quote, setQuote] = useState<QuotePgImpsTransferApiResponse>();
  const [proofError, setProofError] = useState<string>();
  const [otpRef, setOtpRef] = useState<string>();
  const [getQuote, quoting] = useQuotePgImpsTransferMutation();
  const [submit] = useCreatePgImpsTransferMutation();
  const recipient = { ...sender, beneficiaryId: beneficiary.id };

  function edit() {
    setOtpRef(undefined);
    setProofError(undefined);
    setQuote(undefined);
  }

  async function review() {
    const value = parsePaise(amount);
    if (
      !form.validate(() => ({
        amount: transferAmountError(amount, config, msg, remaining),
        nickname: validNickname(nickname) ? undefined : msg.nicknameInvalid,
      })) ||
      value === undefined
    )
      return;
    try {
      setQuote(await getQuote({ body: { ...recipient, amount: value } }).unwrap());
    } catch (error) {
      form.fail(error, fields);
    } finally {
      quoting.reset();
    }
  }

  if (quote) {
    const intent = {
      ...recipient,
      amount: quote.amount,
      nickname: nickname.trim(),
      expectedCharges: quote.totalCharges,
      isMerchantOtp: merchant,
    };
    return (
      <Stack spacing={2}>
        <KeyValueList
          rows={[
            { label: msg.verifiedName, value: beneficiary.holderName },
            { label: msg.amount, value: money(quote.amount) },
            { label: msg.serviceFee, value: money(quote.fee) },
            { label: msg.gst, value: money(quote.gst) },
            { label: msg.charges, value: money(quote.totalCharges) },
            { label: msg.totalDebit, value: money(quote.debitAmount) },
            { label: msg.otpAudience, value: merchant ? msg.merchantOtp : msg.senderOtp },
          ]}
        />
        {otpRef ? (
          <MoneyConfirm
            label={msg.transfer}
            onBack={edit}
            onError={(error) => {
              const errors = extractFieldErrors(error);
              if (errors?.otpRef) {
                setProofError(errors.otpRef);
                setOtpRef(undefined);
                return;
              }
              if (errors) edit();
              form.fail(error, fields);
            }}
            onConfirm={async (tpin, key) => {
              onReceipt(
                await submit({
                  "idempotency-key": key,
                  body: { ...intent, otpRef, tpin },
                }).unwrap(),
              );
            }}
          />
        ) : (
          <ImpsOtp
            body={{ ...intent, purpose: "transfer" }}
            onVerified={setOtpRef}
            onBack={edit}
            proofError={proofError}
            onSendError={(error) => {
              const errors = extractFieldErrors(error);
              if (!errors || !Object.keys(fields).some((name) => errors[name])) return false;
              edit();
              form.fail(error, fields);
              return true;
            }}
          />
        )}
        <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
      </Stack>
    );
  }

  const busy = quoting.isLoading;
  return (
    <TransferForm form={form} busy={busy} onSubmit={() => void review()}>
      <KeyValueList
        rows={[
          { label: msg.verifiedName, value: beneficiary.holderName },
          { label: msg.dailyRemaining, value: money(remaining) },
        ]}
      />
      <PgField
        inputProps={{ "data-testid": "pg-imps-nickname" }}
        name="nickname"
        label={msg.nickname}
        value={nickname}
        disabled={busy}
        feedback={form.helperFor("nickname")}
        onChange={(event) => {
          setNickname(event.target.value);
          form.clearError("nickname");
        }}
      />
      <TransferAmount
        value={amount}
        range={config}
        disabled={busy}
        feedback={form.helperFor("amount")}
        onChange={(value) => {
          setAmount(value);
          form.clearError("amount");
        }}
      />
      <PgField
        testId="pg-imps-otp-audience"
        select
        name="isMerchantOtp"
        label={msg.otpAudience}
        value={merchant ? "merchant" : "sender"}
        disabled={busy}
        feedback={form.helperFor("isMerchantOtp")}
        onChange={(event) => {
          setMerchant(event.target.value === "merchant");
          form.clearError("isMerchantOtp");
        }}
      >
        <MenuItem data-testid="pg-imps-otp-sender" value="sender">
          {msg.senderOtp}
        </MenuItem>
        <MenuItem data-testid="pg-imps-otp-merchant" value="merchant">
          {msg.merchantOtp}
        </MenuItem>
      </PgField>
      <Stack direction="row" gap={1}>
        <Button testId="pg-imps-back" disabled={busy} onClick={onBack}>
          {msg.back}
        </Button>
        <Button testId="pg-imps-review" variant="contained" type="submit" disabled={busy}>
          {msg.review}
        </Button>
      </Stack>
    </TransferForm>
  );
}
