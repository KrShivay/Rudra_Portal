import { Stack, Tooltip, Typography } from "@mui/material";
import { CopyButton } from "./CopyButton";
import { monoSx } from "./theme";

export type CopyableIdProps = {
  value: string;
  label: string;
  maxWidth?: string;
  displayValue?: string;
  copyLabel?: string;
};

/** Monospace truncated identifier with full-value tooltip and copy button. */
export function CopyableId({
  value,
  label,
  maxWidth = "20ch",
  displayValue,
  copyLabel,
}: CopyableIdProps) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      sx={{ minWidth: 0, "& > button": { flexShrink: 0, px: 0.5 } }}
    >
      <Tooltip title={value}>
        <Typography component="span" noWrap sx={{ ...monoSx, maxWidth }}>
          {displayValue ?? value}
        </Typography>
      </Tooltip>
      <CopyButton text={value} label={copyLabel ?? `Copy ${label}`} />
    </Stack>
  );
}
