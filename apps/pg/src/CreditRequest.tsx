import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MenuItem } from "@mui/material";
import {
  api,
  useCreatePgCreditRequestMutation,
  useGetPgCreditRequestQuery,
  useListPgCreditAccountsQuery,
  useUploadPgCreditSlipMutation,
  type CreatePgCreditRequestApiArg,
  type GetPgCreditRequestApiResponse,
  type ListPgCreditAccountsApiResponse,
} from "@rd/api-client";
import { istToday } from "@rd/history";
import { extractFieldErrors } from "@rd/platform";
import { Alert, Button, KeyValueList, Panel, Stack } from "@rd/ui";
import { PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import {
  MoneyConfirm,
  TransferAmount,
  TransferForm,
  transferAmountError,
  useRefreshPgWallet,
  useTransferGuard,
} from "./TransferForm";
import { money, parsePaise, validId } from "./pg";

type Mode = CreatePgCreditRequestApiArg["body"]["mode"];
type Draft = {
  accountId: string;
  mode: Mode | "";
  amount: string;
  utr: string;
  depositDate: string;
  branchName: string;
  branchCode: string;
  remarks: string;
};
const empty: Draft = {
  accountId: "",
  mode: "",
  amount: "",
  utr: "",
  depositDate: "",
  branchName: "",
  branchCode: "",
  remarks: "",
};
const fields = {
  accountId: "accountId",
  mode: "mode",
  amount: "amount",
  utr: "utr",
  depositDate: "depositDate",
  branchName: "branchName",
  branchCode: "branchCode",
  remarks: "remarks",
  slipId: "slip",
  slip: "slip",
  body: "slip",
} as const;

export function CreditRequest() {
  const msg = usePgMessages();
  const directory = useListPgCreditAccountsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [created, setCreated] = useState<GetPgCreditRequestApiResponse>();
  const [params, setParams] = useSearchParams();
  const id = params.get("creditId") ?? created?.id ?? "";
  useEffect(() => {
    if (created && !params.has("creditId")) {
      setParams({ tab: "credit-request", creditId: created.id }, { replace: true });
    }
  }, [created, params, setParams]);
  return (
    <Panel testId="pg-credit-request" title={msg.creditRequest}>
      {validId(id) ? (
        <Stack spacing={2}>
          <CreditStatus key={id} id={id} initial={created?.id === id ? created : undefined} />
          <Button
            testId="pg-credit-new"
            onClick={() => {
              setCreated(undefined);
              setParams({ tab: "credit-request" }, { replace: true });
            }}
          >
            {msg.newCredit}
          </Button>
        </Stack>
      ) : directory.isError ? (
        <PgLoad retry={() => void directory.refetch()} />
      ) : directory.currentData ? (
        <CreditForm directory={directory.currentData} onCreated={setCreated} />
      ) : (
        <PgLoad />
      )}
    </Panel>
  );
}

function CreditForm({
  directory,
  onCreated,
}: {
  directory: ListPgCreditAccountsApiResponse;
  onCreated: (result: GetPgCreditRequestApiResponse) => void;
}) {
  const msg = usePgMessages();
  const form = usePgForm<keyof Draft | "slip">();
  const [draft, setDraft] = useState(empty);
  const [file, setFile] = useState<File>();
  const [slip, setSlip] = useState<{ file: File; id: string }>();
  const [review, setReview] = useState<{ amount: number; slipId: string }>();
  const [upload, uploading] = useUploadPgCreditSlipMutation();
  const [create] = useCreatePgCreditRequestMutation();
  const guard = useTransferGuard(Boolean(file || Object.values(draft).some(Boolean)));
  const selected = directory.accounts.find(({ id }) => id === draft.accountId);
  const limits = directory.limits;
  const today = istToday();
  const earliest = new Date(Date.parse(today) - limits.depositDateWindowDays * 86_400_000)
    .toISOString()
    .slice(0, 10);

  function change<K extends keyof Draft>(name: K, value: Draft[K]) {
    setDraft((before) => ({ ...before, [name]: value, ...(name === "accountId" && { mode: "" }) }));
    form.clearError(name);
    if (name === "accountId") form.clearError("mode");
  }

  async function check() {
    const amount = parsePaise(draft.amount);
    const valid = form.validate(() => ({
      accountId: selected ? undefined : msg.chooseBank,
      mode: draft.mode && selected?.modes.includes(draft.mode) ? undefined : msg.choosePaymentMode,
      amount: transferAmountError(draft.amount, limits, msg),
      utr:
        (draft.mode === "cash" && !draft.utr.trim()) || /^[A-Za-z0-9]{6,22}$/.test(draft.utr.trim())
          ? undefined
          : msg.utrInvalid,
      depositDate:
        draft.depositDate >= earliest && draft.depositDate <= today
          ? undefined
          : msg.depositDateInvalid,
      branchName: /^[A-Za-z ]{1,55}$/.test(draft.branchName.trim())
        ? undefined
        : msg.branchNameInvalid,
      branchCode: /^[A-Za-z0-9]{1,15}$/.test(draft.branchCode.trim())
        ? undefined
        : msg.branchCodeInvalid,
      remarks: /^[A-Za-z0-9,. ]{1,140}$/.test(draft.remarks.trim())
        ? undefined
        : msg.remarksInvalid,
      slip:
        file &&
        ["image/png", "image/jpeg"].includes(file.type) &&
        file.size > 0 &&
        file.size <= 1_048_576
          ? undefined
          : msg.slipError,
    }));
    if (!valid || !file || amount === undefined) return;
    try {
      const slipId = slip?.file === file ? slip.id : (await upload({ body: file }).unwrap()).slipId;
      setSlip({ id: slipId, file });
      setReview({ amount, slipId });
    } catch (error) {
      form.fail(error, fields);
    } finally {
      uploading.reset();
    }
  }

  if (review && selected && draft.mode) {
    const mode = draft.mode;
    return (
      <>
        <MoneyConfirm
          label={msg.submitCredit}
          onBack={() => setReview(undefined)}
          onError={(error) => {
            const errors = extractFieldErrors(error);
            if (errors) setReview(undefined);
            if (errors?.slipId || errors?.slip) setSlip(undefined);
            form.fail(error, fields);
          }}
          onConfirm={async (tpin, key) => {
            const base = {
              accountId: selected.id,
              amount: review.amount,
              slipId: review.slipId,
              tpin,
              depositDate: draft.depositDate,
              branchName: draft.branchName.trim(),
              branchCode: draft.branchCode.trim(),
              remarks: draft.remarks.trim(),
            };
            const utr = draft.utr.trim().toUpperCase();
            onCreated(
              await create({
                "idempotency-key": key,
                body:
                  mode === "cash" ? { ...base, mode, ...(utr && { utr }) } : { ...base, mode, utr },
              }).unwrap(),
            );
          }}
        >
          <KeyValueList
            rows={[
              { label: msg.bank, value: `${selected.bankName} · •••• ${selected.accountLast4}` },
              { label: msg.paymentMode, value: msg[mode] },
              { label: msg.amount, value: money(review.amount) },
              { label: msg.depositDate, value: draft.depositDate },
              { label: msg.utr, value: draft.utr || "—" },
              { label: msg.slip, value: file?.name },
            ]}
          />
        </MoneyConfirm>
        <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
        {guard}
      </>
    );
  }

  return (
    <>
      <TransferForm form={form} busy={uploading.isLoading} onSubmit={() => void check()}>
        <PgField
          testId="pg-credit-account"
          select
          name="accountId"
          label={msg.bank}
          value={draft.accountId}
          disabled={uploading.isLoading}
          feedback={form.helperFor("accountId")}
          onChange={(event) => change("accountId", event.target.value)}
        >
          <MenuItem data-testid="pg-credit-account-empty" value="">
            {msg.chooseField}
          </MenuItem>
          {directory.accounts.map((account) => (
            <MenuItem
              data-testid={`pg-credit-account-option-${account.id}`}
              value={account.id}
              key={account.id}
            >
              {account.bankName} · •••• {account.accountLast4} · {account.ifsc}
            </MenuItem>
          ))}
        </PgField>
        <PgField
          testId="pg-credit-mode"
          select
          name="mode"
          label={msg.paymentMode}
          value={draft.mode}
          disabled={uploading.isLoading}
          feedback={form.helperFor("mode")}
          onChange={(event) => change("mode", event.target.value as Draft["mode"])}
        >
          <MenuItem data-testid="pg-credit-mode-empty" value="">
            {msg.chooseField}
          </MenuItem>
          {selected?.modes.map((mode) => (
            <MenuItem data-testid={`pg-credit-mode-${mode}`} key={mode} value={mode}>
              {msg[mode]}
            </MenuItem>
          ))}
        </PgField>
        <TransferAmount
          value={draft.amount}
          range={limits}
          feedback={form.helperFor("amount")}
          disabled={uploading.isLoading}
          onChange={(value) => change("amount", value)}
        />
        {(["utr", "branchName", "branchCode", "depositDate", "remarks"] as const).map((name) => (
          <PgField
            key={name}
            name={name}
            testId={`pg-credit-field-${name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
            label={msg[name]}
            disabled={uploading.isLoading}
            type={name === "depositDate" ? "date" : "text"}
            value={draft[name]}
            InputLabelProps={name === "depositDate" ? { shrink: true } : undefined}
            inputProps={name === "depositDate" ? { min: earliest, max: today } : undefined}
            feedback={form.helperFor(name)}
            onChange={(event) => change(name, event.target.value)}
          />
        ))}
        <PgField
          name="slip"
          type="file"
          label={msg.slip}
          disabled={uploading.isLoading}
          InputLabelProps={{ shrink: true }}
          inputProps={{ "data-testid": "pg-credit-slip", accept: "image/png,image/jpeg" }}
          helperText={file?.name}
          feedback={form.helperFor("slip")}
          onChange={(event) => {
            setFile((event.target as HTMLInputElement).files?.[0]);
            setSlip(undefined);
            form.clearError("slip");
          }}
        />
        <Button
          testId="pg-credit-review"
          type="submit"
          variant="contained"
          disabled={uploading.isLoading}
        >
          {msg.reviewDetails}
        </Button>
      </TransferForm>
      {guard}
    </>
  );
}

export function CreditStatus({
  id,
  initial,
}: {
  id: string;
  initial?: GetPgCreditRequestApiResponse;
}) {
  const msg = usePgMessages();
  const { currentData } = api.endpoints.getPgCreditRequest.useQueryState({ id });
  const query = useGetPgCreditRequestQuery(
    { id },
    {
      pollingInterval: (currentData ?? initial)?.state === "pending" ? 3000 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const data = query.currentData ?? initial;
  const refresh = useRefreshPgWallet();
  const state = data?.state;
  useEffect(() => {
    if (state === "success") refresh();
  }, [state, refresh]);
  if (!data) return <PgLoad retry={query.isError ? () => void query.refetch() : undefined} />;

  const status = {
    pending: msg.creditPending,
    failed: msg.creditFailed,
    success: msg.creditSuccess,
  }[data.state];
  return (
    <Stack spacing={2}>
      <Alert
        data-testid="pg-credit-outcome"
        severity={
          data.state === "pending" ? "info" : data.state === "success" ? "success" : "error"
        }
        role="status"
      >
        {data.message ?? status}
      </Alert>
      {query.isError && <PgLoad retry={() => void query.refetch()} />}
      <KeyValueList
        rows={[
          { label: msg.creditId, value: data.id },
          {
            label: msg.bank,
            value: `${data.account.bankName} · •••• ${data.account.accountLast4}`,
          },
          { label: msg.paymentMode, value: msg[data.mode] },
          { label: msg.amount, value: money(data.amount) },
          { label: msg.utr, value: data.utr ?? (data.utrLast4 ? `•••• ${data.utrLast4}` : "—") },
          { label: msg.depositDate, value: data.depositDate },
          { label: msg.branchName, value: data.branchName ?? data.branch ?? "—" },
          { label: msg.branchCode, value: data.branchCode ?? "—" },
          { label: msg.remarks, value: data.remarks ?? "—" },
        ]}
      />
    </Stack>
  );
}
