import { useState } from "react";
import {
  useCreatePgInterTransferMutation,
  useGetPgWalletQuery,
  useListPgInterAgentsQuery,
  useSearchPgInterAgentMutation,
  type CreatePgInterTransferApiArg,
  type CreatePgInterTransferApiResponse,
  type GetPgTransferConfigApiResponse,
  type GetPgReportApiResponse,
  type SearchPgInterAgentApiResponse,
} from "@rd/api-client";
import { extractFieldErrors } from "@rd/platform";
import { Alert, Button, KeyValueList, Panel, Stack, Typography } from "@rd/ui";
import { PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import {
  MoneyConfirm,
  TransferAmount,
  TransferBalance,
  TransferConfig,
  TransferForm,
  TransferResult,
  transferAmountError,
  useRefreshPgWallet,
  useTransferGuard,
} from "./TransferForm";
import { money, parsePaise, validId, validMobile } from "./pg";

type Config = GetPgTransferConfigApiResponse["inter"];
type Party = SearchPgInterAgentApiResponse;
type Mode = CreatePgInterTransferApiArg["body"]["mode"];
type ReportPull = { originalTransferId: string; counterpartyId: string; remaining: number };
type RowAction = NonNullable<GetPgReportApiResponse["actions"]>[number]["actions"][number];

export function reportPull({ reference, context }: RowAction): ReportPull | undefined {
  if (
    context &&
    validId(reference) &&
    validId(context.counterpartyId) &&
    Number.isSafeInteger(context.remainingPaise) &&
    context.remainingPaise > 0
  ) {
    return {
      originalTransferId: reference,
      counterpartyId: context.counterpartyId,
      remaining: context.remainingPaise,
    };
  }
}

function TransferParty({ agent }: { agent: Party }) {
  const msg = usePgMessages();
  return (
    <KeyValueList
      rows={[
        { label: msg.agentMobile, value: `${agent.name} · ${agent.mobile}` },
        { label: msg.mappedAgents, value: msg[agent.relationship] },
        { label: msg.zone, value: agent.zone },
      ]}
    />
  );
}

export function InterFT({ config }: { config: Config }) {
  const msg = usePgMessages();
  const form = usePgForm<"mobile">();
  const [mobile, setMobile] = useState("");
  const [found, setFound] = useState<Party>();
  const [selected, setSelected] = useState<{ agent: Party; mode: Mode }>();
  const list = useListPgInterAgentsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [search, searching] = useSearchPgInterAgentMutation();
  const guard = useTransferGuard(!selected && Boolean(mobile));

  async function find() {
    if (!form.validate(() => ({ mobile: validMobile(mobile) ? undefined : msg.mobileInvalid })))
      return;
    try {
      setFound(await search({ body: { mobile } }).unwrap());
    } catch (error) {
      form.fail(error, { mobile: "mobile" });
    } finally {
      searching.reset();
    }
  }

  return (
    <Panel testId="pg-inter" title={msg.inter}>
      {selected ? (
        <InterAmount
          config={config}
          {...selected}
          onBack={() => setSelected(undefined)}
          onDone={() => {
            setSelected(undefined);
            setMobile("");
            setFound(undefined);
            void list.refetch();
          }}
        />
      ) : (
        <Stack spacing={2}>
          <TransferForm form={form} busy={searching.isLoading} onSubmit={() => void find()}>
            <PgField
              name="mobile"
              label={msg.agentMobile}
              value={mobile}
              disabled={searching.isLoading}
              inputProps={{
                "data-testid": "pg-inter-agent-mobile",
                inputMode: "tel",
                maxLength: 10,
              }}
              feedback={form.helperFor("mobile")}
              onChange={(event) => {
                setMobile(event.target.value);
                setFound(undefined);
                form.clearError("mobile");
              }}
            />
            <Button
              testId="pg-inter-find-agent"
              variant="contained"
              type="submit"
              disabled={searching.isLoading}
            >
              {msg.findAgent}
            </Button>
            {found && (
              <Button
                testId="pg-inter-mapped-agents"
                onClick={() => {
                  setFound(undefined);
                  setMobile("");
                  form.clearAll();
                }}
              >
                {msg.mappedAgents}
              </Button>
            )}
          </TransferForm>
          {!found &&
            (list.isError ? (
              <PgLoad retry={() => void list.refetch()} />
            ) : !list.currentData ? (
              <PgLoad />
            ) : list.currentData.items.length === 0 ? (
              <Typography data-testid="pg-inter-agents-empty" role="status">
                {msg.noMappedAgents}
              </Typography>
            ) : null)}
          {(found ? [found] : (list.currentData?.items ?? [])).map((agent) => (
            <Panel testId={`pg-inter-agent-row-${agent.id}`} key={agent.id} title={agent.name}>
              <Stack spacing={2}>
                <TransferParty agent={agent} />
                <TransferBalance
                  testId={`pg-inter-agent-balance-${agent.id}`}
                  label={msg.wallet}
                  amount={agent.balance}
                  onRefresh={() => void (found ? find() : list.refetch())}
                  refreshing={found ? searching.isLoading : list.isFetching}
                />
                <Stack direction="row" gap={1} flexWrap="wrap">
                  <Button
                    testId={`pg-inter-agent-push-${agent.id}`}
                    onClick={() => setSelected({ agent, mode: "push" })}
                  >
                    {msg.push}
                  </Button>
                  {agent.relationship === "sub_agent" && (
                    <Button
                      testId={`pg-inter-agent-pull-${agent.id}`}
                      onClick={() => setSelected({ agent, mode: "pull_any" })}
                    >
                      {msg.pull_any}
                    </Button>
                  )}
                </Stack>
              </Stack>
            </Panel>
          ))}
        </Stack>
      )}
      {guard}
    </Panel>
  );
}

export function InterReportPull({
  pull,
  onClose,
  onDone,
}: {
  pull?: ReportPull;
  onClose: () => void;
  onDone: () => void;
}) {
  const msg = usePgMessages();
  const list = useListPgInterAgentsQuery(undefined, {
    skip: !pull,
    refetchOnMountOrArgChange: true,
  });
  const agent = list.currentData?.items.find(({ id }) => id === pull?.counterpartyId);
  return (
    <Panel testId="pg-inter-pull" title={msg.pull}>
      {pull && agent ? (
        <TransferConfig>
          {(config) => (
            <InterAmount
              config={config.inter}
              mode="pull"
              agent={agent}
              pull={pull}
              onBack={onClose}
              onDone={onDone}
            />
          )}
        </TransferConfig>
      ) : (
        <Stack spacing={2}>
          {!pull || (list.currentData && !list.isFetching && !list.isError) ? (
            <Alert data-testid="pg-inter-invalid-pull" severity="error">
              {msg.invalidPull}
            </Alert>
          ) : (
            <PgLoad retry={list.isError ? () => void list.refetch() : undefined} />
          )}
          <Button testId="pg-inter-pull-back" onClick={onClose}>
            {msg.back}
          </Button>
        </Stack>
      )}
    </Panel>
  );
}

function InterAmount({
  config,
  agent,
  mode,
  pull,
  onBack,
  onDone,
}: {
  config: Config;
  agent: Party;
  mode: Mode;
  pull?: ReportPull;
  onBack: () => void;
  onDone: () => void;
}) {
  const msg = usePgMessages();
  const form = usePgForm<"amount" | "counterpartyId" | "originalTransferId">();
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<CreatePgInterTransferApiResponse>();
  const [review, setReview] = useState<number>();
  const [submit] = useCreatePgInterTransferMutation();
  const wallet = useGetPgWalletQuery(undefined, {
    skip: mode !== "push",
    refetchOnMountOrArgChange: true,
  });
  const list = useListPgInterAgentsQuery(undefined, { skip: mode === "push" });
  const refresh = useRefreshPgWallet();
  const source =
    mode === "push"
      ? wallet.isError
        ? undefined
        : wallet.currentData?.balance
      : list.isError
        ? undefined
        : (list.currentData?.items.find(({ id }) => id === agent.id)?.balance ?? agent.balance);
  const cap = pull && source !== undefined ? Math.min(pull.remaining, source) : source;
  const guard = useTransferGuard(!result && Boolean(amount || review));
  const balanceQuery = mode === "push" ? wallet : list;

  if (result) return <TransferResult result={result} amount={result.amount} onClose={onDone} />;

  return (
    <Stack spacing={2}>
      <TransferParty agent={agent} />
      <TransferBalance
        label={msg.sourceBalance}
        amount={source}
        onRefresh={() => void balanceQuery.refetch()}
        refreshing={balanceQuery.isFetching}
      />
      {pull && <KeyValueList rows={[{ label: msg.principal, value: money(pull.remaining) }]} />}
      {balanceQuery.isError && <PgLoad retry={() => void balanceQuery.refetch()} />}
      {review !== undefined ? (
        <>
          <MoneyConfirm
            label={msg[mode]}
            onBack={() => setReview(undefined)}
            onError={(error) => {
              if (extractFieldErrors(error)) setReview(undefined);
              form.fail(error, {
                amount: "amount",
                counterpartyId: "counterpartyId",
                originalTransferId: "originalTransferId",
                mode: "counterpartyId",
              });
            }}
            onConfirm={async (tpin, key) => {
              const result = await submit({
                "idempotency-key": key,
                body: {
                  mode,
                  counterpartyId: agent.id,
                  amount: review,
                  tpin,
                  ...(pull && { originalTransferId: pull.originalTransferId }),
                },
              }).unwrap();
              setResult(result);
              refresh();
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
            if (
              source !== undefined &&
              form.validate(() => ({ amount: transferAmountError(amount, config, msg, cap) }))
            )
              setReview(parsePaise(amount));
          }}
        >
          {(["counterpartyId", "originalTransferId"] as const).map(
            (field) =>
              form.helperFor(field) && (
                <Typography
                  data-testid={
                    field === "counterpartyId"
                      ? "pg-inter-recipient-error"
                      : "pg-inter-transfer-error"
                  }
                  key={field}
                  role="alert"
                  color="error"
                  data-field={field}
                  tabIndex={-1}
                >
                  {form.helperFor(field)}
                </Typography>
              ),
          )}
          <TransferAmount
            value={amount}
            range={config}
            feedback={form.helperFor("amount")}
            onChange={(value) => {
              setAmount(value);
              form.clearError("amount");
            }}
          />
          <Stack direction="row" gap={1}>
            <Button testId="pg-inter-transfer-back" onClick={onBack}>
              {msg.back}
            </Button>
            <Button
              testId="pg-inter-review"
              type="submit"
              variant="contained"
              disabled={source === undefined}
            >
              {msg.reviewDetails}
            </Button>
          </Stack>
        </TransferForm>
      )}
      {guard}
    </Stack>
  );
}
