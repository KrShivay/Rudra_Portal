import {
  useId,
  useState,
  type ClipboardEvent,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";
import { Box, Button, FormHelperText, Stack, Typography } from "@mui/material";
import { cssVar } from "@rd/tokens";
import { digitsOnly } from "./AadhaarField";
import { useUiMessages } from "./messages";

type DigitInputProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  helperText?: string;
  error?: string;
  autoFocus?: boolean;
  readOnly?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  testId?: string;
};

const length = 6;

function DigitInput({
  label,
  value,
  onChange,
  helperText,
  error,
  autoFocus,
  readOnly,
  inputRef,
  testId,
  digitTestId = testId,
  pin = false,
  transaction = false,
  trailing,
}: DigitInputProps & {
  digitTestId?: string;
  pin?: boolean;
  transaction?: boolean;
  trailing?: ReactNode;
}) {
  const copy = useUiMessages();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const [selection, setSelection] = useState<{ start: number; end: number }>();
  const masked = pin && !visible;
  const feedback = error || helperText;

  function update(input: HTMLInputElement, next: string, position: number) {
    const digits = digitsOnly(next).slice(0, length);
    const cursor = Math.min(digitsOnly(next.slice(0, position)).length, digits.length);
    if (input.value !== digits) input.value = digits;
    input.setSelectionRange(cursor, cursor);
    setSelection({ start: cursor, end: cursor });
    onChange(digits);
  }

  function trackSelection(event: SyntheticEvent<HTMLInputElement>) {
    const { selectionStart, selectionEnd } = event.currentTarget;
    const start = selectionStart ?? value.length;
    setSelection({ start, end: selectionEnd ?? start });
  }

  function paste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    if (readOnly) return;
    const input = event.currentTarget;
    const digits = digitsOnly(event.clipboardData.getData("text"));
    if (!digits) return;
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? start;
    if (digits.length >= length) update(input, digits, length);
    else update(input, value.slice(0, start) + digits + value.slice(end), start + digits.length);
  }

  return (
    <Stack spacing={0.5} sx={{ position: "relative" }}>
      <Typography
        component="label"
        htmlFor={id}
        variant="body2"
        fontWeight={600}
        sx={{
          display: "flex",
          alignItems: "center",
          minHeight: pin && !transaction ? 44 : 28,
          pr: pin && !transaction ? 8 : 0,
        }}
      >
        {label}
      </Typography>
      <Box sx={{ position: "relative" }}>
        <Box
          aria-hidden="true"
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
            gap: transaction ? "10px" : "8px",
          }}
        >
          {Array.from({ length }, (_, index) => {
            const active = selection && index === Math.min(selection.start, length - 1);
            const selected = selection && index >= selection.start && index < selection.end;
            return (
              <Box
                key={index}
                data-testid={digitTestId ? `${digitTestId}-${index}` : undefined}
                sx={(theme) => ({
                  display: "grid",
                  placeItems: "center",
                  minHeight: transaction ? 60 : 48,
                  border: "1px solid",
                  borderRadius: cssVar(transaction ? "fx-radius-tile" : "fx-radius-control"),
                  borderColor: error ? "error.main" : cssVar("fx-control-border"),
                  outline: active ? `2px solid ${theme.palette.primary.main}` : undefined,
                  outlineOffset: -1,
                  bgcolor: cssVar(selected ? "fx-brand-soft" : "fx-surface"),
                  fontSize: transaction ? "1.5rem" : "1.125rem",
                })}
              >
                {value[index] && (masked ? "•" : value[index])}
              </Box>
            );
          })}
        </Box>
        <Box
          component="input"
          data-testid={testId}
          ref={inputRef}
          id={id}
          type={masked ? "password" : "text"}
          inputMode="numeric"
          autoComplete={pin ? "new-password" : "off"}
          pattern="[0-9]{6}"
          required
          value={value}
          autoFocus={autoFocus}
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={feedback ? `${id}-feedback` : undefined}
          onChange={(event) => {
            const input = event.currentTarget;
            update(input, input.value, input.selectionStart ?? input.value.length);
          }}
          onPaste={paste}
          onFocus={trackSelection}
          onBlur={() => setSelection(undefined)}
          onSelect={trackSelection}
          onClick={(event) => {
            const input = event.currentTarget;
            const { left, width } = input.getBoundingClientRect();
            if (event.detail !== 1 || !width || input.selectionStart !== input.selectionEnd) return;
            const index = Math.round(((event.clientX - left) / width) * length);
            const position = Math.min(Math.max(0, index), value.length);
            input.setSelectionRange(position, position);
            trackSelection(event);
          }}
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            m: 0,
            p: 0,
            border: 0,
            bgcolor: "transparent",
            color: "transparent",
            WebkitTextFillColor: "transparent",
            caretColor: "transparent",
            "&::selection": { backgroundColor: "transparent" },
            "&:focus-visible": { outline: "none", boxShadow: "none" },
            typography: "body1",
          }}
        />
      </Box>
      {pin && !transaction && (
        <Button
          type="button"
          size="small"
          disabled={readOnly}
          aria-label={visible ? copy.hideField(label) : copy.showField(label)}
          data-testid={testId ? `${testId}-visibility` : undefined}
          onClick={() => setVisible(!visible)}
          sx={{ position: "absolute", top: 0, insetInlineEnd: 0, "&&": { mt: 0 } }}
        >
          {visible ? copy.hide : copy.show}
        </Button>
      )}
      {(feedback || trailing) && (
        <Stack
          direction="row"
          gap="8px"
          flexWrap="wrap"
          justifyContent="space-between"
          sx={{ pt: transaction ? "6px" : 0 }}
        >
          {feedback && (
            <FormHelperText
              id={`${id}-feedback`}
              data-testid={testId && error ? `${testId}-error` : undefined}
              error={Boolean(error)}
              aria-live="polite"
            >
              {feedback}
            </FormHelperText>
          )}
          {trailing}
        </Stack>
      )}
    </Stack>
  );
}

export function OtpInput(props: DigitInputProps & { digitTestId?: string }) {
  return <DigitInput {...props} />;
}

export function PinInput(props: DigitInputProps & { transaction?: boolean; trailing?: ReactNode }) {
  return <DigitInput {...props} pin />;
}
