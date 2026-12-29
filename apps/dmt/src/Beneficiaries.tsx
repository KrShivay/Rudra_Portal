import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  Alert,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormHelperText,
  Radio,
  TextField,
} from "@mui/material";
import {
  useAddDmtBeneficiaryMutation,
  useDeleteDmtBeneficiaryMutation,
  useListDmtBeneficiariesQuery,
  useListDmtBanksQuery,
  useLookupDmtIfscQuery,
  useQuoteDmtMutation,
} from "@rd/api-client";
import { extractFieldErrors, useLanguage } from "@rd/platform";
import {
  formColumnSx,
  monoSx,
  BankMark,
  Box,
  Button,
  Chip,
  Dialog,
  EmptyState,
  KeyValueList,
  PaginationBar,
  Paper,
  SearchSelect,
  SensitiveInput,
  Stack,
  useFieldErrors,
  Typography,
  type ResultDialogProps,
} from "@rd/ui";
import { PaymentStatus, useDmtPayment } from "./DmtPayment";
import {
  accountError,
  amountLabel,
  digitsOnly,
  ifscPattern,
  type Beneficiary,
  type Quote,
  type Sender,
} from "./dmt";
import { dmtMessages } from "./messages";

const sameName = (a: string, b: string) =>
  a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

type Account = { name: string; accountNumber: string; ifsc: string };
type Draft = Account & { bankName: string };

function AddBeneficiary({
  sender,
  onAdded,
  onClose,
  onChanged,
}: {
  sender: Sender;
  onAdded: (item: Beneficiary, account: string, select: boolean) => void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ifsc, setIfsc] = useState("");
  const banks = useListDmtBanksQuery();
  const bankItems = banks.currentData?.items ?? [];
  const fields = useFieldErrors<"name" | "account" | "confirm" | "ifsc">();
  const [draft, setDraft] = useState<Draft>();
  const [add, adding] = useAddDmtBeneficiaryMutation();
  const saving = useRef(false);
  const validIfsc = ifscPattern.test(ifsc);
  const lookup = useLookupDmtIfscQuery({ ifsc }, { skip: !validIfsc });
  const notFound = validIfsc && (lookup.error as { status?: unknown } | undefined)?.status === 404;

  function validatedDraft(): Draft | undefined {
    const ok = fields.validate(() => ({
      name: name.trim() ? undefined : msg.beneficiaryNameRequired,
      ...accountError(account, confirm),
      ifsc: validIfsc ? (notFound ? msg.ifscNotFound : undefined) : msg.ifscInvalid,
    }));
    if (!ok || !lookup.currentData) return;
    return { name: name.trim(), accountNumber: account, ifsc, bankName: lookup.currentData.bank };
  }

  async function save({ name, accountNumber, ifsc }: Account, verificationRef?: string) {
    if (saving.current) return;
    saving.current = true;
    try {
      const added = await add({
        body: {
          mobile: sender.mobile,
          name,
          accountNumber,
          ifsc,
          ...(verificationRef && { verificationRef }),
        },
      }).unwrap();
      onAdded(added, accountNumber, Boolean(verificationRef));
    } catch (error) {
      const mapped = extractFieldErrors<"name" | "account" | "confirm" | "ifsc">(error, {
        accountNumber: "account",
      });
      if (mapped && (mapped.name || mapped.account || mapped.ifsc)) {
        setDraft(undefined);
        fields.showErrors(mapped);
      }
    } finally {
      saving.current = false;
    }
  }

  function close() {
    if (!saving.current) onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!saving.current) setDraft(validatedDraft());
  }

  return (
    <>
      <Dialog
        testId="dmt-beneficiary-add-dialog"
        open={!draft}
        fullWidth
        maxWidth="sm"
        aria-labelledby="dmt-add-title"
        onClose={close}
      >
        <DialogTitle id="dmt-add-title">Add beneficiary</DialogTitle>
        <DialogContent dividers>
          <Box
            ref={fields.formRef}
            component="form"
            noValidate
            onSubmit={submit}
            aria-label="Add beneficiary"
            data-testid="dmt-beneficiary-add-form"
            sx={{
              ...formColumnSx,
              gap: 2,
            }}
          >
            <TextField
              data-testid="dmt-beneficiary-name-field"
              label="Beneficiary name"
              value={name}
              onChange={(event) => {
                fields.clearError("name");
                setName(event.target.value);
              }}
              {...fields.fieldProps("name", { testId: "dmt-beneficiary-name" })}
              inputProps={{
                autoComplete: "off",
                maxLength: 80,
                "data-testid": "dmt-beneficiary-name",
              }}
            />
            <SensitiveInput
              label="Account number"
              testId="dmt-beneficiary-account"
              value={account}
              onChange={(event) => {
                fields.clearError("account");
                setAccount(digitsOnly(event.target.value, 18));
              }}
              {...fields.fieldProps("account", { fallback: "9 to 18 digits" })}
              inputProps={{ inputMode: "numeric", autoComplete: "off", maxLength: 18 }}
            />
            <SensitiveInput
              label="Confirm account number"
              testId="dmt-beneficiary-account-confirm"
              value={confirm}
              onChange={(event) => {
                fields.clearError("confirm");
                setConfirm(digitsOnly(event.target.value, 18));
              }}
              {...fields.fieldProps("confirm", { fallback: "Re-enter the account number" })}
              inputProps={{ inputMode: "numeric", autoComplete: "off", maxLength: 18 }}
            />
            <SearchSelect
              label={msg.bankPicker}
              testId="dmt-beneficiary-bank"
              options={bankItems}
              value={bankItems.find(({ ifscPrefix }) => ifsc.startsWith(ifscPrefix)) ?? null}
              getOptionLabel={(item) => item.name}
              getOptionKey={(item) => item.ifscPrefix}
              onChange={(item) => {
                setIfsc(item?.ifscPrefix ?? "");
                fields.clearError("ifsc");
              }}
              loading={banks.isFetching}
              disablePortal
            />
            {banks.isError && (
              <Button testId="dmt-beneficiary-banks-retry" onClick={() => void banks.refetch()}>
                {msg.bankRetry}
              </Button>
            )}
            <TextField
              data-testid="dmt-beneficiary-ifsc-field"
              name="ifsc"
              label="IFSC"
              value={ifsc}
              onChange={(event) => {
                fields.clearError("ifsc");
                setIfsc(
                  event.target.value
                    .replace(/[^A-Za-z0-9]/g, "")
                    .toUpperCase()
                    .slice(0, 11),
                );
              }}
              error={fields.errorFor("ifsc") || notFound}
              helperText={
                fields.helperFor("ifsc") ??
                (notFound
                  ? "IFSC not found"
                  : lookup.currentData
                    ? `${lookup.currentData.bank}, ${lookup.currentData.branch}`
                    : lookup.isFetching
                      ? "Checking IFSC…"
                      : "11 characters, for example FICT0000001")
              }
              inputProps={{
                autoComplete: "off",
                maxLength: 11,
                "data-testid": "dmt-beneficiary-ifsc",
              }}
            />
            {lookup.isError && !notFound && (
              <Button
                testId="dmt-beneficiary-ifsc-retry"
                onClick={() => void lookup.refetch()}
                sx={{ gridColumn: "1 / -1" }}
              >
                Retry IFSC lookup
              </Button>
            )}
            <Stack direction="row" gap={1} flexWrap="wrap" sx={{ gridColumn: "1 / -1" }}>
              <Button
                testId="dmt-beneficiary-verify-add"
                type="submit"
                variant="contained"
                disabled={adding.isLoading}
              >
                Verify &amp; add
              </Button>
              <Button
                variant="outlined"
                testId="dmt-beneficiary-add-submit"
                disabled={adding.isLoading}
                onClick={() => {
                  const details = validatedDraft();
                  if (details) void save(details);
                }}
              >
                Add
              </Button>
            </Stack>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button testId="dmt-beneficiary-add-cancel" onClick={close} disabled={adding.isLoading}>
            Cancel
          </Button>
        </DialogActions>
      </Dialog>
      {draft && (
        <VerifyDialog
          sender={sender}
          draft={draft}
          onClose={close}
          onChanged={onChanged}
          onAdd={(ref) => void save(draft, ref)}
        />
      )}
    </>
  );
}

type VerifyProps = {
  sender: Sender;
  onClose: () => void;
  onChanged: () => void;
} & (
  | { beneficiary: Beneficiary; account: string; draft?: never }
  | { draft: Draft; onAdd: (verificationRef?: string) => void }
);

function VerifyDialog(props: VerifyProps) {
  const { sender, onClose, onChanged, draft } = props;
  const { name, bankName, ifsc } = props.draft ?? props.beneficiary;
  const accountNumber = props.draft ? props.draft.accountNumber : props.account;
  const [requestQuote, quoting] = useQuoteDmtMutation();
  const [fee, setFee] = useState<Quote>();
  const [tries, setTries] = useState(0);
  const payment = useDmtPayment(onChanged);
  const { money, outcome, attempt } = payment;

  useEffect(() => {
    const request = requestQuote({ body: { kind: "verify", senderMobile: sender.mobile } });
    void request.unwrap().then(setFee, () => {});
    return () => request.abort();
  }, [requestQuote, sender.mobile, tries]);

  function start() {
    if (!fee) return;
    if (draft && Date.parse(fee.expiresAt) <= Date.now()) {
      setFee(undefined);
      setTries((count) => count + 1);
      return;
    }
    payment.start({
      service: "bc",
      amount: fee.fee,
      details: {
        kind: "verify",
        senderMobile: sender.mobile,
        ...(props.draft
          ? { account: { name, accountNumber, ifsc } }
          : { beneficiaryId: props.beneficiary.id }),
      },
    });
  }

  const receipt = payment.result?.dmtReceipt;
  const ref = receipt?.verificationRef;
  const verifiedName = props.draft ? receipt?.beneficiaryName : props.beneficiary.verifiedName;
  const nameMismatch = Boolean(
    outcome === "success" && verifiedName && !sameName(name, verifiedName),
  );
  const accountRows = [
    { label: "Name", value: name },
    { label: "Bank", value: bankName },
    {
      label: "Account number",
      value: (
        <Box component="span" sx={monoSx}>
          {accountNumber}
        </Box>
      ),
    },
    {
      label: "IFSC",
      value: (
        <Box component="span" sx={monoSx}>
          {ifsc}
        </Box>
      ),
    },
  ];
  let actions: ResultDialogProps["actions"] | undefined;
  if ("onAdd" in props) {
    actions =
      outcome === "success"
        ? [
            ...(ref
              ? [{ id: "add", label: "Add beneficiary", onClick: () => props.onAdd(ref) }]
              : []),
            { id: "cancel", label: "Cancel", onClick: onClose, variant: "outlined" },
          ]
        : [
            ...(outcome === "failed"
              ? [
                  {
                    id: "add-unverified",
                    label: "Add without verifying",
                    onClick: () => props.onAdd(),
                  },
                ]
              : []),
            { id: "close", label: "Close", onClick: onClose, variant: "outlined" },
          ];
  }
  const overlay = money.dialogProps.open || payment.resultOpen || Boolean(payment.invoiceId);
  return (
    <>
      <Dialog
        testId={draft ? "dmt-beneficiary-verify-add-dialog" : "dmt-beneficiary-verify-dialog"}
        open={!overlay}
        fullWidth
        maxWidth="xs"
        aria-labelledby="dmt-verify-title"
        onClose={() => !money.pending && onClose()}
      >
        <DialogTitle id="dmt-verify-title">{draft ? "Verify & add" : "Verify account"}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            <KeyValueList rows={accountRows} />
            {fee && (
              <Typography>
                {draft
                  ? `A verification fee of ${amountLabel(fee.fee)} is charged even if you do not add the account.`
                  : `Verification fee ${amountLabel(fee.fee)}. It is debited from your wallet.`}
              </Typography>
            )}
            {quoting.isLoading && <Typography role="status">Getting the fee…</Typography>}
            {quoting.isError && (
              <Button
                testId="dmt-beneficiary-fee-retry"
                onClick={() => setTries((count) => count + 1)}
              >
                Retry fee quote
              </Button>
            )}
            {payment.localRetryError && (
              <Alert severity="error" data-testid="dmt-beneficiary-fee-error">
                {payment.localRetryError}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button testId="dmt-beneficiary-fee-cancel" onClick={onClose} disabled={money.pending}>
            Cancel
          </Button>
          <Button
            testId="dmt-beneficiary-fee-submit"
            variant="contained"
            onClick={start}
            disabled={!fee || money.pending}
          >
            {attempt ? "Retry verification" : "Continue to TPIN"}
          </Button>
        </DialogActions>
      </Dialog>
      <PaymentStatus
        payment={payment}
        quote={fee}
        verification
        title={nameMismatch ? "Account holder name differs" : undefined}
        onNew={onClose}
        onClose={onClose}
        actions={actions}
      >
        {outcome === "success" && nameMismatch && verifiedName && (
          <Alert severity="warning" data-testid="dmt-beneficiary-name-mismatch">
            Entered name: {name}. Bank account holder: {verifiedName}.
          </Alert>
        )}
        {outcome === "success" && draft && (
          <Stack spacing={1}>
            {!verifiedName && (
              <Typography
                variant="body2"
                role="status"
                data-testid="dmt-beneficiary-verify-loading"
              >
                Loading bank verification details…
              </Typography>
            )}
            <KeyValueList
              rows={[
                ...(verifiedName ? [{ label: "Bank account holder", value: verifiedName }] : []),
                { label: "Entered name", value: name },
                { label: "Bank", value: bankName },
                {
                  label: "Account number",
                  value: (
                    <Box component="span" sx={monoSx}>
                      {accountNumber}
                    </Box>
                  ),
                },
                {
                  label: "IFSC",
                  value: (
                    <Box component="span" sx={monoSx}>
                      {ifsc}
                    </Box>
                  ),
                },
                ...(fee ? [{ label: "Verification fee", value: amountLabel(fee.fee) }] : []),
              ]}
            />
          </Stack>
        )}
        {outcome === "success" && !draft && verifiedName && !nameMismatch && (
          <KeyValueList rows={[{ label: "Account holder name", value: verifiedName }]} />
        )}
      </PaymentStatus>
    </>
  );
}

function VerificationChip({ verified }: { verified: boolean }) {
  return (
    <Chip
      size="small"
      color={verified ? "success" : "default"}
      label={verified ? "Verified" : "Not verified"}
    />
  );
}

function Row({
  item,
  account,
  selected,
  onVerify,
  onDelete,
  onSelect,
}: {
  item: Beneficiary;
  account: string;
  selected: boolean;
  onVerify: () => void;
  onDelete: () => void;
  onSelect: () => void;
}) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const detailsId = useId();
  return (
    <Paper
      component="li"
      data-testid={`dmt-beneficiary-row-${item.id}`}
      variant="outlined"
      sx={{ px: 1, py: 0.5, ...(selected && { borderColor: "primary.main" }) }}
    >
      <Stack>
        <Stack
          component="label"
          direction="row"
          alignItems="center"
          sx={{ minWidth: 0, width: "100%", py: 0.5, cursor: "pointer" }}
        >
          <Radio
            data-testid="dmt-beneficiary-radio"
            name="dmt-beneficiary"
            checked={selected}
            onChange={onSelect}
            inputProps={
              {
                "aria-label": item.name,
                // Two accounts can share a name; the details tell them apart.
                "aria-describedby": detailsId,
                "data-testid": `dmt-beneficiary-select-${item.id}`,
              } as import("react").InputHTMLAttributes<HTMLInputElement>
            }
          />
          <Stack direction="row" alignItems="center" gap={1.25} sx={{ minWidth: 0, flex: 1 }}>
            <BankMark name={item.bankName} code={item.ifsc} size="medium" />
            <Stack sx={{ minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>
              <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                <Typography fontWeight={600}>{item.name}</Typography>
                <VerificationChip verified={item.verified} />
              </Stack>
              <Box id={detailsId}>
                <Typography variant="body2" color="text.secondary">
                  {item.bankName}
                </Typography>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: {
                      xs: "minmax(0, 1fr)",
                      sm: "minmax(0, 3fr) minmax(0, 2fr)",
                    },
                    columnGap: 2,
                  }}
                >
                  <Typography variant="body2">
                    {msg.account}{" "}
                    <Box component="span" sx={monoSx}>
                      {account}
                    </Box>
                  </Typography>
                  <Typography variant="body2">
                    {msg.ifsc}{" "}
                    <Box component="span" sx={monoSx}>
                      {item.ifsc}
                    </Box>
                  </Typography>
                </Box>
              </Box>
              {item.verifiedName && (
                <Typography variant="body2">Account holder {item.verifiedName}</Typography>
              )}
            </Stack>
          </Stack>
        </Stack>
        <Stack
          direction="row"
          flexWrap="wrap"
          gap={0.5}
          sx={{ borderTop: 1, borderColor: "divider", pt: 0.5 }}
        >
          {!item.verified && (
            <Button
              size="small"
              testId={`dmt-beneficiary-verify-${item.id}`}
              onClick={onVerify}
              aria-label={`Verify account ${item.name}`}
              aria-describedby={detailsId}
            >
              Verify account
            </Button>
          )}
          <Button
            size="small"
            color="error"
            testId={`dmt-beneficiary-delete-${item.id}`}
            onClick={onDelete}
            aria-label={`Delete ${item.name}`}
            aria-describedby={detailsId}
            sx={{ ml: "auto" }}
          >
            Delete
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}

const pageSize = 3;

export function Beneficiaries({
  sender,
  selectedId,
  onSelect,
  onSenderChanged,
  accounts,
  onAccountAdded,
  error,
}: {
  sender: Sender;
  selectedId?: string;
  onSelect: (item: Beneficiary | undefined) => void;
  onSenderChanged: () => void;
  accounts: Record<string, string>;
  onAccountAdded: (id: string, account: string) => void;
  error?: string;
}) {
  const query = useListDmtBeneficiariesQuery(
    { body: { mobile: sender.mobile } },
    { refetchOnMountOrArgChange: true },
  );
  const [remove, removing] = useDeleteDmtBeneficiaryMutation();
  const [adding, setAdding] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<Beneficiary>();
  const [deleting, setDeleting] = useState<Beneficiary>();
  const [searching, setSearching] = useState(false);
  const [page, setPage] = useState(1);
  const items = query.currentData?.items ?? [];
  const verifying =
    verifyTarget && (items.find(({ id }) => id === verifyTarget.id) ?? verifyTarget);
  const account = (item: Beneficiary) =>
    item.accountNumber ?? accounts[item.id] ?? item.accountMasked;
  const details = (item: Beneficiary) => `${item.bankName} · ${account(item)} · ${item.ifsc}`;
  const showList = items.length <= 5 || !searching;
  const pageCount = Math.ceil(items.length / pageSize);
  const currentPage = Math.max(1, Math.min(page, pageCount));

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove({ id: deleting.id }).unwrap();
      if (selectedId === deleting.id) onSelect(undefined);
      void query.refetch();
    } catch {
      // The API store publishes the failure.
    } finally {
      setDeleting(undefined);
    }
  }

  return (
    <>
      <Stack spacing={1.5} sx={{ width: "100%" }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ sm: "center" }}
          spacing={1}
          sx={{ width: "100%" }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <SearchSelect
              label="Search beneficiaries"
              testId="dmt-beneficiary-search"
              value={items.find(({ id }) => id === selectedId) ?? null}
              onChange={(item) => {
                setSearching(false);
                onSelect(item ?? undefined);
              }}
              options={items}
              getOptionLabel={(item) => item.name}
              getOptionKey={(item) => item.id}
              getOptionSearchText={(item) => `${item.name} ${details(item)}`}
              renderOption={(item) => ({
                primary: item.name,
                secondary: details(item),
                icon: <BankMark name={item.bankName} code={item.ifsc} size="small" />,
                chip: <VerificationChip verified={item.verified} />,
              })}
              onInputChange={(text) => setSearching(Boolean(text.trim()))}
              loading={query.isLoading}
              noOptionsText="No matching beneficiaries"
              disablePortal
            />
          </Box>
          <Button
            testId="dmt-beneficiary-add"
            variant="outlined"
            onClick={() => setAdding(true)}
            sx={{ flexShrink: 0 }}
          >
            Add beneficiary
          </Button>
        </Stack>
        {query.isLoading ? (
          <Typography role="status" data-testid="dmt-beneficiary-loading">
            Loading beneficiaries…
          </Typography>
        ) : query.isError && !query.currentData ? (
          <EmptyState testId="dmt-beneficiary-error" title="Beneficiaries unavailable">
            <Button
              testId="dmt-beneficiary-retry"
              onClick={() => void query.refetch()}
              variant="outlined"
            >
              Retry
            </Button>
          </EmptyState>
        ) : !items.length ? (
          <EmptyState
            testId="dmt-beneficiary-empty"
            title="No beneficiaries yet"
            description="Add a bank account to send money to this customer."
            actionLabel="Add beneficiary"
            onAction={() => setAdding(true)}
          />
        ) : (
          showList && (
            <Stack
              component="ul"
              spacing={0.75}
              aria-label="Saved beneficiaries"
              data-testid="dmt-beneficiary-list"
              sx={{ m: 0, p: 0, listStyle: "none" }}
            >
              {items.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  account={account(item)}
                  selected={item.id === selectedId}
                  onSelect={() => onSelect(item)}
                  onVerify={() => setVerifyTarget(item)}
                  onDelete={() => setDeleting(item)}
                />
              ))}
            </Stack>
          )
        )}
        {showList && pageCount > 1 && (
          <PaginationBar
            page={currentPage - 1}
            rowsPerPage={pageSize}
            total={items.length}
            onPageChange={(nextPage) => setPage(nextPage + 1)}
            label="Beneficiaries pagination"
            testId="dmt-beneficiary-pagination"
          />
        )}
        {error && (
          <FormHelperText role="alert" data-testid="dmt-beneficiary-selection-error" error>
            {error}
          </FormHelperText>
        )}
      </Stack>
      {adding && (
        <AddBeneficiary
          sender={sender}
          onClose={() => setAdding(false)}
          onChanged={onSenderChanged}
          onAdded={(item, number, select) => {
            onAccountAdded(item.id, number);
            if (select) onSelect(item);
            setAdding(false);
            setSearching(false);
            setPage(1);
            void query.refetch();
          }}
        />
      )}
      {verifying && (
        <VerifyDialog
          key={verifying.id}
          sender={sender}
          beneficiary={verifying}
          account={account(verifying)}
          onClose={() => setVerifyTarget(undefined)}
          onChanged={() => {
            void query.refetch();
            onSenderChanged();
          }}
        />
      )}
      {deleting && (
        <Dialog
          open
          fullWidth
          maxWidth="xs"
          aria-labelledby="dmt-delete-title"
          testId="dmt-beneficiary-delete-dialog"
          onClose={() => setDeleting(undefined)}
        >
          <DialogTitle id="dmt-delete-title">Delete beneficiary</DialogTitle>
          <DialogContent dividers>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              Delete {deleting.name} ({account(deleting)})? This cannot be undone.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button testId="dmt-beneficiary-delete-keep" onClick={() => setDeleting(undefined)}>
              Keep
            </Button>
            <Button
              color="error"
              testId="dmt-beneficiary-delete-submit"
              variant="contained"
              disabled={removing.isLoading}
              onClick={() => void confirmDelete()}
            >
              Delete beneficiary
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
