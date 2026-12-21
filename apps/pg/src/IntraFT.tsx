import { useState } from "react";
import {
  useCreatePgIntraTransferMutation,
  useGetPgWalletQuery,
  useLookupPgIntraRecipientMutation,
  useQuotePgIntraTransferMutation,
  type CreatePgIntraTransferApiResponse,
  type GetPgTransferConfigApiResponse,
  type LookupPgIntraRecipientApiResponse,
  type QuotePgIntraTransferApiResponse,
} from "@rd/api-client";
import { extractFieldErrors, useSession } from "@rd/platform";
import { Button, KeyValueList, Panel, Stack } from "@rd/ui";
import { PgField, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import {
  MoneyConfirm,
  TransferAmount,
  TransferBalance,
  TransferForm,
  TransferResult,
  transferAmountError,
  useTransferGuard,
} from "./TransferForm";
import { money, parsePaise, validMobile } from "./pg";

const quoteFields = {
  recipientId: "mobile",
  amount: "amount",
  customBasisPoints: "customBasisPoints",
  expectedFinalAmount: "amount",
} as const;

export function IntraFT({ config }: { config: GetPgTransferConfigApiResponse["intra"] }) {
  const msg = usePgMessages();
  const session = useSession();
  const form = usePgForm<"mobile" | "amount" | "customBasisPoints">();
  const [mobile, setMobile] = useState("");
  const [recipient, setRecipient] = useState<LookupPgIntraRecipientApiResponse>();
  const [amount, setAmount] = useState("");
  const [charge, setCharge] = useState("");
  const [result, setResult] = useState<CreatePgIntraTransferApiResponse>();
  const [quote, setQuote] = useState<QuotePgIntraTransferApiResponse>();
  const [lookup, looking] = useLookupPgIntraRecipientMutation();
  const [getQuote, quoting] = useQuotePgIntraTransferMutation();
  const [submit] = useCreatePgIntraTransferMutation();
  const wallet = useGetPgWalletQuery(undefined, { refetchOnMountOrArgChange: true });
  const busy = looking.isLoading || quoting.isLoading;
  const guard = useTransferGuard(Boolean(mobile || amount || busy));

  async function find() {
    const self = session.status === "active" ? session.agent : undefined;
    if (
      !form.validate(() => ({
        mobile: !validMobile(mobile)
          ? msg.mobileInvalid
          : mobile === self?.mobile
            ? msg.selfTransfer
            : undefined,
      }))
    )
      return;
    try {
      const found = await lookup({ body: { mobile } }).unwrap();
      if (found.id === self?.id) form.setFieldError("mobile", msg.selfTransfer);
      else setRecipient(found);
    } catch (error) {
      form.fail(error, { mobile: "mobile", recipientId: "mobile" });
    } finally {
      looking.reset();
    }
  }

  async function review() {
    const paise = parsePaise(amount);
    const basisPoints = charge === "" ? 0 : parsePaise(charge);
    if (
      !form.validate(() => ({
        amount: transferAmountError(amount, config, msg),
        customBasisPoints:
          basisPoints === undefined || basisPoints > 10_000 ? msg.percentError : undefined,
      })) ||
      !recipient ||
      paise === undefined ||
      basisPoints === undefined
    )
      return;
    try {
      setQuote(
        await getQuote({
          body: { recipientId: recipient.id, amount: paise, customBasisPoints: basisPoints },
        }).unwrap(),
      );
    } catch (error) {
      if (extractFieldErrors(error)?.recipientId) setRecipient(undefined);
      form.fail(error, quoteFields);
    } finally {
      quoting.reset();
    }
  }

  return (
    <Panel testId="pg-intra" title={msg.intra}>
      <Stack spacing={2}>
        <TransferBalance
          label={msg.wallet}
          amount={wallet.isError ? undefined : wallet.currentData?.balance}
          onRefresh={() => void wallet.refetch()}
          refreshing={wallet.isFetching}
        />
        {recipient && (
          <KeyValueList
            rows={[
              { label: msg.recipientMobile, value: `${recipient.name} · ${recipient.mobile}` },
              { label: msg.zone, value: recipient.zone },
            ]}
          />
        )}
        {quote ? (
          <>
            <MoneyConfirm
              label={msg.transfer}
              onBack={() => setQuote(undefined)}
              onError={(error) => {
                const fields = extractFieldErrors(error);
                if (fields) setQuote(undefined);
                if (fields?.recipientId) setRecipient(undefined);
                form.fail(error, quoteFields);
              }}
              onConfirm={async (tpin, key) => {
                const result = await submit({
                  "idempotency-key": key,
                  body: {
                    tpin,
                    recipientId: quote.recipientId,
                    amount: quote.amount,
                    customBasisPoints: quote.customBasisPoints,
                    expectedFinalAmount: quote.finalAmount,
                  },
                }).unwrap();
                setResult(result);
                setQuote(undefined);
                setRecipient(undefined);
                setMobile("");
                setAmount("");
                setCharge("");
                void wallet.refetch();
              }}
            >
              <KeyValueList
                rows={[
                  { label: msg.amount, value: money(quote.amount) },
                  { label: msg.fixedCharge, value: money(quote.fixedCharge) },
                  { label: msg.customCharge, value: money(quote.customCharge) },
                  { label: msg.finalAmount, value: money(quote.finalAmount) },
                ]}
              />
            </MoneyConfirm>
            <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
          </>
        ) : (
          <TransferForm
            form={form}
            busy={busy}
            onSubmit={() => void (recipient ? review() : find())}
          >
            {recipient ? (
              <>
                <TransferAmount
                  value={amount}
                  disabled={busy}
                  range={config}
                  feedback={form.helperFor("amount")}
                  onChange={(value) => {
                    setAmount(value);
                    form.clearError("amount");
                  }}
                />
                <KeyValueList
                  rows={[{ label: msg.fixedCharge, value: `${config.fixedBasisPoints / 100}%` }]}
                />
                <PgField
                  name="customBasisPoints"
                  label={msg.customPercent}
                  value={charge}
                  disabled={busy}
                  inputProps={{ "data-testid": "pg-intra-charge", inputMode: "decimal" }}
                  feedback={form.helperFor("customBasisPoints")}
                  onChange={(event) => {
                    setCharge(event.target.value);
                    form.clearError("customBasisPoints");
                  }}
                />
                <Button
                  testId="pg-intra-back"
                  disabled={busy}
                  onClick={() => {
                    setRecipient(undefined);
                    form.clearAll();
                  }}
                >
                  {msg.back}
                </Button>
              </>
            ) : (
              <PgField
                name="mobile"
                label={msg.recipientMobile}
                value={mobile}
                disabled={busy}
                inputProps={{ "data-testid": "pg-intra-mobile", inputMode: "tel", maxLength: 10 }}
                feedback={form.helperFor("mobile")}
                onChange={(event) => {
                  setMobile(event.target.value);
                  form.clearError("mobile");
                }}
              />
            )}
            <Button testId="pg-intra-submit" variant="contained" type="submit" disabled={busy}>
              {recipient ? msg.review : msg.findRecipient}
            </Button>
          </TransferForm>
        )}
        {result && (
          <TransferResult
            result={result}
            amount={result.finalAmount}
            onClose={() => setResult(undefined)}
          />
        )}
        {guard}
      </Stack>
    </Panel>
  );
}
