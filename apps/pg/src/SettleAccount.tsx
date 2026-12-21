import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  useCreatePgSettlementMutation,
  useListPgAccountsQuery,
  useQuotePgSettlementMutation,
  type CreatePgSettlementApiResponse,
  type GetPgConfigApiResponse,
  type QuotePgSettlementApiResponse,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  isUnresolvedMoneyError,
  useLeaveGuard,
  useOutcomeSupport,
} from "@rd/platform";
import {
  Button,
  KeyValueList,
  Panel,
  ResultDialog,
  SearchSelect,
  Stack,
  TpinDialog,
  Typography,
} from "@rd/ui";
import { amountError, PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import { accountLabel, money, parsePaise, type Account } from "./pg";

const payoutFields = {
  accountId: "accountId",
  amount: "amount",
  expectedCharges: "amount",
} as const;

export function SettleAccount({ config }: { config: GetPgConfigApiResponse }) {
  const msg = usePgMessages();
  const support = useOutcomeSupport();
  const form = usePgForm<"accountId" | "amount">();
  const [account, setAccount] = useState<Account | null>(null);
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<QuotePgSettlementApiResponse>();
  const [confirming, setConfirming] = useState(false);
  const [pinError, setPinError] = useState<string>();
  const [unresolved, setUnresolved] = useState(false);
  const [result, setResult] = useState<CreatePgSettlementApiResponse>();
  const key = useRef<string>();
  const submitting = useRef(false);
  const query = useListPgAccountsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [getQuote, quoting] = useQuotePgSettlementMutation();
  const [settle, settling] = useCreatePgSettlementMutation();
  const busy = quoting.isLoading || settling.isLoading;
  const guard = useLeaveGuard(Boolean(account || amount || busy) && !result, {
    title: msg.leaveTitle,
    message: unresolved ? msg.unresolved : msg.leaveMessage,
    stayLabel: msg.stay,
    leaveLabel: msg.leave,
    blockSearch: true,
  });
  const accounts =
    query.currentData?.items.filter((item) => item.status === "active" && !!item.accountNumber) ??
    [];

  async function review() {
    const value = parsePaise(amount);
    if (
      !form.validate(() => ({
        accountId:
          account && accounts.some(({ id }) => id === account.id) ? undefined : msg.accountRequired,
        amount: amountError(amount, config.settlement, msg),
      })) ||
      !account ||
      value === undefined
    )
      return;
    try {
      setQuote(await getQuote({ body: { accountId: account.id, amount: value } }).unwrap());
      key.current = crypto.randomUUID();
    } catch (error) {
      form.fail(error, payoutFields);
    } finally {
      quoting.reset();
    }
  }

  async function confirm(tpin: string) {
    if (!quote || !key.current || submitting.current) return;
    submitting.current = true;
    setPinError(undefined);
    try {
      const response = await settle({
        "idempotency-key": key.current,
        body: {
          accountId: quote.accountId,
          amount: quote.amount,
          expectedCharges: quote.totalCharges,
          tpin,
        },
      }).unwrap();
      setConfirming(false);
      setUnresolved(false);
      setQuote(undefined);
      setAccount(null);
      setAmount("");
      setResult(response);
    } catch (error) {
      const fields = extractFieldErrors(error);
      const code = (error as { data?: { code?: string } }).data?.code;
      if (fields?.tpin || code === "TPIN_INVALID") {
        setPinError(fields?.tpin ?? describeApiError(error).message);
        return;
      }
      setConfirming(false);
      if (unresolved || isUnresolvedMoneyError(error) || code === "REQUEST_IN_PROGRESS") {
        setUnresolved(true);
        form.setProblem({ message: msg.unresolved, pending: true });
      } else {
        if (fields) setQuote(undefined);
        form.fail(error, payoutFields);
      }
    } finally {
      submitting.current = false;
      settling.reset();
    }
  }

  return (
    <Panel testId="pg-settlement" title={msg.settleAccount}>
      <Stack spacing={2}>
        {quote ? (
          <>
            <KeyValueList
              rows={[
                { label: msg.bankAccount, value: account && accountLabel(account) },
                { label: msg.amount, value: money(quote.amount) },
                { label: msg.serviceFee, value: money(quote.serviceFee) },
                { label: msg.gst, value: money(quote.gst) },
                { label: msg.charges, value: money(quote.totalCharges) },
                { label: msg.walletDebit, value: money(quote.debitAmount) },
              ]}
            />
            <Stack direction="row" gap={1}>
              {!unresolved && (
                <Button
                  testId="pg-settlement-edit"
                  disabled={busy}
                  onClick={() => setQuote(undefined)}
                >
                  {msg.edit}
                </Button>
              )}
              <Button
                testId="pg-settlement-confirm"
                variant="contained"
                disabled={busy}
                onClick={() => {
                  setPinError(undefined);
                  setConfirming(true);
                }}
              >
                {unresolved ? msg.retry : msg.settleAccount}
              </Button>
            </Stack>
          </>
        ) : query.isError ? (
          <PgLoad retry={() => void query.refetch()} />
        ) : !query.currentData ? (
          <PgLoad />
        ) : !accounts.length ? (
          <>
            <Typography data-testid="pg-settlement-empty">{msg.noAccounts}</Typography>
            <Button testId="pg-settlement-add-account" component={Link} to="/pg?tab=accounts">
              {msg.addAccount}
            </Button>
          </>
        ) : (
          <Stack
            data-testid="pg-settlement-form"
            component="form"
            autoComplete="off"
            noValidate
            ref={form.formRef}
            spacing={2}
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void review();
            }}
          >
            <SearchSelect
              name="accountId"
              testId="pg-settlement-account"
              label={msg.bankAccount}
              disabled={busy}
              value={account}
              options={accounts}
              getOptionKey={({ id }) => id}
              getOptionLabel={accountLabel}
              error={form.errorFor("accountId")}
              helperText={form.helperFor("accountId")}
              onChange={(value) => {
                if (!busy) {
                  setAccount(value);
                  form.clearError("accountId");
                }
              }}
            />
            <PgField
              name="amount"
              label={msg.amount}
              value={amount}
              disabled={busy}
              inputProps={{ "data-testid": "pg-settlement-amount", inputMode: "decimal" }}
              feedback={form.helperFor("amount")}
              helperText={msg.amountRange(
                money(config.settlement.minAmount),
                money(config.settlement.maxAmount),
              )}
              onChange={(event) => {
                setAmount(event.target.value);
                form.clearError("amount");
              }}
            />
            <Button testId="pg-settlement-review" type="submit" variant="contained" disabled={busy}>
              {msg.review}
            </Button>
          </Stack>
        )}
        {confirming && (
          <TpinDialog
            testId="pg-settlement-tpin"
            open
            busy={settling.isLoading}
            title={msg.tpin}
            error={pinError}
            onCancel={() => setConfirming(false)}
            onSubmit={(tpin) => void confirm(tpin)}
          />
        )}
        {result && (
          <ResultDialog
            testId="pg-settlement-outcome"
            open
            status="success"
            title={msg.settleAccount}
            message={result.message}
            amount={result.amount}
            support={support(result.createdAt)}
            onClose={() => setResult(undefined)}
            actions={[{ label: msg.close, onClick: () => setResult(undefined) }]}
          >
            <KeyValueList
              rows={[
                { label: msg.bankAccount, value: result.accountNumber ?? result.holderName ?? "" },
                { label: msg.charges, value: money(result.totalCharges) },
                { label: msg.walletDebit, value: money(result.debitAmount) },
              ]}
            />
          </ResultDialog>
        )}
        <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
        {guard}
      </Stack>
    </Panel>
  );
}
