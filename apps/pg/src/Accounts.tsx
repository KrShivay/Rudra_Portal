import { useState, type FormEvent } from "react";
import { TextField } from "@mui/material";
import {
  useAddPgAccountMutation,
  useListPgAccountsQuery,
  useSetPgAccountStatusMutation,
  useVerifyPgAccountMutation,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  formColumnSx,
  Alert,
  Button,
  EmptyState,
  formatIst,
  Panel,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { accountLabel, type Account } from "./pg";

const emptyForm = { holderName: "", accountNumber: "", ifsc: "" };
type Action = { kind: "otp" | "status"; account: Account };

export function Accounts() {
  const accounts = useListPgAccountsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [add, adding] = useAddPgAccountMutation();
  const [verify, verifying] = useVerifyPgAccountMutation();
  const [changeStatus, changing] = useSetPgAccountStatusMutation();
  const [form, setForm] = useState(emptyForm);
  const [action, setAction] = useState<Action>();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = adding.isLoading || verifying.isLoading || changing.isLoading;

  function open(next: Action | undefined) {
    setAction(next);
    setError("");
    setNotice("");
    setCode("");
  }

  async function register(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    const holderName = form.holderName.trim();
    const ifsc = form.ifsc.toUpperCase();
    if (
      holderName.length < 2 ||
      !/^\d{6,18}$/.test(form.accountNumber) ||
      !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)
    ) {
      setError("Enter the account holder name, a valid account number and IFSC.");
      return;
    }
    try {
      const account = await add({ body: { ...form, holderName, ifsc } }).unwrap();
      setForm(emptyForm);
      if (account.status === "pending") open({ kind: "otp", account });
      else setNotice("This beneficiary is already registered.");
    } catch (failure) {
      setError(describeApiError(failure).message);
    } finally {
      adding.reset();
    }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!action) return;
    setError("");
    if (!/^\d{6}$/.test(code)) {
      setError(`Enter the six-digit ${action.kind === "otp" ? "OTP" : "TPIN"}.`);
      return;
    }
    setCode("");
    try {
      if (action.kind === "otp") {
        await verify({ id: action.account.id, body: { otp: code } }).unwrap();
        open(undefined);
        setNotice("Beneficiary verified.");
      } else {
        const status = action.account.status === "active" ? "inactive" : "active";
        await changeStatus({
          id: action.account.id,
          "idempotency-key": crypto.randomUUID(),
          body: { status, tpin: code },
        }).unwrap();
        open(undefined);
        setNotice(status === "active" ? "Beneficiary activated." : "Beneficiary deactivated.");
      }
    } catch (failure) {
      setError(describeApiError(failure).message);
    } finally {
      verifying.reset();
      changing.reset();
    }
  }

  return (
    <Stack spacing={2}>
      <Panel title="Settlement accounts">
        <Stack spacing={2}>
          {notice && <Alert severity="success">{notice}</Alert>}
          {accounts.isError && (
            <EmptyState title="Settlement accounts unavailable">
              <Button onClick={() => void accounts.refetch()}>Retry</Button>
            </EmptyState>
          )}
          {accounts.isLoading && (
            <Typography role="status">Loading settlement accounts…</Typography>
          )}
          {accounts.currentData?.items.length === 0 && (
            <EmptyState title="No settlement accounts" />
          )}
          {accounts.currentData?.items.map((account) => (
            <Stack key={account.id} direction="row" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography sx={{ mr: "auto" }}>
                {accountLabel(account)} · {account.ifsc}
              </Typography>
              <StatusBadge
                status={account.status === "active" ? "success" : "neutral"}
                label={account.status}
              />
              <Button
                size="small"
                disabled={busy}
                onClick={() =>
                  open({ kind: account.status === "pending" ? "otp" : "status", account })
                }
              >
                {account.status === "pending"
                  ? "Verify OTP"
                  : account.status === "active"
                    ? "Deactivate"
                    : "Activate"}
              </Button>
            </Stack>
          ))}
        </Stack>
      </Panel>
      <Panel
        title={
          action
            ? action.kind === "otp"
              ? "Verify beneficiary"
              : "Confirm status change"
            : "Add beneficiary"
        }
      >
        {action ? (
          <Stack
            sx={{ ...formColumnSx, display: "flex" }}
            component="form"
            autoComplete="off"
            spacing={2}
            onSubmit={(event) => void confirm(event)}
          >
            <Typography>{accountLabel(action.account)}</Typography>
            <TextField
              label={action.kind === "otp" ? "Beneficiary OTP" : "TPIN"}
              type="password"
              autoComplete="off"
              value={code}
              disabled={busy}
              inputProps={{ inputMode: "numeric", maxLength: 6 }}
              onChange={(event) => setCode(event.target.value)}
              helperText={
                action.kind === "otp" && action.account.otpExpiresAt
                  ? `Code expires at ${formatIst(action.account.otpExpiresAt)}`
                  : undefined
              }
            />
            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction="row" gap={1}>
              <Button disabled={busy} onClick={() => open(undefined)}>
                {action.kind === "otp" ? "Back to add beneficiary" : "Cancel"}
              </Button>
              <Button type="submit" variant="contained" disabled={busy}>
                Confirm
              </Button>
            </Stack>
          </Stack>
        ) : (
          <Stack
            sx={{ ...formColumnSx, display: "flex" }}
            component="form"
            autoComplete="off"
            spacing={2}
            onSubmit={(event) => void register(event)}
          >
            <TextField
              label="Account holder name"
              autoComplete="off"
              value={form.holderName}
              inputProps={{ maxLength: 100 }}
              disabled={busy}
              onChange={(event) => setForm({ ...form, holderName: event.target.value })}
            />
            <TextField
              label="Account number"
              autoComplete="off"
              value={form.accountNumber}
              inputProps={{ inputMode: "numeric", maxLength: 18 }}
              disabled={busy}
              onChange={(event) => setForm({ ...form, accountNumber: event.target.value })}
            />
            <TextField
              label="IFSC"
              autoComplete="off"
              value={form.ifsc}
              inputProps={{ maxLength: 11 }}
              disabled={busy}
              onChange={(event) => setForm({ ...form, ifsc: event.target.value.toUpperCase() })}
            />
            {error && <Alert severity="error">{error}</Alert>}
            <Button type="submit" variant="contained" disabled={busy}>
              Request verification OTP
            </Button>
          </Stack>
        )}
      </Panel>
    </Stack>
  );
}
