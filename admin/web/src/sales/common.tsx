import { useEffect, useRef, useState, type ReactNode } from "react";
import { TextField } from "@mui/material";
import {
  Alert,
  Box,
  Button,
  focusFirstError,
  SearchSelect,
  useLanguage,
  usePackMessages,
  useToast,
} from "@rd/ui";
import { ActionDialog } from "../forms";
import { salesApi } from "./api";
import { fieldMessage, salesErrorsHindi, salesHindi, salesMessages } from "./messages";

export const zones = ["North", "South", "East", "West", "Central"] as const;
export type Zone = (typeof zones)[number];

export function useSalesMessages() {
  const { language } = useLanguage();
  const copy = usePackMessages("admin.sales", language === "hi" ? salesHindi : salesMessages);
  return {
    ...copy,
    fieldMessage: (code: string) =>
      fieldMessage(code, language === "hi" ? salesErrorsHindi : undefined),
    optionLabel: (item: { labelEn: string; labelHi: string }) =>
      (language === "hi" && item.labelHi) || item.labelEn,
  };
}

export function problem(error: unknown) {
  const data = (error as { data?: Record<string, unknown> } | undefined)?.data;
  return {
    code: typeof data?.code === "string" ? data.code : "",
    detail: typeof data?.detail === "string" ? data.detail : "",
    fieldErrors: (data?.fieldErrors ?? {}) as Record<string, string>,
  };
}

export type Field = (name: string) => {
  name: string;
  error: boolean;
  helperText?: string;
  FormHelperTextProps?: Record<string, string>;
};

export const reasonError = (reason: string): Record<string, string> => {
  const length = reason.trim().length;
  return length >= 3 && length <= 500 ? {} : { reason: "FIELD_REASON_LENGTH" };
};

/** Required checks for controlled values, so every empty field is marked at once. */
export const missing = (values: Record<string, unknown>, names: readonly string[]) =>
  Object.fromEntries(names.filter((name) => !values[name]).map((name) => [name, "FIELD_REQUIRED"]));

export function SalesDialog({
  testId,
  title,
  label,
  destructive,
  twoColumns,
  shown,
  close,
  check,
  save,
  reload,
  children,
}: {
  testId: string;
  title: string;
  label?: string;
  destructive?: boolean;
  twoColumns?: boolean;
  /** Fields with their own control. Errors for anything else are listed at the top. */
  shown: readonly string[];
  close: () => void;
  check: () => Record<string, string>;
  save: () => Promise<unknown>;
  /** Loads the latest version after someone else changed the record. */
  reload?: () => Promise<void>;
  children: (field: Field) => ReactNode;
}) {
  const m = useSalesMessages();
  const toast = useToast();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ReturnType<typeof problem>>();
  const [reloaded, setReloaded] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  // Focus moves only after a submit, never while the person is correcting a field.
  const [focus, setFocus] = useState<string[]>();
  useEffect(() => {
    if (focus?.length) focusFirstError(body.current, focus);
  }, [focus]);

  function show(next: Record<string, string>) {
    setErrors(next);
    setFocus(Object.keys(next));
  }

  async function submit() {
    setFailure(undefined);
    setReloaded(false);
    const found = check();
    show(found);
    if (Object.keys(found).length) return;
    try {
      await save();
    } catch (error) {
      const next = problem(error);
      setFailure(next);
      show(next.fieldErrors);
      throw error;
    }
    toast.notify({ severity: "success", message: m.saved });
    close();
  }

  const field: Field = (name) => {
    const code = errors[name];
    return {
      name,
      error: Boolean(code),
      helperText: code ? m.fieldMessage(code) : undefined,
      ...(code && { FormHelperTextProps: { "data-testid": `${testId}-${name}-error` } }),
    };
  };
  const other = Object.entries(errors).filter(([name]) => !shown.includes(name));
  // The level rules name the affected employee codes only in the server's own message.
  const serverMessage = Object.values(errors).some(
    (code) => code === "FIELD_LEVEL_EMPLOYEES_INVALID" || code === "FIELD_LEVEL_IN_USE",
  )
    ? failure?.detail
    : undefined;

  return (
    <ActionDialog
      testId={testId}
      title={title}
      label={label ?? m.save}
      cancelLabel={m.cancelPickUp}
      destructive={destructive}
      twoColumns={twoColumns}
      validate={false}
      close={close}
      submit={submit}
    >
      {() => (
        <Box
          ref={body}
          sx={{ display: "contents" }}
          onChange={(event) => {
            const { name } = event.target as HTMLInputElement;
            if (name && errors[name]) setErrors(({ [name]: _cleared, ...rest }) => rest);
          }}
        >
          {(serverMessage || other.length > 0) && (
            <Alert severity="error" data-testid={`${testId}-detail`} sx={{ gridColumn: "1 / -1" }}>
              {serverMessage ?? other.map(([, code]) => m.fieldMessage(code)).join(" ")}
            </Alert>
          )}
          {failure?.code === "VERSION_CONFLICT" && reload && (
            <Button
              testId={`${testId}-reload`}
              variant="outlined"
              sx={{ gridColumn: "1 / -1", justifySelf: "start", alignSelf: "flex-start" }}
              onClick={() =>
                void reload().then(() => {
                  setFailure(undefined);
                  setReloaded(true);
                })
              }
            >
              {m.conflictReload}
            </Button>
          )}
          {reloaded && (
            <Alert severity="info" data-testid={`${testId}-reloaded`} sx={{ gridColumn: "1 / -1" }}>
              {m.reloaded}
            </Alert>
          )}
          {children(field)}
        </Box>
      )}
    </ActionDialog>
  );
}

export function TextInput({
  testId,
  field,
  label,
  value,
  onChange,
  hint,
  maxLength,
  ...rest
}: {
  testId: string;
  field: ReturnType<Field>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  maxLength?: number;
  type?: string;
  required?: boolean;
  disabled?: boolean;
  multiline?: boolean;
  readOnly?: boolean;
}) {
  const { readOnly, type, ...props } = rest;
  return (
    <TextField
      {...props}
      {...field}
      type={type}
      InputLabelProps={type === "date" ? { shrink: true } : undefined}
      data-testid={`${testId}-field`}
      label={label}
      value={value}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      helperText={field.helperText ?? hint}
      inputProps={{ maxLength, readOnly, "data-testid": testId }}
    />
  );
}

export function ReasonInput({
  testId,
  field,
  value,
  onChange,
}: {
  testId: string;
  field: Field;
  value: string;
  onChange: (value: string) => void;
}) {
  const m = useSalesMessages();
  return (
    <TextInput
      testId={testId}
      field={field("reason")}
      label={m.reason}
      hint={m.reasonHint}
      value={value}
      onChange={onChange}
      maxLength={500}
      multiline
      required
    />
  );
}

export type PickedEmployee = { id: string; fullName: string; employeeCode: string };

export const employeeName = (employee: PickedEmployee) =>
  [employee.employeeCode, employee.fullName].filter(Boolean).join(" · ");

/** Server search over active employees. */
export function EmployeePicker({
  testId,
  label,
  value,
  onChange,
  exclude,
  field,
}: {
  testId: string;
  label: string;
  value: PickedEmployee | null;
  onChange: (value: PickedEmployee | null) => void;
  exclude?: string;
  field?: ReturnType<Field>;
}) {
  const m = useSalesMessages();
  const [search, setSearch] = useState("");
  const found = salesApi.useListAdminEmployeesQuery(
    { search, status: "active", limit: 20 },
    { skip: !search },
  );
  return (
    <Box data-testid={`${testId}-field`}>
      <SearchSelect<PickedEmployee>
        testId={testId}
        name={field?.name}
        label={label}
        value={value}
        onChange={onChange}
        onSearch={setSearch}
        loading={found.isFetching}
        options={(search ? (found.data?.items ?? []) : []).filter((item) => item.id !== exclude)}
        getOptionKey={(option) => option.id}
        getOptionLabel={employeeName}
        error={field?.error}
        helperText={field?.helperText ?? m.pickerHint}
      />
    </Box>
  );
}
