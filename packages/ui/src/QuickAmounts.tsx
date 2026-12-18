import { Chip, Stack } from "@mui/material";
import { useUiMessages } from "./messages";

const rupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function QuickAmounts({
  amounts,
  value,
  max,
  disabled,
  onChange,
  testId,
}: {
  amounts: readonly number[];
  value?: number;
  max?: number;
  disabled?: boolean;
  onChange: (paise: number) => void;
  testId: string;
}) {
  const msg = useUiMessages();
  if (!amounts.length) return null;

  return (
    <Stack
      direction="row"
      gap={1}
      role="group"
      aria-label={msg.quickAmounts}
      data-testid={testId}
      sx={{ overflowX: "auto" }}
    >
      {amounts.map((paise, index) => (
        <Chip
          key={paise}
          component="button"
          type="button"
          label={`₹${rupees.format(paise / 100)}`}
          aria-pressed={value === paise}
          color={value === paise ? "primary" : "default"}
          variant={value === paise ? "filled" : "outlined"}
          disabled={disabled || (max !== undefined && paise > max)}
          data-testid={`${testId}-chip-${index + 1}`}
          onClick={() => onChange(paise)}
        />
      ))}
    </Stack>
  );
}
