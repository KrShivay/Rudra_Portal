import { useState, type FormEvent } from "react";
import {
  Checkbox,
  FormControlLabel,
  FormGroup,
  Switch,
  TableCell,
  TableRow,
  TextField,
} from "@mui/material";
import { Alert, Button, PageHeader, Stack, StatusBadge, Typography } from "@rd/ui";
import {
  api,
  type GetV1CreditAccountsApiResponse,
  type PatchV1CreditAccountsByIdApiArg,
  type PostV1CreditAccountsApiArg,
} from "./api/generated-api";
import { activeFilters, AdminTable, CopyableId, StatusFilters } from "./AdminTable";
import { readBranchCsv } from "./branch-csv";
import { DepositFields } from "./deposit-fields";
import { ActionDialog, field, useSubmission } from "./forms";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";

type Account = GetV1CreditAccountsApiResponse["items"][number];
type Mode = Account["modes"][number];
const modes = Object.keys(m.modes) as Mode[];
const bankAccountsApi = api.enhanceEndpoints({
  addTagTypes: ["CreditAccounts"],
  endpoints: {
    getV1CreditAccounts: { providesTags: ["CreditAccounts"] },
    postV1CreditAccounts: {
      invalidatesTags: (_result, error) => (error ? [] : ["CreditAccounts"]),
    },
    patchV1CreditAccountsById: {
      invalidatesTags: (_result, error) => (error ? [] : ["CreditAccounts"]),
    },
  },
});

export function BankAccounts() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [pageSize, setPageSize] = useState(20);
  const [cursors, setCursors] = useState<string[]>([]);
  const query = bankAccountsApi.useGetV1CreditAccountsQuery({
    search: search || undefined,
    active: status ? (status === "active" ? "true" : "false") : undefined,
    pageSize,
    cursor: cursors.at(-1),
  });
  const page = query.currentData;
  const offset = cursors.length * pageSize;
  const [editing, setEditing] = useState<Account | "new">();
  const dispatch = useAdminDispatch();

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(field(new FormData(event.currentTarget), "search").trim());
    setCursors([]);
  }

  async function update(id: string, body: PatchV1CreditAccountsByIdApiArg["body"]) {
    await dispatch(
      bankAccountsApi.endpoints.patchV1CreditAccountsById.initiate({ id, body }, { track: false }),
    ).unwrap();
  }

  async function save(body: PostV1CreditAccountsApiArg["body"]) {
    if (editing && editing !== "new") {
      await update(editing.id, {
        bankName: body.bankName,
        modes: body.modes,
        depositDetails: body.depositDetails,
        cashBranches: body.cashBranches,
      });
      if (body.bankName !== editing.bankName) setCursors([]);
    } else {
      await dispatch(
        bankAccountsApi.endpoints.postV1CreditAccounts.initiate({ body }, { track: false }),
      ).unwrap();
      setCursors([]);
    }
    setEditing(undefined);
  }

  return (
    <Stack spacing={2}>
      <PageHeader title={m.bankAccounts} />
      <AdminTable
        title={m.bankAccounts}
        columns={[m.bankName, m.ifsc, m.accountRef, m.paymentModes, m.status, m.actions]}
        query={query}
        loading={query.isFetching && !page}
        empty={page?.items.length === 0 ? m.noBankAccounts : undefined}
        toolbar={
          <>
            <Stack
              component="form"
              onSubmit={submitSearch}
              direction="row"
              flexWrap="wrap"
              alignItems="center"
              gap={1}
            >
              <TextField
                id="bank-account-search"
                name="search"
                type="search"
                size="small"
                label={m.bankAccountSearch}
                autoComplete="off"
                inputProps={{ maxLength: 160 }}
                sx={{ width: "min(100%, 320px)" }}
              />
              <Button type="submit" variant="outlined">
                {m.search}
              </Button>
            </Stack>
            <StatusFilters
              options={activeFilters}
              value={status}
              onChange={(next) => {
                setStatus(next);
                setCursors([]);
              }}
            />
          </>
        }
        actions={
          <Button variant="contained" onClick={() => setEditing("new")}>
            {m.addBankAccount}
          </Button>
        }
        pagination={
          (!!page?.items.length || cursors.length > 0) && (
            <Stack
              direction="row"
              flexWrap="wrap"
              alignItems="center"
              justifyContent="flex-end"
              gap={1}
              sx={{ px: 2, py: 0.5, borderTop: 1, borderColor: "divider" }}
            >
              <TextField
                id="bank-accounts-page-size"
                select
                size="small"
                label={m.rowsPerPage}
                SelectProps={{ native: true }}
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setCursors([]);
                }}
              >
                {[10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </TextField>
              <Typography variant="body2" color="text.secondary" aria-live="polite">
                {page?.items.length ? `${offset + 1}–${offset + page.items.length}` : undefined}
              </Typography>
              <Button
                disabled={!cursors.length || query.isFetching}
                onClick={() => setCursors(cursors.slice(0, -1))}
              >
                {m.previous}
              </Button>
              <Button
                disabled={!page?.nextCursor || query.isFetching}
                onClick={() => {
                  if (page?.nextCursor) setCursors([...cursors, page.nextCursor]);
                }}
              >
                {m.next}
              </Button>
            </Stack>
          )
        }
      >
        {page?.items.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            edit={() => setEditing(account)}
            update={update}
            refreshing={query.isFetching}
          />
        ))}
      </AdminTable>
      {editing && (
        <AccountEditor
          account={editing === "new" ? undefined : editing}
          close={() => setEditing(undefined)}
          save={save}
        />
      )}
    </Stack>
  );
}

function AccountRow({
  account,
  edit,
  update,
  refreshing,
}: {
  account: Account;
  edit: () => void;
  update: (id: string, body: { active: boolean }) => Promise<void>;
  refreshing: boolean;
}) {
  const submission = useSubmission();
  return (
    <TableRow hover>
      <TableCell component="th" scope="row" sx={{ minWidth: 150 }}>
        <Typography fontWeight={600}>
          {account.bankName} · ••••{account.accountLast4}
        </Typography>
      </TableCell>
      <TableCell>
        <CopyableId value={account.ifsc} label={m.ifsc} />
      </TableCell>
      <TableCell>
        <CopyableId value={account.accountRef} label={m.accountRef} />
      </TableCell>
      <TableCell>
        {modes
          .filter((mode) => account.modes.includes(mode))
          .map((mode) => m.modes[mode])
          .join(" · ")}
      </TableCell>
      <TableCell>
        <StatusBadge
          status={account.active ? "success" : "neutral"}
          label={account.active ? m.active : m.inactive}
        />
      </TableCell>
      <TableCell>
        <Stack direction="row" alignItems="center">
          <Switch
            size="small"
            checked={account.active}
            disabled={submission.busy || refreshing}
            inputProps={{ "aria-label": `${m.active} · ${account.bankName}` }}
            onChange={(_, active) => void submission.run(() => update(account.id, { active }))}
          />
          <Button size="small" disabled={refreshing || submission.busy} onClick={edit}>
            {m.edit}
          </Button>
        </Stack>
        {submission.error && <Alert severity="error">{submission.error.text}</Alert>}
      </TableCell>
    </TableRow>
  );
}

function AccountEditor({
  account,
  close,
  save,
}: {
  account?: Account;
  close: () => void;
  save: (body: PostV1CreditAccountsApiArg["body"]) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Mode[]>(account?.modes ?? []);
  const [missingModes, setMissingModes] = useState(false);
  const [depositError, setDepositError] = useState<string>();
  const [branchFile, setBranchFile] = useState<File>();
  return (
    <ActionDialog
      twoColumns
      title={account ? m.editBankAccount : m.addBankAccount}
      close={close}
      submit={async (data) => {
        setDepositError(undefined);
        if (!selected.length) {
          setMissingModes(true);
          return;
        }
        const accountLast4 = account?.accountLast4 ?? field(data, "accountLast4");
        const accountNumber = field(data, "accountNumber");
        const accountHolder = field(data, "accountHolder").trim();
        const accountBranch = field(data, "accountBranch").trim();
        const template = field(data, "challanTemplate");
        const challanTemplate = template === "pnb" || template === "indian_bank" ? template : null;
        const acceptsCheque = data.has("acceptsCheque");
        const instructions = field(data, "instructions").trim();
        const hasDetails =
          accountNumber ||
          accountHolder ||
          accountBranch ||
          acceptsCheque ||
          challanTemplate ||
          instructions;
        if (
          hasDetails &&
          (!/^\d{6,34}$/.test(accountNumber) ||
            !accountNumber.endsWith(accountLast4) ||
            !accountHolder ||
            !accountBranch)
        ) {
          setDepositError(
            "Enter the matching company account number, account holder and account branch.",
          );
          return;
        }
        let cashBranches: PostV1CreditAccountsApiArg["body"]["cashBranches"];
        try {
          if (branchFile) {
            if (data.has("removeBranches")) {
              setDepositError("Choose either a replacement CSV or removal of the saved branches.");
              return;
            }
            cashBranches = await readBranchCsv(branchFile);
          } else if (data.has("removeBranches")) {
            cashBranches = [];
          }
        } catch (error) {
          setDepositError(
            error instanceof Error ? error.message : "The branch CSV could not be read.",
          );
          return;
        }
        await save({
          bankName: field(data, "bankName").trim(),
          accountLast4,
          ifsc: account?.ifsc ?? field(data, "ifsc"),
          accountRef: account?.accountRef ?? field(data, "accountRef"),
          modes: selected,
          depositDetails: hasDetails
            ? {
                accountNumber,
                accountHolder,
                accountBranch,
                acceptsCheque,
                challanTemplate,
                instructions,
              }
            : null,
          cashBranches,
        });
      }}
    >
      {(fields) => {
        const errorProps = (name: string) => ({
          error: fields.includes(name),
          helperText: fields.includes(name) ? m.invalidField : undefined,
        });
        return (
          <>
            <TextField
              name="bankName"
              label={m.bankName}
              defaultValue={account?.bankName}
              required
              autoFocus
              inputProps={{ maxLength: 80, pattern: ".*\\S.*" }}
              {...errorProps("bankName")}
            />
            {!account && (
              <>
                <TextField
                  name="accountLast4"
                  label={m.accountLast4}
                  required
                  inputProps={{ pattern: "[0-9]{4}", inputMode: "numeric" }}
                  {...errorProps("accountLast4")}
                />
                <TextField
                  name="ifsc"
                  label={m.ifsc}
                  required
                  inputProps={{ pattern: "[A-Z]{4}0[A-Z0-9]{6}" }}
                  {...errorProps("ifsc")}
                />
                <TextField
                  name="accountRef"
                  label={m.accountRef}
                  required
                  inputProps={{ pattern: "[A-Za-z0-9_\\-]{1,64}" }}
                  {...errorProps("accountRef")}
                />
              </>
            )}
            <FormGroup role="group" aria-labelledby="account-modes" sx={{ gridColumn: "1 / -1" }}>
              <Typography id="account-modes">{m.paymentModes}</Typography>
              <Stack direction="row" flexWrap="wrap">
                {modes.map((mode) => (
                  <FormControlLabel
                    key={mode}
                    label={m.modes[mode]}
                    control={
                      <Checkbox
                        checked={selected.includes(mode)}
                        onChange={(_, checked) => {
                          setSelected((current) =>
                            checked ? [...current, mode] : current.filter((item) => item !== mode),
                          );
                          setMissingModes(false);
                        }}
                      />
                    }
                  />
                ))}
              </Stack>
              {missingModes && (
                <Typography color="error" role="alert">
                  {m.choosePaymentMode}
                </Typography>
              )}
            </FormGroup>
            <DepositFields
              account={account}
              error={depositError}
              fields={fields}
              onFile={setBranchFile}
            />
          </>
        );
      }}
    </ActionDialog>
  );
}
