import { Typography } from "@mui/material";
import { useUiMessages } from "./messages";
import { isValidNewPassword } from "./password-rule";

/**
 * Advisory text under a new-password field. It never blocks: `isValidNewPassword` is the only
 * client rule and the server blocklist has the final say. Keep it mounted so changes are announced.
 */
export function PasswordStrengthHint({ value, testId }: { value: string; testId?: string }) {
  const m = useUiMessages();
  const text = !value
    ? ""
    : !isValidNewPassword(value)
      ? m.passwordHintUnmet
      : [...value].length < 12
        ? m.passwordHintShort
        : m.passwordHintLong;
  return (
    <Typography
      component="p"
      variant="caption"
      color="text.secondary"
      aria-live="polite"
      data-testid={testId}
      sx={{ px: 1.75, pt: text ? 0.5 : 0 }}
    >
      {text}
    </Typography>
  );
}
