import { useEffect, useState } from "react";
import { useStore } from "react-redux";
import { useNavigate } from "react-router-dom";
import { DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { deleteSettlementAccount, type createApiStore } from "@rd/api-client";
import { describeApiError, useSessionActions } from "@rd/platform";
import {
  BankMark,
  Box,
  Button,
  Chip,
  Dialog,
  EmptyState,
  Paper,
  Stack,
  TpinDialog,
  Typography,
  useToast,
} from "@rd/ui";
import { AddAccount } from "./AddAccount";
import {
  accountLabel,
  availableFrom,
  errorCode,
  isCoolingDown,
  useAccountAvailability,
  type Account,
  type AccountsData,
} from "./settlement";

export function Accounts({
  data,
  onAdded,
  onDeleted,
  onBusyChange,
}: {
  data: AccountsData;
  onAdded: (account: Account) => void;
  onDeleted: (id: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<Account>();
  const [key, setKey] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [tpinError, setTpinError] = useState<{ error: string; attemptsLeft?: number }>();
  const store = useStore() as ReturnType<typeof createApiStore>;
  const { notify } = useToast();
  const { refresh } = useSessionActions();
  const navigate = useNavigate();
  const active = data.items.filter(({ status }) => status === "active");
  const deleted = data.items.filter(({ status }) => status === "deleted");
  const atLimit = active.length >= data.limits.maxAccounts;
  const deleteOpen = Boolean(target);
  useAccountAvailability(active);
  useEffect(() => {
    if (adding) return;
    onBusyChange(deleteOpen);
    return () => onBusyChange(false);
  }, [adding, deleteOpen, onBusyChange]);

  function cancelDelete() {
    if (deleting) return;
    setTarget(undefined);
    setKey(undefined);
    setTpinError(undefined);
  }

  async function remove(tpin: string) {
    if (!target || !key || deleting) return;
    setDeleting(true);
    try {
      const task = store.dispatch(
        deleteSettlementAccount({ id: target.id, "idempotency-key": key, body: { tpin } }),
      );
      tpin = "";
      await task;
      onDeleted(target.id);
      cancelDelete();
    } catch (error) {
      const code = errorCode(error);
      if (code === "TPIN_INVALID") {
        const { attemptsLeft } = (error as { data: { attemptsLeft?: number } }).data;
        setTpinError({ error: "Incorrect TPIN.", attemptsLeft });
      } else if (code === "TPIN_SETUP_REQUIRED") {
        cancelDelete();
        void refresh();
        void navigate("/setup", { replace: true });
      } else {
        notify({ message: describeApiError(error).message });
        if (code === "TPIN_LOCKED" || code === "ACCOUNT_NOT_FOUND") cancelDelete();
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      {adding ? (
        <AddAccount
          onCancel={() => setAdding(false)}
          onAdded={(account) => {
            onAdded(account);
            setAdding(false);
          }}
          onBusyChange={onBusyChange}
        />
      ) : (
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1}>
            <Typography component="h2" variant="h3">
              Active accounts
            </Typography>
            <Stack alignItems={{ xs: "start", sm: "end" }} spacing={0.5}>
              <Button
                variant="contained"
                disabled={atLimit || deleteOpen}
                aria-describedby={atLimit ? "settlement-account-limit" : undefined}
                onClick={() => setAdding(true)}
              >
                Add account
              </Button>
              {atLimit && (
                <Typography id="settlement-account-limit" variant="body2" color="text.secondary">
                  You can have up to {data.limits.maxAccounts} active accounts. Delete one to add
                  another.
                </Typography>
              )}
            </Stack>
          </Stack>
          {active.length ? (
            <Stack component="ul" spacing={1} sx={{ listStyle: "none", p: 0, m: 0 }}>
              {active.map((account) => (
                <Paper component="li" variant="outlined" key={account.id} sx={{ p: 2 }}>
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    alignItems={{ xs: "start", sm: "center" }}
                    justifyContent="space-between"
                    gap={1}
                  >
                    <AccountDetails account={account} />
                    <Stack direction={{ xs: "column", md: "row" }} alignItems="start" gap={1}>
                      {isCoolingDown(account) && (
                        <Chip
                          label={availableFrom(account)}
                          color="warning"
                          size="small"
                          variant="outlined"
                        />
                      )}
                      <Button
                        color="error"
                        disabled={deleteOpen}
                        onClick={() => setTarget(account)}
                      >
                        Delete
                      </Button>
                    </Stack>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          ) : (
            <EmptyState title="No active accounts" />
          )}
          <Box component="details">
            <Typography component="summary" fontWeight={700} sx={{ cursor: "pointer" }}>
              Deleted accounts ({deleted.length})
            </Typography>
            {deleted.length ? (
              <Stack component="ul" spacing={1}>
                {deleted.map((account) => (
                  <Box component="li" key={account.id}>
                    <AccountDetails account={account} />
                  </Box>
                ))}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">
                No deleted accounts.
              </Typography>
            )}
          </Box>
        </Stack>
      )}
      <Dialog
        open={deleteOpen && !key}
        onClose={cancelDelete}
        aria-labelledby="delete-account-title"
      >
        <DialogTitle id="delete-account-title">Delete account?</DialogTitle>
        <DialogContent>
          <Typography>{target && accountLabel(target)}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={cancelDelete}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => setKey(crypto.randomUUID())}>
            Continue to TPIN
          </Button>
        </DialogActions>
      </Dialog>
      <TpinDialog
        open={deleteOpen && Boolean(key)}
        title="Confirm deletion with TPIN"
        onCancel={cancelDelete}
        onSubmit={(tpin) => void remove(tpin)}
        busy={deleting}
        {...tpinError}
      />
    </Paper>
  );
}

function AccountDetails({ account }: { account: Account }) {
  return (
    <Stack direction="row" alignItems="center" gap={1.5} sx={{ minWidth: 0 }}>
      <BankMark name={account.bankName} code={account.ifsc} size="medium" />
      <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
        <Typography fontWeight={700}>{account.holderName}</Typography>
        <Typography variant="body2" color="text.secondary">
          {account.bankName} · {account.ifsc} · {account.accountNumber}
        </Typography>
      </Box>
    </Stack>
  );
}
