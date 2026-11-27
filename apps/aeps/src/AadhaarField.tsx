import { TextField } from "@mui/material";
import { digitsOnly } from "./aeps";

const groupAadhaar = (digits: string) => digits.replace(/(\d{4})(?=\d)/g, "$1 ");

// Controlled by plain digits; the grouped text is display only.
export function AadhaarField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (digits: string) => void;
  error?: string;
}) {
  return (
    <TextField
      label="Aadhaar number"
      value={groupAadhaar(value)}
      onChange={(event) => onChange(digitsOnly(event.target.value, 12))}
      error={Boolean(error)}
      helperText={error ?? "12 digits"}
      placeholder="XXXX XXXX XXXX"
      inputProps={{
        type: "text",
        inputMode: "numeric",
        autoComplete: "off",
        maxLength: 14,
        spellCheck: false,
      }}
    />
  );
}
