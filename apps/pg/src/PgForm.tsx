import { useId, useState, type ReactNode } from "react";
import { TextField, type TextFieldProps } from "@mui/material";
import { describeApiError, extractFieldErrors, useLanguage, useOutcomeSupport } from "@rd/platform";
import { ApiOutcomeDialog, Button, EmptyState, useFieldErrors } from "@rd/ui";
import { pgMessages, type PgMessages } from "./messages";
import { money, parsePaise } from "./pg";

export function usePgMessages() {
  return pgMessages[useLanguage().language];
}

export function usePgForm<K extends string>() {
  const fields = useFieldErrors<K>();
  const [problem, setProblem] = useState<{ message: string; pending?: boolean }>();
  return {
    ...fields,
    problem,
    setProblem,
    fail(error: unknown, map: Partial<Record<string, K>> = {}) {
      const errors = extractFieldErrors(error);
      const mapped = Object.fromEntries(
        Object.entries(errors ?? {}).flatMap(([path, message]) =>
          map[path] ? [[map[path], message]] : [],
        ),
      ) as Partial<Record<K, string>>;
      if (Object.keys(mapped).length) fields.showErrors(mapped);
      else setProblem({ message: describeApiError(error).message });
    },
  };
}

export function PgProblem({
  problem,
  onClose,
}: {
  problem?: { message: string; pending?: boolean };
  onClose: () => void;
}) {
  const msg = usePgMessages();
  const support = useOutcomeSupport();
  return problem ? (
    <ApiOutcomeDialog
      testId="pg-error"
      open
      severity={problem.pending ? "pending" : "error"}
      title={problem.pending ? msg.unknown : msg.errorTitle}
      message={problem.message}
      support={support()}
      onClose={onClose}
    />
  ) : null;
}

export function PgField({
  feedback,
  testId,
  ...props
}: TextFieldProps & { feedback?: string; testId?: string }) {
  const id = useId();
  return (
    <TextField
      id={id}
      autoComplete="off"
      fullWidth
      size="small"
      {...props}
      error={!!feedback}
      SelectProps={
        props.select
          ? { SelectDisplayProps: { ...{ "data-testid": testId }, "aria-invalid": !!feedback } }
          : undefined
      }
      inputProps={
        props.select || !testId ? props.inputProps : { ...props.inputProps, "data-testid": testId }
      }
      helperText={feedback ?? props.helperText}
    />
  );
}

export function PgLoad({ retry, children }: { retry?: () => void; children?: ReactNode }) {
  const msg = usePgMessages();
  return retry ? (
    <EmptyState testId="pg-load-error" title={msg.loadFailed}>
      <Button testId="pg-load-retry" onClick={retry}>
        {msg.retry}
      </Button>
    </EmptyState>
  ) : (
    <div data-testid="pg-loading" role="status">
      {children ?? msg.loading}
    </div>
  );
}

export function amountError(
  value: string,
  range: { minAmount: number; maxAmount: number } | undefined,
  msg: PgMessages,
) {
  const amount = parsePaise(value);
  if (!value.trim()) return msg.amountRequired;
  if (!range || amount === undefined || amount < range.minAmount || amount > range.maxAmount)
    return range
      ? msg.amountRange(money(range.minAmount), money(range.maxAmount))
      : msg.amountRequired;
}
