import { useState } from "react";
import {
  useConfirmPgImpsBeneficiaryMutation,
  useListPgImpsBanksQuery,
  useQuotePgImpsPennyDropMutation,
  useVerifyPgImpsBeneficiaryMutation,
  type QuotePgImpsPennyDropApiResponse,
  type VerifyPgImpsBeneficiaryApiResponse,
} from "@rd/api-client";
import { extractFieldErrors } from "@rd/platform";
import { Button, KeyValueList, SearchSelect, Stack, useToast } from "@rd/ui";
import { PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "../PgForm";
import { MoneyConfirm, TransferForm } from "../TransferForm";
import { money } from "../pg";
import { beneficiaryFields, validNickname, type Beneficiary, type SenderKey } from "./types";

export function BeneficiaryForm({
  sender,
  onBack,
  onAdded,
  onFeePosted,
}: {
  sender: SenderKey;
  onBack: () => void;
  onAdded: (beneficiary: Beneficiary) => void;
  onFeePosted: () => void;
}) {
  const msg = usePgMessages();
  const form = usePgForm<"bankName" | "accountNumber" | "ifsc" | "nickname">();
  const { notify } = useToast();
  const banks = useListPgImpsBanksQuery();
  const [bankName, setBank] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [accountNumber, setAccount] = useState("");
  const [nickname, setNickname] = useState("");
  const [quote, setQuote] = useState<QuotePgImpsPennyDropApiResponse>();
  const [preview, setPreview] = useState<VerifyPgImpsBeneficiaryApiResponse>();
  const [getQuote, quoting] = useQuotePgImpsPennyDropMutation();
  const [verify] = useVerifyPgImpsBeneficiaryMutation();
  const [confirm, confirming] = useConfirmPgImpsBeneficiaryMutation();
  const options = new Map<string, { bankName: string; ifsc: string }>();
  for (const item of banks.currentData?.items ?? []) {
    if (!options.has(item.bankName)) options.set(item.bankName, item);
  }
  const bank = options.get(bankName);

  async function review() {
    if (
      !form.validate(() => ({
        bankName: bank ? undefined : msg.chooseBank,
        accountNumber: /^[A-Za-z0-9]{6,40}$/.test(accountNumber.trim())
          ? undefined
          : msg.accountNumberInvalid,
        ifsc: /^[A-Z]{4}[A-Z0-9]{7}$/.test(ifsc) ? undefined : msg.ifscInvalid,
        nickname: validNickname(nickname) ? undefined : msg.nicknameInvalid,
      }))
    )
      return;
    try {
      setQuote(await getQuote({ body: sender }).unwrap());
    } catch (error) {
      form.fail(error, beneficiaryFields);
    } finally {
      quoting.reset();
    }
  }

  async function add(verificationId: string) {
    try {
      const result = await confirm({ body: { ...sender, verificationId } }).unwrap();
      if (result.message) notify({ message: result.message });
      onAdded(result);
    } catch (error) {
      if (extractFieldErrors(error)?.verificationId) {
        setPreview(undefined);
        setQuote(undefined);
      }
      form.fail(error, beneficiaryFields);
    } finally {
      confirming.reset();
    }
  }

  if (preview)
    return (
      <Stack spacing={2}>
        <KeyValueList
          rows={[
            { label: msg.verifiedName, value: preview.holderName },
            { label: msg.bank, value: preview.bankName },
            { label: msg.accountNumber, value: preview.accountNumber },
            { label: msg.ifsc, value: preview.ifsc },
          ]}
        />
        <Stack direction="row" gap={1}>
          <Button
            testId="pg-imps-beneficiary-preview-back"
            disabled={confirming.isLoading}
            onClick={onBack}
          >
            {msg.back}
          </Button>
          <Button
            testId="pg-imps-beneficiary-confirm"
            disabled={confirming.isLoading}
            variant="contained"
            onClick={() => void add(preview.verificationId)}
          >
            {msg.confirmBeneficiary}
          </Button>
        </Stack>
        <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
      </Stack>
    );

  if (quote)
    return (
      <>
        <MoneyConfirm
          label={msg.verifyFee}
          onBack={() => setQuote(undefined)}
          onError={(error) => {
            if (extractFieldErrors(error)) setQuote(undefined);
            form.fail(error, beneficiaryFields);
          }}
          onConfirm={async (tpin, key) => {
            const result = await verify({
              "idempotency-key": key,
              body: {
                ...sender,
                bankName,
                ifsc,
                accountNumber: accountNumber.trim(),
                nickname: nickname.trim(),
                expectedCharges: quote.totalCharges,
                tpin,
              },
            }).unwrap();
            if (result.message) notify({ message: result.message });
            setPreview(result);
            onFeePosted();
          }}
        >
          <KeyValueList
            rows={[
              { label: msg.bank, value: bankName },
              { label: msg.accountNumber, value: accountNumber },
              { label: msg.serviceFee, value: money(quote.fee) },
              { label: msg.gst, value: money(quote.gst) },
              { label: msg.charges, value: money(quote.totalCharges) },
            ]}
          />
        </MoneyConfirm>
        <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
      </>
    );

  const busy = quoting.isLoading;
  return (
    <TransferForm form={form} busy={busy} onSubmit={() => void review()}>
      {banks.isError ? (
        <PgLoad retry={() => void banks.refetch()} />
      ) : !banks.currentData ? (
        <PgLoad />
      ) : (
        <SearchSelect
          name="bankName"
          testId="pg-imps-beneficiary-bank"
          label={msg.bank}
          disabled={busy}
          options={[...options.values()]}
          value={bank ?? null}
          getOptionKey={(item) => item.ifsc}
          getOptionLabel={(item) => item.bankName}
          error={form.errorFor("bankName")}
          helperText={form.helperFor("bankName")}
          onChange={(item) => {
            if (busy) return;
            setBank(item?.bankName ?? "");
            setIfsc(item?.ifsc ?? "");
            form.clearError("bankName");
            form.clearError("ifsc");
          }}
        />
      )}
      <PgField
        inputProps={{ "data-testid": "pg-imps-beneficiary-account" }}
        name="accountNumber"
        label={msg.accountNumber}
        value={accountNumber}
        disabled={busy}
        feedback={form.helperFor("accountNumber")}
        onChange={(event) => {
          setAccount(event.target.value);
          form.clearError("accountNumber");
        }}
      />
      <PgField
        inputProps={{ "data-testid": "pg-imps-beneficiary-ifsc" }}
        name="ifsc"
        label={msg.ifsc}
        value={ifsc}
        disabled={busy}
        feedback={form.helperFor("ifsc")}
        onChange={(event) => {
          setIfsc(event.target.value.toUpperCase());
          form.clearError("ifsc");
        }}
      />
      <PgField
        inputProps={{ "data-testid": "pg-imps-beneficiary-nickname" }}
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
      <Stack direction="row" gap={1}>
        <Button testId="pg-imps-beneficiary-back" disabled={busy} onClick={onBack}>
          {msg.back}
        </Button>
        <Button
          testId="pg-imps-beneficiary-review"
          disabled={busy || !banks.currentData}
          variant="contained"
          type="submit"
        >
          {msg.review}
        </Button>
      </Stack>
    </TransferForm>
  );
}
