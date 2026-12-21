import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  api,
  useCreatePgTopUpMutation,
  useGetPgTopUpQuery,
  type GetPgTopUpApiResponse,
  type GetPgTransferConfigApiResponse,
} from "@rd/api-client";
import { extractFieldErrors } from "@rd/platform";
import { Alert, Button, KeyValueList, Panel, Stack } from "@rd/ui";
import { PgLoad, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import {
  MoneyConfirm,
  TransferAmount,
  TransferForm,
  transferAmountError,
  useRefreshPgWallet,
  useTransferGuard,
} from "./TransferForm";
import { hostedUrl, localPgReturn, money, parsePaise } from "./pg";

export function AddFunds({ config }: { config: GetPgTransferConfigApiResponse["topUp"] }) {
  const msg = usePgMessages();
  const form = usePgForm<"amount">();
  const { setProblem } = form;
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState<number>();
  const [redirectFailed, setRedirectFailed] = useState(false);
  const [result, setResult] = useState<GetPgTopUpApiResponse>();
  const [create] = useCreatePgTopUpMutation();
  const guard = useTransferGuard(!result && Boolean(amount));
  const navigate = useNavigate();

  useEffect(() => {
    if (!result || redirectFailed) return;
    if (!result.redirectUrl) {
      navigate(`/pg/return?topUpId=${encodeURIComponent(result.id)}`, { replace: true });
      return;
    }
    try {
      const url = hostedUrl(result.redirectUrl);
      const local = localPgReturn(url);
      if (local) navigate(local, { replace: true });
      else window.location.assign(url);
    } catch {
      setRedirectFailed(true);
      setProblem({ message: msg.invalidRedirect });
    }
  }, [result, redirectFailed, navigate, setProblem, msg.invalidRedirect]);

  return (
    <Panel testId="pg-top-up" title={msg.topUp}>
      {result ? (
        redirectFailed ? (
          <>
            <Button
              testId="pg-top-up-view-status"
              component={Link}
              to={`/pg/return?topUpId=${encodeURIComponent(result.id)}`}
            >
              {msg.topUpStatus}
            </Button>
            <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
          </>
        ) : (
          <PgLoad />
        )
      ) : review !== undefined ? (
        <>
          <MoneyConfirm
            label={msg.topUp}
            onBack={() => setReview(undefined)}
            onError={(error) => {
              if (extractFieldErrors(error)?.amount) setReview(undefined);
              form.fail(error, { amount: "amount" });
            }}
            onConfirm={async (tpin, key) => {
              setResult(
                await create({ "idempotency-key": key, body: { amount: review, tpin } }).unwrap(),
              );
              setReview(undefined);
            }}
          >
            <KeyValueList rows={[{ label: msg.amount, value: money(review) }]} />
          </MoneyConfirm>
          <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
        </>
      ) : (
        <TransferForm
          form={form}
          onSubmit={() => {
            if (form.validate(() => ({ amount: transferAmountError(amount, config, msg) })))
              setReview(parsePaise(amount));
          }}
        >
          <TransferAmount
            value={amount}
            range={config}
            feedback={form.helperFor("amount")}
            onChange={(value) => {
              setAmount(value);
              form.clearError("amount");
            }}
          />
          <Button testId="pg-top-up-review" variant="contained" type="submit">
            {msg.reviewDetails}
          </Button>
        </TransferForm>
      )}
      {guard}
    </Panel>
  );
}

function TopUpDetails({ item }: { item: GetPgTopUpApiResponse }) {
  const msg = usePgMessages();
  const severity =
    item.status === "success" ? "success" : item.status === "pending" ? "info" : "error";
  return (
    <Stack spacing={2}>
      <Alert data-testid="pg-top-up-outcome" severity={severity} role="status">
        {item.message ?? msg[item.status]}
      </Alert>
      <KeyValueList
        rows={[
          { label: msg.topUpId, value: item.id },
          { label: msg.amount, value: money(item.amount) },
        ]}
      />
    </Stack>
  );
}

export function TopUpReturn({ id }: { id: string }) {
  const msg = usePgMessages();
  const { currentData } = api.endpoints.getPgTopUp.useQueryState({ id });
  const query = useGetPgTopUpQuery(
    { id },
    {
      pollingInterval: currentData?.status === "pending" ? 2500 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const refresh = useRefreshPgWallet();
  const status = query.currentData?.status;
  useEffect(() => {
    if (status === "success") refresh();
  }, [status, refresh]);

  return (
    <Panel testId="pg-top-up-status" title={msg.topUpStatus}>
      <Stack spacing={2}>
        {query.isError ? (
          <PgLoad retry={() => void query.refetch()} />
        ) : query.currentData ? (
          <TopUpDetails item={query.currentData} />
        ) : (
          <PgLoad />
        )}
        <Button testId="pg-top-up-back" component={Link} to="/pg?tab=add-funds" replace>
          {msg.topUp}
        </Button>
      </Stack>
    </Panel>
  );
}
