import { type TextFieldProps } from "@mui/material";
import { SensitiveInput } from "./SensitiveInput";

export const digitsOnly = (value: string, max?: number) => {
  const digits = value.replace(/\D/g, "");
  return max === undefined ? digits : digits.slice(0, max);
};

export const groupAadhaar = (digits: string) => digits.replace(/(\d{4})(?=\d)/g, "$1 ");

const multiplication = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const permutation = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function isValidAadhaar(digits: string) {
  if (!/^[2-9]\d{11}$/.test(digits)) return false;
  let check = 0;
  [...digits].reverse().forEach((char, index) => {
    check = multiplication[check]![permutation[index % 8]![Number(char)]!]!;
  });
  return check === 0;
}

export function aadhaarError(digits: string) {
  if (digits.length !== 12) return "Enter the 12-digit Aadhaar number.";
  return isValidAadhaar(digits) ? undefined : "This Aadhaar number is not valid. Check the digits.";
}

export type AadhaarFieldProps = {
  value: string;
  onChange: (digits: string) => void;
  error?: string;
  concealed?: boolean;
  inputRef?: TextFieldProps["inputRef"];
  sx?: TextFieldProps["sx"];
  testId?: string;
};

// Controlled by plain digits; the grouped text is display only.
export function AadhaarField({
  value,
  onChange,
  error,
  concealed: _concealed,
  inputRef,
  sx,
  testId,
}: AadhaarFieldProps) {
  return (
    <SensitiveInput
      testId={testId}
      label="Aadhaar number"
      showLabel="Show Aadhaar number"
      hideLabel="Hide Aadhaar number"
      inputRef={inputRef}
      value={groupAadhaar(value)}
      onChange={(event) => onChange(digitsOnly(event.target.value, 12))}
      error={Boolean(error)}
      helperText={error ?? "12 digits"}
      placeholder="XXXX XXXX XXXX"
      sx={sx}
      inputProps={{
        inputMode: "numeric",
        autoComplete: "off",
        maxLength: 14,
        spellCheck: false,
      }}
    />
  );
}
