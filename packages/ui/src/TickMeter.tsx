import { Box } from "@mui/material";
import { cssVar } from "@rd/tokens";

export type TickMeterProps = {
  label: string;
  value: number;
  max?: number;
  valueText?: string;
};

export function TickMeter({ label, value, max = 100, valueText }: TickMeterProps) {
  const limit = Number.isFinite(max) && max > 0 ? max : 100;
  const used = Number.isNaN(value) ? 0 : Math.min(limit, Math.max(0, value));

  return (
    <Box
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={used}
      aria-valuetext={valueText}
      sx={{
        height: 18,
        borderRadius: "1px",
        backgroundImage: `repeating-linear-gradient(90deg, ${cssVar("fx-track-2")} 0 3px, transparent 3px 7px)`,
        "&::before": {
          content: '""',
          display: "block",
          width: `${(used / limit) * 100}%`,
          height: "100%",
          backgroundImage: `repeating-linear-gradient(90deg, ${cssVar("fx-brand-text")} 0 3px, transparent 3px 7px)`,
        },
      }}
    />
  );
}
