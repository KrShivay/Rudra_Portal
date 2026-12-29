import { useEffect, useRef, useState } from "react";
import { IconButton, InputAdornment, TextField, type TextFieldProps } from "@mui/material";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import { useUiMessages } from "./messages";

export type SensitiveInputProps = Omit<TextFieldProps, "type"> & {
  showLabel?: string;
  hideLabel?: string;
  testId?: string;
  /** Password fields only: refuses paste and drop. Typing and password-manager autofill still work. */
  blockPaste?: boolean;
};

const hiddenStatus = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as const;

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
  blockPaste = false,
  helperText,
  ...props
}: SensitiveInputProps) {
  const [revealed, setRevealed] = useState(false);
  const prevValueRef = useRef(value);

  const rootRef = useRef<HTMLDivElement>(null);
  const [pasteRefused, setPasteRefused] = useState(false);
  const { pasteBlocked } = useUiMessages();

  // Native listeners: React's onBeforeInput does not expose `inputType`.
  useEffect(() => {
    const root = rootRef.current;
    if (!blockPaste || !root) return;
    const refuse = (event: Event) => {
      const type = (event as InputEvent).inputType;
      if (event.type === "beforeinput" && type !== "insertFromPaste" && type !== "insertFromDrop")
        return;
      event.preventDefault();
      setPasteRefused(true);
    };
    const events = ["paste", "drop", "beforeinput"];
    events.forEach((name) => root.addEventListener(name, refuse));
    return () => events.forEach((name) => root.removeEventListener(name, refuse));
  }, [blockPaste]);

  useEffect(() => setPasteRefused(false), [value]);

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
      ref={rootRef}
      helperText={
        pasteRefused ? (
          <>
            {helperText}
            {helperText ? <br /> : null}
            <span aria-hidden="true" data-testid={inputTestId && `${inputTestId}-paste-hint`}>
              {pasteBlocked}
            </span>
          </>
        ) : (
          helperText
        )
      }
      label={label}
      value={value}
      disabled={disabled}
      type={revealed ? "text" : "password"}
      autoComplete={autoComplete}
      FormHelperTextProps={
        helperTestId
          ? ({
              "data-testid": helperTestId,
              ...props.FormHelperTextProps,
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
            {blockPaste && (
              <span
                aria-live="polite"
                data-testid={inputTestId && `${inputTestId}-paste-status`}
                style={hiddenStatus}
              >
                {pasteRefused ? pasteBlocked : ""}
              </span>
            )}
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
