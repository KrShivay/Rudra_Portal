import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormHelperText,
  Pagination,
  Radio,
  TextField,
} from "@mui/material";
import {
  useAddDmtBeneficiaryMutation,
  useDeleteDmtBeneficiaryMutation,
  useListDmtBeneficiariesQuery,
  useLookupDmtIfscQuery,
  useQuoteDmtMutation,
} from "@rd/api-client";
import {
  formColumnSx,
  BankMark,
  Box,
  Button,
  Chip,
  EmptyState,
  Paper,
  SearchSelect,
  Stack,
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
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [draft, setDraft] = useState<Draft>();
  const [add, adding] = useAddDmtBeneficiaryMutation();
  const saving = useRef(false);
  const validIfsc = ifscPattern.test(ifsc);
  const lookup = useLookupDmtIfscQuery({ ifsc }, { skip: !validIfsc });
  const notFound = validIfsc && (lookup.error as { status?: unknown } | undefined)?.status === 404;

  function validatedDraft(): Draft | undefined {
    const problems = {
      name: name.trim() ? undefined : "Enter the beneficiary's name.",
      ...accountError(account, confirm),
      ifsc: validIfsc ? undefined : "Enter the 11-character IFSC.",
    };
    setErrors(problems);
    if (Object.values(problems).some(Boolean) || !lookup.currentData) {
      if (notFound && !problems.ifsc) setErrors({ ...problems, ifsc: "IFSC not found." });
      return;
    }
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
      const fields = (error as { data?: { fieldErrors?: Record<string, string> } }).data
        ?.fieldErrors;
      if (fields?.name || fields?.accountNumber || fields?.ifsc) {
        setDraft(undefined);
        setErrors({ name: fields.name, account: fields.accountNumber, ifsc: fields.ifsc });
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
      <Dialog open={!draft} fullWidth maxWidth="sm" aria-labelledby="dmt-add-title" onClose={close}>
        <DialogTitle id="dmt-add-title">Add beneficiary</DialogTitle>
        <DialogContent dividers>
          <Box
            component="form"
            noValidate
            onSubmit={submit}
            aria-label="Add beneficiary"
            sx={{
              ...formColumnSx,
              gap: 2,
            }}
          >
            <TextField
              label="Beneficiary name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              error={Boolean(errors.name)}
              helperText={errors.name}
              inputProps={{ autoComplete: "off", maxLength: 80 }}
            />
            <TextField
              label="Account number"
              value={account}
              onChange={(event) => setAccount(digitsOnly(event.target.value, 18))}
              error={Boolean(errors.account)}
              helperText={errors.account}
              inputProps={{ inputMode: "numeric", autoComplete: "off", maxLength: 18 }}
            />
            <TextField
              label="Confirm account number"
              value={confirm}
              onChange={(event) => setConfirm(digitsOnly(event.target.value, 18))}
              error={Boolean(errors.confirm)}
              helperText={errors.confirm}
              inputProps={{ inputMode: "numeric", autoComplete: "off", maxLength: 18 }}
            />
            <TextField
              label="IFSC"
              value={ifsc}
              onChange={(event) => {
                setErrors((previous) => ({ ...previous, ifsc: undefined }));
                setIfsc(
                  event.target.value
                    .replace(/[^A-Za-z0-9]/g, "")
                    .toUpperCase()
                    .slice(0, 11),
                );
              }}
              error={Boolean(errors.ifsc) || notFound}
              helperText={
                errors.ifsc ??
                (notFound
                  ? "IFSC not found"
                  : lookup.currentData
                    ? `${lookup.currentData.bank}, ${lookup.currentData.branch}`
                    : lookup.isFetching
                      ? "Checking IFSC…"
                      : "11 characters, for example FICT0000001")
              }
              inputProps={{ autoComplete: "off", maxLength: 11 }}
            />
            {lookup.isError && !notFound && (
              <Button onClick={() => void lookup.refetch()} sx={{ gridColumn: "1 / -1" }}>
                Retry IFSC lookup
              </Button>
            )}
            <Stack direction="row" gap={1} flexWrap="wrap" sx={{ gridColumn: "1 / -1" }}>
              <Button type="submit" variant="contained" disabled={adding.isLoading}>
                Verify &amp; add
              </Button>
              <Button
                variant="outlined"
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
          <Button onClick={close} disabled={adding.isLoading}>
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
  let actions: ResultDialogProps["actions"] | undefined;
  if ("onAdd" in props) {
    actions =
      outcome === "success"
        ? [
            ...(ref ? [{ label: "Add beneficiary", onClick: () => props.onAdd(ref) }] : []),
            { label: "Cancel", onClick: onClose, variant: "outlined" },
          ]
        : [
            ...(outcome === "failed"
              ? [{ label: "Add without verifying", onClick: () => props.onAdd() }]
              : []),
            { label: "Close", onClick: onClose, variant: "outlined" },
          ];
  }
  const overlay = money.dialogProps.open || payment.resultOpen || Boolean(payment.invoiceId);
  return (
    <>
      <Dialog
        open={!overlay}
        fullWidth
        maxWidth="xs"
        aria-labelledby="dmt-verify-title"
        onClose={() => !money.pending && onClose()}
      >
        <DialogTitle id="dmt-verify-title">{draft ? "Verify & add" : "Verify account"}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            {!draft && <Typography>{name}</Typography>}
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
              {bankName} · {accountNumber} · {ifsc}
            </Typography>
            {fee && (
              <Typography>
                {draft
                  ? `A verification fee of ${amountLabel(fee.fee)} is charged even if you do not add the account.`
                  : `Verification fee ${amountLabel(fee.fee)}. It is debited from your wallet.`}
              </Typography>
            )}
            {quoting.isLoading && <Typography role="status">Getting the fee…</Typography>}
            {quoting.isError && (
              <Button onClick={() => setTries((count) => count + 1)}>Retry fee quote</Button>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={money.pending}>
            Cancel
          </Button>
          <Button variant="contained" onClick={start} disabled={!fee || money.pending}>
            {attempt ? "Retry verification" : "Continue to TPIN"}
          </Button>
        </DialogActions>
      </Dialog>
      <PaymentStatus
        payment={payment}
        quote={fee}
        verification
        onNew={onClose}
        onClose={onClose}
        actions={actions}
      >
        {outcome === "success" && draft && (
          <Stack spacing={0.5}>
            {verifiedName ? (
              <Typography
                variant="body2"
                fontWeight={600}
                color={sameName(name, verifiedName) ? undefined : "warning.main"}
              >
                Bank account holder: {verifiedName}
                {!sameName(name, verifiedName) && " (different from the entered name)"}
              </Typography>
            ) : (
              <Typography variant="body2" role="status">
                Loading bank verification details…
              </Typography>
            )}
            <Typography variant="body2">Entered name: {name}</Typography>
            <Typography variant="body2">Account number: {accountNumber}</Typography>
            <Typography variant="body2">IFSC: {ifsc}</Typography>
            <Typography variant="body2">Bank: {bankName}</Typography>
            {fee && (
              <Typography variant="body2">Verification fee: {amountLabel(fee.fee)}</Typography>
            )}
          </Stack>
        )}
        {outcome === "success" && !draft && verifiedName && (
          <Typography variant="body2">
            Account holder name: {verifiedName}.
            {sameName(name, verifiedName)
              ? ""
              : ` This is different from the name you entered (${name}).`}
          </Typography>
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
  return (
    <Paper component="li" variant="outlined" sx={{ px: 1, py: 0.5 }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ sm: "center" }}
      >
        <Stack
          component="label"
          direction="row"
          alignItems="center"
          sx={{ minWidth: 0, cursor: "pointer" }}
        >
          <Radio
            name="dmt-beneficiary"
            checked={selected}
            onChange={onSelect}
            inputProps={{ "aria-label": item.name }}
          />
          <Stack direction="row" alignItems="center" gap={1.25} sx={{ minWidth: 0 }}>
            <BankMark name={item.bankName} code={item.ifsc} size="medium" />
            <Stack sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
              <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                <Typography fontWeight={600}>{item.name}</Typography>
                <VerificationChip verified={item.verified} />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {item.bankName} · {account} · {item.ifsc}
              </Typography>
              {item.verifiedName && (
                <Typography variant="body2">Account holder {item.verifiedName}</Typography>
              )}
            </Stack>
          </Stack>
        </Stack>
        <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ pl: { xs: 4, sm: 0 } }}>
          {!item.verified && (
            <Button size="small" onClick={onVerify} aria-label={`Verify account ${item.name}`}>
              Verify account
            </Button>
          )}
          <Button size="small" color="error" onClick={onDelete} aria-label={`Delete ${item.name}`}>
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
      <Stack spacing={1.5}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ sm: "center" }}
          spacing={1}
        >
          <SearchSelect
            label="Search beneficiaries"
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
          <Button variant="outlined" onClick={() => setAdding(true)} sx={{ flexShrink: 0 }}>
            Add beneficiary
          </Button>
        </Stack>
        {query.isLoading ? (
          <Typography role="status">Loading beneficiaries…</Typography>
        ) : query.isError && !query.currentData ? (
          <EmptyState title="Beneficiaries unavailable">
            <Button onClick={() => void query.refetch()} variant="outlined">
              Retry
            </Button>
          </EmptyState>
        ) : !items.length ? (
          <EmptyState title="No beneficiaries yet" />
        ) : (
          showList && (
            <Stack
              component="ul"
              spacing={0.75}
              aria-label="Saved beneficiaries"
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
          <Pagination
            count={pageCount}
            page={currentPage}
            size="small"
            onChange={(_, value) => setPage(value)}
          />
        )}
        {error && (
          <FormHelperText role="alert" error>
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
          onClose={() => setDeleting(undefined)}
        >
          <DialogTitle id="dmt-delete-title">Delete beneficiary</DialogTitle>
          <DialogContent dividers>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              Delete {deleting.name} ({account(deleting)})? This cannot be undone.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDeleting(undefined)}>Keep</Button>
            <Button
              color="error"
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
