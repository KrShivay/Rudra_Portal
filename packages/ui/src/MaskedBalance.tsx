import { Box, IconButton, Stack } from "@mui/material";
import { Amount } from "./Amount";
import { tabularNumerals } from "./theme";

export type MaskedBalanceProps = {
  /** Wallet amount in paise. Only rendered when `revealed` is true. */
  amount?: number;
  revealed: boolean;
  onToggle: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  variant?: "inline" | "hero";
  showLabel?: string;
  hideLabel?: string;
  refreshLabel?: string;
  maskedText?: string;
  compact?: boolean;
  testId?: string;
};

const iconSvg = (d: string, spin = false) => (
  <Box
    component="svg"
    viewBox="0 0 24 24"
    aria-hidden="true"
    sx={{
      width: 18,
      height: 18,
      fill: "currentColor",
      ...(spin && {
        "@keyframes rdSpin": {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
        animation: "rdSpin 0.9s linear infinite",
      }),
    }}
  >
    <path d={d} />
  </Box>
);

const EYE_ON =
  "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5ZM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5Zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3Z";
const EYE_OFF =
  "M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7ZM2 4.27l2.28 2.28.46.46A11.8 11.8 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27ZM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2Zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01Z";
const REFRESH =
  "M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35Z";

export function MaskedBalance({
  amount,
  revealed,
  onToggle,
  onRefresh,
  refreshing = false,
  variant = "inline",
  showLabel = "Show balance",
  hideLabel = "Hide balance",
  refreshLabel = "Refresh balance",
  maskedText = "₹ ••••",
  compact = false,
  testId,
}: MaskedBalanceProps) {
  const iconSize = variant === "hero" ? "medium" : "small";
  const buttonSx = compact ? { p: 0.25, color: "inherit" } : { p: 0.5, color: "inherit" };

  return (
    <Stack
      direction="row"
      alignItems="center"
      gap={0.5}
      component="span"
      data-testid={testId}
      sx={{ display: "inline-flex" }}
    >
      {revealed && amount !== undefined ? (
        <Box component="span" data-testid={testId ? `${testId}-amount` : undefined}>
          <Amount value={amount / 100} variant={variant === "hero" ? "hero" : "default"} />
        </Box>
      ) : (
        <Box component="span" sx={{ ...tabularNumerals, fontWeight: 600, whiteSpace: "nowrap" }}>
          {maskedText}
        </Box>
      )}
      <IconButton
        type="button"
        size={iconSize}
        aria-label={revealed ? hideLabel : showLabel}
        aria-pressed={revealed}
        data-testid={testId ? `${testId}-toggle` : undefined}
        onClick={onToggle}
        sx={buttonSx}
      >
        {iconSvg(revealed ? EYE_OFF : EYE_ON)}
      </IconButton>
      {onRefresh && (
        <IconButton
          type="button"
          size={iconSize}
          aria-label={refreshLabel}
          disabled={refreshing}
          data-testid={testId ? `${testId}-refresh` : undefined}
          onClick={onRefresh}
          sx={buttonSx}
        >
          {iconSvg(REFRESH, refreshing)}
        </IconButton>
      )}
    </Stack>
  );
}
