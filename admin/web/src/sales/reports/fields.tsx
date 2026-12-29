import { createContext, useContext, useEffect, type ReactNode } from "react";
import { Checkbox, FormControlLabel, TextField } from "@mui/material";
import { Box, Button, Typography, focusFirstError } from "@rd/ui";
import type { Errors } from "./model";
import type { useReports } from "./messages";

export const ReportContext = createContext<ReturnType<typeof useReports>>(null!);
export const useCopy = () => useContext(ReportContext);
export const Issues = createContext<Errors>({});
export function useFocus(errors: Errors) {
  useEffect(() => {
    if (Object.keys(errors).length) focusFirstError(document, Object.keys(errors));
  }, [errors]);
}

export const id = (name: string) =>
  "report-" +
  (name === "$" ? "request" : name)
    .replace(/([A-Z])/g, "-$1")
    .replace(/[.[_]+/g, "-")
    .replace(/\]/g, "")
    .toLowerCase();
export function Issue({ path, children = false }: { path: string; children?: boolean }) {
  const errors = useContext(Issues);
  const m = useCopy();
  const found = Object.entries(errors).filter(
    ([k]) => k === path || (children && (k.startsWith(path + ".") || k.startsWith(path + "["))),
  );
  return (
    <>
      {found.map(([k, code]) => (
        <Typography
          key={k}
          variant="body2"
          color="error"
          role="alert"
          aria-invalid="true"
          tabIndex={-1}
          data-testid={id(k) + "-error"}
        >
          {m.errorText(code)}
        </Typography>
      ))}
    </>
  );
}

export function Grid({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: "grid",
        gap: 2,
        alignItems: "start",
        gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 210px),1fr))",
      }}
    >
      {children}
    </Box>
  );
}
export function Actions({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>{children}</Box>
  );
}
export function Act({
  name,
  click,
  disabled,
  primary,
  children,
}: {
  name: string;
  click: () => void;
  disabled?: boolean;
  primary?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      testId={id(name)}
      sx={{ minHeight: 44 }}
      disabled={disabled}
      variant={primary ? "contained" : "outlined"}
      onClick={click}
    >
      {children}
    </Button>
  );
}

export type Choice = { value: string; label: string };
export function Input({
  name,
  label,
  value,
  set,
  choices,
  type = "text",
  required,
  limit,
  hint,
  disabled,
}: {
  name: string;
  label: string;
  value: string;
  set: (v: string) => void;
  choices?: Choice[];
  type?: string;
  required?: boolean;
  limit?: number;
  hint?: string;
  disabled?: boolean;
}) {
  const code = useContext(Issues)[name];
  const m = useCopy();
  const optional = choices?.some((c) => !c.value);
  const input = { "data-testid": id(name), maxLength: limit };
  return (
    <TextField
      data-testid={id(name) + "-field"}
      fullWidth
      name={name}
      label={label}
      value={value}
      required={required}
      disabled={disabled}
      type={type}
      autoComplete="off"
      onChange={(e) => set(e.target.value)}
      InputLabelProps={{ shrink: true }}
      select={!!choices}
      SelectProps={choices ? { native: true, inputProps: input } : undefined}
      inputProps={choices ? undefined : input}
      error={!!code}
      helperText={code ? m.errorText(code) : hint}
      FormHelperTextProps={{ "data-testid": id(name) + (code ? "-error" : "-hint") } as object}
    >
      {choices &&
        [...(!optional ? [{ value: "", label: m.choose }] : []), ...choices].map((c) => (
          <option key={c.value} disabled={!c.value && !optional} value={c.value}>
            {c.label}
          </option>
        ))}
    </TextField>
  );
}
export function Tick({
  name,
  label,
  checked,
  set,
  disabled,
}: {
  name: string;
  label: string;
  checked: boolean;
  set?: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Box>
      <FormControlLabel
        sx={{ minHeight: 44, ml: 0, mr: 0 }}
        label={label}
        control={
          <Checkbox
            data-testid={id(name) + "-box"}
            name={name}
            disabled={disabled || !set}
            checked={checked}
            onChange={(e) => set?.(e.target.checked)}
            inputProps={{ "data-testid": id(name) } as object}
          />
        }
      />
      <Issue path={name} />
    </Box>
  );
}
