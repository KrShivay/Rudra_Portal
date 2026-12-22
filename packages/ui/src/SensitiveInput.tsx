import { useEffect, useRef, useState } from "react";
import { IconButton, InputAdornment, TextField, type TextFieldProps } from "@mui/material";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";

export type SensitiveInputProps = Omit<TextFieldProps, "type"> & {
  showLabel?: string;
  hideLabel?: string;
  testId?: string;
};

/** Text field masked by default with a labelled visibility toggle that re-masks on reset. */
export function SensitiveInput({
  showLabel,
  hideLabel,
  label,
  value,
  autoComplete = "off",
  inputProps,
  InputProps,
  disabled,
  testId,
  ...props
}: SensitiveInputProps) {
  const [revealed, setRevealed] = useState(false);
  const prevValueRef = useRef(value);

  useEffect(() => {
    if (prevValueRef.current && (value === "" || value === undefined)) {
      setRevealed(false);
    }
    prevValueRef.current = value;
  }, [value]);

  const fieldName = typeof label === "string" ? label : "value";
  const toggleLabel = revealed
    ? (hideLabel ?? `Hide ${fieldName}`)
    : (showLabel ?? `Show ${fieldName}`);

  const inputTestId = testId ?? inputProps?.["data-testid"];
  const helperTestId = inputTestId && props.error ? `${inputTestId}-error` : undefined;
  return (
    <TextField
      {...props}
      label={label}
      value={value}
      disabled={disabled}
      type={revealed ? "text" : "password"}
      autoComplete={autoComplete}
      FormHelperTextProps={
        helperTestId
          ? ({
              ...props.FormHelperTextProps,
              "data-testid": helperTestId,
            } as TextFieldProps["FormHelperTextProps"])
          : props.FormHelperTextProps
      }
      inputProps={{
        spellCheck: false,
        ...inputProps,
        "data-testid": inputTestId,
      }}
      InputProps={{
        ...InputProps,
        endAdornment: (
          <>
            {InputProps?.endAdornment}
            <InputAdornment position="end">
              <IconButton
                data-testid={inputTestId ? `${inputTestId}-visibility` : undefined}
                size="small"
                edge="end"
                disabled={disabled}
                aria-label={toggleLabel}
                aria-pressed={revealed}
                onClick={() => setRevealed((current) => !current)}
              >
                {revealed ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
              </IconButton>
            </InputAdornment>
          </>
        ),
      }}
    />
  );
}
