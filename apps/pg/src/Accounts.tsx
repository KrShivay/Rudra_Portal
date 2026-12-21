import { useRef, useState } from "react";
import { MenuItem } from "@mui/material";
import {
  useAddPgAccountMutation,
  useAddPgCustomerAccountMutation,
  useLookupPgIfscMutation,
  useVerifyPgBankAccountMutation,
  useVerifyPgCustomerBankAccountMutation,
  type LookupPgIfscApiResponse,
  type VerifyPgBankAccountApiResponse,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  isUnresolvedMoneyError,
  useLeaveGuard,
} from "@rd/platform";
import { Button, KeyValueList, Panel, Stack, TpinDialog, Typography, useToast } from "@rd/ui";
import { PgField, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import type { Account } from "./pg";

const validIfsc = (value: string) => /^[A-Z]{4}[A-Z0-9]{7}$/.test(value);
const bankFields = {
  ifsc: "ifsc",
  accountNumber: "accountNumber",
  accountType: "accountType",
  verificationId: "accountNumber",
} as const;

export function Accounts({
  customerId,
  onAdded,
  onBack,
  onUnresolved,
}: {
  customerId?: string;
  onAdded?: (account: Account) => void;
  onBack?: () => void;
  onUnresolved?: (unresolved: boolean) => void;
}) {
  const msg = usePgMessages();
  const { notify } = useToast();
  const form = usePgForm<"ifsc" | "accountNumber" | "accountType">();
  const [ifsc, setIfsc] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountType, setAccountType] = useState<"" | "savings" | "current">("");
  const [bank, setBank] = useState<LookupPgIfscApiResponse>();
  const [preview, setPreview] = useState<VerifyPgBankAccountApiResponse>();
  const [confirming, setConfirming] = useState(false);
  const [pinError, setPinError] = useState<string>();
  const [unresolved, setUnresolved] = useState(false);
  const key = useRef<string>();
  const submitting = useRef(false);
  const [lookup, looking] = useLookupPgIfscMutation();
  const [verify, verifying] = useVerifyPgBankAccountMutation();
  const [verifyCustomer, verifyingCustomer] = useVerifyPgCustomerBankAccountMutation();
  const [add, adding] = useAddPgAccountMutation();
  const [addCustomer, addingCustomer] = useAddPgCustomerAccountMutation();
  const busy =
    looking.isLoading ||
    verifying.isLoading ||
    verifyingCustomer.isLoading ||
    adding.isLoading ||
    addingCustomer.isLoading;
  const guard = useLeaveGuard(
    !customerId && Boolean(ifsc || accountNumber || accountType || busy),
    {
      title: msg.leaveTitle,
      message: unresolved ? msg.unresolved : msg.leaveMessage,
      stayLabel: msg.stay,
      leaveLabel: msg.leave,
      blockSearch: true,
    },
  );

  async function findBank() {
    if (!validIfsc(ifsc)) {
      form.setFieldError("ifsc", msg.ifscInvalid);
      return;
    }
    try {
      setBank(await lookup({ body: { ifsc } }).unwrap());
    } catch (error) {
      form.fail(error, bankFields);
    } finally {
      looking.reset();
    }
  }

  async function checkAccount() {
    if (
      !form.validate(() => ({
        ifsc: validIfsc(ifsc) ? undefined : msg.ifscInvalid,
        accountNumber: /^[A-Za-z0-9]{6,40}$/.test(accountNumber)
          ? undefined
          : msg.accountNumberInvalid,
        accountType: accountType ? undefined : msg.accountTypeRequired,
      })) ||
      !accountType
    )
      return;

    const body = { ifsc, accountNumber, accountType };
    try {
      if (bank?.ifsc !== ifsc) setBank(await lookup({ body: { ifsc } }).unwrap());
      const result = await (
        customerId ? verifyCustomer({ customerId, body }) : verify({ body })
      ).unwrap();
      setPreview(result);
      key.current = crypto.randomUUID();
      notify({ message: result.message });
    } catch (error) {
      form.fail(error, bankFields);
    } finally {
      looking.reset();
      verifying.reset();
      verifyingCustomer.reset();
    }
  }

  async function confirm(tpin: string) {
    if (!preview || !key.current || submitting.current) return;
    if (!unresolved && Date.parse(preview.expiresAt) <= Date.now()) {
      setConfirming(false);
      setPreview(undefined);
      form.setFieldError("accountNumber", msg.verificationExpired);
      return;
    }
    submitting.current = true;
    setPinError(undefined);
    try {
      const input = {
        "idempotency-key": key.current,
        body: { tpin, verificationId: preview.verificationId },
      };
      const result = await (
        customerId ? addCustomer({ ...input, customerId }) : add(input)
      ).unwrap();
      setConfirming(false);
      setPreview(undefined);
      setIfsc("");
      setBank(undefined);
      setAccountNumber("");
      setAccountType("");
      setUnresolved(false);
      onUnresolved?.(false);
      notify({ message: result.message });
      onAdded?.(result);
    } catch (error) {
      const fields = extractFieldErrors(error);
      const code = (error as { data?: { code?: string } }).data?.code;
      if (fields?.tpin || code === "TPIN_INVALID") {
        setPinError(fields?.tpin ?? describeApiError(error).message);
        return;
      }
      setConfirming(false);
      if (isUnresolvedMoneyError(error) || code === "REQUEST_IN_PROGRESS") {
        setUnresolved(true);
        onUnresolved?.(true);
        form.setProblem({ message: msg.unresolved, pending: true });
      } else {
        setUnresolved(false);
        onUnresolved?.(false);
        if (code === "PG_VERIFICATION_EXPIRED" || fields?.verificationId) {
          setPreview(undefined);
          form.setFieldError("accountNumber", fields?.verificationId ?? msg.verificationExpired);
        } else {
          if (fields) setPreview(undefined);
          form.fail(error, bankFields);
        }
      }
    } finally {
      submitting.current = false;
      adding.reset();
      addingCustomer.reset();
    }
  }

  return (
    <Panel testId="pg-account-add" title={msg.addAccount}>
      <Stack spacing={2}>
        {preview ? (
          <>
            <KeyValueList
              rows={[
                { label: msg.holder, value: preview.holderName },
                { label: msg.bank, value: preview.bankName },
                { label: msg.accountNumber, value: preview.accountNumber },
                { label: msg.ifsc, value: preview.ifsc },
                { label: msg.accountType, value: msg[preview.accountType] },
              ]}
            />
            <Stack direction="row" gap={1}>
              {!unresolved && (
                <Button
                  testId="pg-account-edit"
                  disabled={busy}
                  onClick={() => setPreview(undefined)}
                >
                  {msg.edit}
                </Button>
              )}
              <Button
                testId="pg-account-confirm"
                variant="contained"
                disabled={busy}
                onClick={() => {
                  setPinError(undefined);
                  setConfirming(true);
                }}
              >
                {unresolved ? msg.retry : msg.confirmAccount}
              </Button>
            </Stack>
          </>
        ) : (
          <Stack
            data-testid="pg-account-form"
            component="form"
            noValidate
            autoComplete="off"
            ref={form.formRef}
            spacing={2}
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void checkAccount();
            }}
          >
            <Stack
              direction={{ xs: "column", sm: "row" }}
              gap={1}
              alignItems={{ sm: "flex-start" }}
            >
              <PgField
                name="ifsc"
                label={msg.ifsc}
                value={ifsc}
                disabled={busy}
                inputProps={{ "data-testid": "pg-account-ifsc", maxLength: 11 }}
                feedback={form.helperFor("ifsc")}
                onChange={(event) => {
                  setIfsc(event.target.value.toUpperCase());
                  setBank(undefined);
                  form.clearError("ifsc");
                }}
              />
              <Button
                testId="pg-account-lookup"
                variant="outlined"
                sx={{ flexShrink: 0 }}
                disabled={busy}
                onClick={() => void findBank()}
              >
                {msg.lookupIfsc}
              </Button>
            </Stack>
            {bank && (
              <Typography data-testid="pg-account-bank" role="status">
                {msg.bank} · {bank.bankName}
              </Typography>
            )}
            <PgField
              name="accountNumber"
              label={msg.accountNumber}
              value={accountNumber}
              disabled={busy}
              inputProps={{ "data-testid": "pg-account-number", maxLength: 40 }}
              feedback={form.helperFor("accountNumber")}
              onChange={(event) => {
                setAccountNumber(event.target.value);
                form.clearError("accountNumber");
              }}
            />
            <PgField
              testId="pg-account-type"
              select
              name="accountType"
              label={msg.accountType}
              value={accountType}
              disabled={busy}
              feedback={form.helperFor("accountType")}
              onChange={(event) => {
                const value = event.target.value;
                setAccountType(value === "savings" || value === "current" ? value : "");
                form.clearError("accountType");
              }}
            >
              <MenuItem data-testid="pg-account-type-savings" value="savings">
                {msg.savings}
              </MenuItem>
              <MenuItem data-testid="pg-account-type-current" value="current">
                {msg.current}
              </MenuItem>
            </PgField>
            <Stack direction="row" gap={1}>
              {onBack && (
                <Button testId="pg-account-back" onClick={onBack} disabled={busy}>
                  {msg.back}
                </Button>
              )}
              <Button testId="pg-account-verify" variant="contained" type="submit" disabled={busy}>
                {msg.verifyAccount}
              </Button>
            </Stack>
          </Stack>
        )}
        {confirming && (
          <TpinDialog
            testId="pg-account-tpin"
            open
            title={msg.tpin}
            busy={adding.isLoading || addingCustomer.isLoading}
            error={pinError}
            onCancel={() => setConfirming(false)}
            onSubmit={(tpin) => void confirm(tpin)}
          />
        )}
        <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
        {!customerId && guard}
      </Stack>
    </Panel>
  );
}
