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
import {
  Alert,
  Box,
  Button,
  CopyableId,
  DataTable,
  DetailDrawer,
  KeyValueList,
  PageHeader,
  PagePagination,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  monoSx,
  statusLabel,
} from "@rd/ui";
import {
  api,
  type GetV1CreditAccountsApiResponse,
  type PatchV1CreditAccountsByIdApiArg,
  type PostV1CreditAccountsApiArg,
} from "./api/generated-api";
import { readBranchCsv } from "./branch-csv";
import { DepositFields } from "./deposit-fields";
import { ActionDialog, field, useSubmission } from "./forms";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";
import { useAdminDispatch } from "./store";
import { activeFilters } from "./table-helpers";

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
  const items = page?.items ?? [];
  const offset = cursors.length * pageSize;
  const [editing, setEditing] = useState<Account | "new">();
  const [selectedId, setSelectedId] = useState<string>();
  const [formKey, setFormKey] = useState(0);
  const dispatch = useAdminDispatch();

  const hasActiveFilters = Boolean(search || status);
  const selectedIndex = selectedId ? items.findIndex((item) => item.id === selectedId) : -1;
  const selectedAccount =
    selectedId !== undefined ? items.find((item) => item.id === selectedId) : undefined;

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(field(new FormData(event.currentTarget), "search").trim());
    setCursors([]);
  }

  function clearFilters() {
    setSearch("");
    setStatus("");
    setCursors([]);
    setFormKey((key) => key + 1);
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
      showOutcome({
        severity: "success",
        title: "Bank account updated",
        message: `Updated ${body.bankName}.`,
      });
    } else {
      await dispatch(
        bankAccountsApi.endpoints.postV1CreditAccounts.initiate({ body }, { track: false }),
      ).unwrap();
      setCursors([]);
      showOutcome({
        severity: "success",
        title: "Bank account added",
        message: `Added ${body.bankName}.`,
      });
    }
    setEditing(undefined);
  }

  return (
    <Stack spacing={2} data-testid="admin-bank-accounts-screen">
      <PageHeader
        title={m.bankAccounts}
        actions={
          <Button
            variant="contained"
            testId="admin-bank-accounts-add"
            onClick={() => setEditing("new")}
          >
            {m.addBankAccount}
          </Button>
        }
      />
      <DataTable
        title={m.bankAccounts}
        testId="admin-bank-accounts-table"
        columns={[m.bankName, m.ifsc, m.accountRef, m.paymentModes, m.status, m.actions]}
        showCompactToggle
        loading={query.isFetching && !page}
        error={query.isError ? describeError(query.error).text : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={m.retry}
        empty={page?.items.length === 0 ? m.noBankAccounts : undefined}
        emptyDescription="Try another bank name, IFSC, reference or status."
        emptyAction={
          hasActiveFilters ? (
            <Button
              data-testid="admin-bank-accounts-clear-filters"
              size="small"
              variant="outlined"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : (
            <Button
              data-testid="admin-bank-accounts-add-filter"
              size="small"
              variant="outlined"
              onClick={() => setEditing("new")}
            >
              {m.addBankAccount}
            </Button>
          )
        }
        filters={{
          label: "Filter bank accounts",
          testId: "bank-accounts-filters",
          hasActiveFilters: hasActiveFilters,
          onClear: clearFilters,
          form: { onSubmit: submitSearch, label: m.search, key: formKey },
          children: (
            <>
              <TextField
                data-testid="admin-bank-accounts-search-field"
                id="bank-account-search"
                name="search"
                type="search"
                size="small"
                label={m.bankAccountSearch}
                defaultValue={search}
                autoComplete="off"
                inputProps={{ maxLength: 160, "data-testid": "admin-bank-accounts-search-input" }}
                sx={{ minWidth: { sm: 260 }, width: { xs: "100%", sm: 280 } }}
              />

              <StatusFilters
                options={activeFilters}
                value={status}
                onChange={(next) => {
                  setStatus(next);
                  setCursors([]);
                }}
              />
            </>
          ),
        }}
        pagination={
          (!!page?.items.length || cursors.length > 0) && (
            <PagePagination
              testId="admin-bank-accounts-pagination"
              page={cursors.length + 1}
              hasMore={!query.isFetching && !!page?.nextCursor}
              range={page?.items.length ? `${offset + 1}–${offset + page.items.length}` : ""}
              rowsPerPage={pageSize}
              onRowsPerPageChange={(size) => {
                setPageSize(size);
                setCursors([]);
              }}
              onPageChange={(next) => {
                if (next <= cursors.length) setCursors(cursors.slice(0, -1));
                else if (page?.nextCursor) setCursors([...cursors, page.nextCursor]);
              }}
            />
          )
        }
      >
        {items.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            selected={account.id === selectedId}
            open={() => setSelectedId(account.id)}
            edit={() => setEditing(account)}
            update={update}
            refreshing={query.isFetching}
          />
        ))}
      </DataTable>
      <DetailDrawer
        open={Boolean(selectedAccount)}
        onClose={() => setSelectedId(undefined)}
        title={
          selectedAccount
            ? `${selectedAccount.bankName} · ••••${selectedAccount.accountLast4}`
            : m.bankAccounts
        }
        status={
          selectedAccount && (
            <StatusBadge
              status={selectedAccount.active ? "success" : "neutral"}
              label={statusLabel(selectedAccount.active ? "active" : "inactive")}
            />
          )
        }
        hasPrev={selectedIndex > 0}
        hasNext={selectedIndex >= 0 && selectedIndex < items.length - 1}
        onPrev={selectedIndex > 0 ? () => setSelectedId(items[selectedIndex - 1].id) : undefined}
        onNext={
          selectedIndex >= 0 && selectedIndex < items.length - 1
            ? () => setSelectedId(items[selectedIndex + 1].id)
            : undefined
        }
        footer={
          selectedAccount && (
            <Stack direction="row" justifyContent="flex-end" gap={1}>
              <Button
                variant="outlined"
                testId="admin-bank-account-detail-edit"
                onClick={() => setEditing(selectedAccount)}
              >
                {m.edit}
              </Button>
            </Stack>
          )
        }
      >
        {selectedAccount && (
          <KeyValueList
            layout="grid"
            columns={1}
            rows={[
              {
                label: m.ifsc,
                value: (
                  <Box component="code" sx={monoSx}>
                    {selectedAccount.ifsc}
                  </Box>
                ),
                copyText: selectedAccount.ifsc,
              },
              {
                label: m.accountRef,
                value: (
                  <Box component="code" sx={monoSx}>
                    {selectedAccount.accountRef}
                  </Box>
                ),
                copyText: selectedAccount.accountRef,
              },
              {
                label: m.paymentModes,
                value: modes
                  .filter((mode) => selectedAccount.modes.includes(mode))
                  .map((mode) => m.modes[mode])
                  .join(" · "),
              },
              {
                label: "Cash branches",
                value: selectedAccount.cashBranches?.length ?? 0,
              },
            ]}
          />
        )}
      </DetailDrawer>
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
  selected,
  open,
  edit,
  update,
  refreshing,
}: {
  account: Account;
  selected: boolean;
  open: () => void;
  edit: () => void;
  update: (id: string, body: { active: boolean }) => Promise<void>;
  refreshing: boolean;
}) {
  const submission = useSubmission();
  return (
    <TableRow
      hover
      selected={selected}
      data-testid={`admin-bank-accounts-table-row-${account.id}`}
      onClick={(event) => {
        if (!(event.target instanceof Element && event.target.closest("button, input, label"))) {
          open();
        }
      }}
      sx={{ cursor: "pointer" }}
    >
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
          label={statusLabel(account.active ? "active" : "inactive")}
        />
      </TableCell>
      <TableCell>
        <Stack direction="row" alignItems="center">
          <Switch
            data-testid="admin-bank-account-status-control"
            size="small"
            checked={account.active}
            disabled={submission.busy || refreshing}
            inputProps={
              {
                "aria-label": `${m.active} · ${account.bankName}`,
                "data-testid": `admin-bank-account-active-${account.id}`,
              } as React.InputHTMLAttributes<HTMLInputElement>
            }
            onChange={(_, active) => void submission.run(() => update(account.id, { active }))}
          />
          <Button
            size="small"
            testId={`admin-bank-account-edit-${account.id}`}
            disabled={refreshing || submission.busy}
            onClick={edit}
          >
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
      testId="admin-bank-account-dialog"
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
              inputProps={{
                maxLength: 80,
                pattern: ".*\\S.*",
                "data-testid": "admin-bank-account-name",
              }}
              {...errorProps("bankName")}
            />
            {!account && (
              <>
                <TextField
                  name="accountLast4"
                  label={m.accountLast4}
                  required
                  inputProps={{
                    pattern: "[0-9]{4}",
                    inputMode: "numeric",
                    "data-testid": "admin-bank-account-last4",
                  }}
                  {...errorProps("accountLast4")}
                />
                <TextField
                  name="ifsc"
                  label={m.ifsc}
                  required
                  inputProps={{
                    pattern: "[A-Z]{4}0[A-Z0-9]{6}",
                    "data-testid": "admin-bank-account-ifsc",
                  }}
                  {...errorProps("ifsc")}
                />
                <TextField
                  name="accountRef"
                  label={m.accountRef}
                  required
                  inputProps={{
                    pattern: "[A-Za-z0-9_\\-]{1,64}",
                    "data-testid": "admin-bank-account-ref",
                  }}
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
                        data-testid={`admin-bank-account-mode-control-${mode}`}
                        checked={selected.includes(mode)}
                        inputProps={
                          {
                            "data-testid": `admin-bank-account-mode-${mode}`,
                          } as React.InputHTMLAttributes<HTMLInputElement>
                        }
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
