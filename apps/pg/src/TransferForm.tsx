import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useDispatch } from "react-redux";
import {
  api,
  createApiStore,
  useGetPgTransferConfigQuery,
  type GetPgTransferConfigApiResponse,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  isUnresolvedMoneyError,
  useLeaveGuard,
  useOutcomeSupport,
} from "@rd/platform";
import { Button, KeyValueList, MaskedBalance, ResultDialog, Stack, TpinDialog } from "@rd/ui";
import { amountError, PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import { money, parsePaise } from "./pg";

export function TransferConfig({
  children,
}: {
  children: (config: GetPgTransferConfigApiResponse) => ReactNode;
}) {
  const query = useGetPgTransferConfigQuery();
  if (query.isError) return <PgLoad retry={() => void query.refetch()} />;
  return query.currentData ? children(query.currentData) : <PgLoad />;
}

export function useTransferGuard(dirty: boolean) {
  const msg = usePgMessages();
  const guard = useLeaveGuard(dirty, {
    title: msg.leaveTitle,
    message: msg.leaveMessage,
    stayLabel: msg.stay,
    leaveLabel: msg.leave,
    blockSearch: true,
  });
  return dirty ? guard : null;
}

type Range = { minAmount: number; maxAmount: number; step?: number };
export function transferAmountError(
  value: string,
  range: Range,
  msg: ReturnType<typeof usePgMessages>,
  cap?: number,
) {
  const error = amountError(value, range, msg);
  if (error) return error;
  const amount = parsePaise(value)!;
  if (range.step && amount % range.step) return `${msg.stepError} ${money(range.step)}.`;
  if (cap !== undefined && amount > cap) return msg.capError;
}

export function TransferAmount({
  value,
  onChange,
  range,
  feedback,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  range: Range;
  feedback?: string;
  disabled?: boolean;
}) {
  const msg = usePgMessages();
  return (
    <PgField
      name="amount"
      label={msg.amount}
      value={value}
      disabled={disabled}
      inputProps={{ "data-testid": "pg-transfer-amount", inputMode: "decimal" }}
      feedback={feedback}
      helperText={msg.amountRange(money(range.minAmount), money(range.maxAmount))}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function TransferForm({
  form,
  busy,
  children,
  onSubmit,
}: {
  form: Pick<ReturnType<typeof usePgForm>, "formRef" | "problem" | "setProblem">;
  busy?: boolean;
  children: ReactNode;
  onSubmit: () => void;
}) {
  return (
    <>
      <Stack
        data-testid="pg-transfer-form"
        component="form"
        ref={form.formRef}
        noValidate
        autoComplete="off"
        spacing={2}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) onSubmit();
        }}
      >
        {children}
      </Stack>
      <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
    </>
  );
}

export function MoneyConfirm({
  label,
  onConfirm,
  onBack,
  onError,
  children,
}: {
  label: string;
  onConfirm: (tpin: string, key: string) => Promise<void>;
  onBack?: () => void;
  onError: (error: unknown) => void;
  children?: ReactNode;
}) {
  const msg = usePgMessages();
  const key = useRef<string>();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [pinError, setPinError] = useState<string>();
  const [problem, setProblem] = useState<{ message: string; pending: boolean }>();

  async function confirm(tpin: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setPinError(undefined);
    key.current ??= crypto.randomUUID();
    try {
      await onConfirm(tpin, key.current);
      setOpen(false);
    } catch (error) {
      const failure = error as {
        status?: number;
        originalStatus?: number;
        data?: { code?: string; message?: string };
      };
      const code = failure.data?.code;
      const field = extractFieldErrors(error)?.tpin;
      const message = describeApiError(error).message;
      if (field || code === "TPIN_INVALID") {
        setPinError(field ?? message);
        return;
      }
      setOpen(false);
      const unknown =
        isUnresolvedMoneyError(error) ||
        (failure.originalStatus ?? failure.status ?? 0) >= 500 ||
        code === "REQUEST_IN_PROGRESS";
      if (uncertain || unknown) {
        setUncertain(true);
        const detail = failure.data?.message ? `${message} ${msg.unresolved}` : msg.unresolved;
        setProblem({ message: unknown ? detail : message, pending: true });
      } else {
        if (code !== "SERVICE_NOT_ENABLED") key.current = undefined;
        onError(error);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2}>
      {children}
      <Stack direction="row" gap={1} flexWrap="wrap">
        {onBack && !uncertain && (
          <Button testId="pg-transfer-edit" disabled={busy} onClick={onBack}>
            {msg.edit}
          </Button>
        )}
        <Button
          testId="pg-transfer-confirm"
          variant="contained"
          disabled={busy}
          onClick={() => {
            setPinError(undefined);
            setOpen(true);
          }}
        >
          {uncertain ? msg.retry : label}
        </Button>
      </Stack>
      {open && (
        <TpinDialog
          testId="pg-transfer-tpin"
          open
          busy={busy}
          title={msg.tpin}
          error={pinError}
          onCancel={() => setOpen(false)}
          onSubmit={(tpin) => void confirm(tpin)}
        />
      )}
      <PgProblem problem={problem} onClose={() => setProblem(undefined)} />
    </Stack>
  );
}

export function TransferBalance({
  testId = "pg-transfer-balance",
  label,
  amount,
  onRefresh,
  refreshing,
}: {
  testId?: string;
  label: string;
  amount?: number;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const msg = usePgMessages();
  const [revealed, setRevealed] = useState(false);
  const { key } = useLocation();
  useEffect(() => setRevealed(false), [key]);
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setRevealed(false), 30_000);
    return () => clearTimeout(timer);
  }, [revealed]);
  return (
    <KeyValueList
      rows={[
        {
          label,
          value: (
            <MaskedBalance
              testId={testId}
              amount={amount}
              revealed={revealed}
              onToggle={() => setRevealed(!revealed)}
              onRefresh={onRefresh}
              refreshing={refreshing}
              refreshLabel={msg.refreshBalance}
              showLabel={msg.showBalance}
              hideLabel={msg.hideBalance}
            />
          ),
        },
      ]}
    />
  );
}

export function TransferResult({
  result,
  amount,
  onClose,
}: {
  result: { id: string; createdAt: string; message?: string };
  amount: number;
  onClose: () => void;
}) {
  const msg = usePgMessages();
  const support = useOutcomeSupport();
  return (
    <ResultDialog
      testId="pg-transfer-outcome"
      open
      status="success"
      title={msg.transferComplete}
      message={result.message}
      amount={amount}
      reference={{ label: msg.transferId, value: result.id }}
      support={support(result.createdAt)}
      onClose={onClose}
      actions={[{ label: msg.close, onClick: onClose }]}
    />
  );
}

export function useRefreshPgWallet() {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  return useCallback(() => {
    void dispatch(
      api.endpoints.getPgWallet.initiate(undefined, { forceRefetch: true, subscribe: false }),
    );
  }, [dispatch]);
}
