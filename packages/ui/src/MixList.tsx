import type { ReactNode } from "react";
import { Stack, Typography } from "@mui/material";
import { TickMeter } from "./TickMeter";

export type MixItem = {
  key: string;
  label: string;
  meta: string;
  amount: ReactNode;
  /** Fraction between 0 and 1. */
  share: number;
  shareText: string;
};

/** Rows of name, count, amount and a share meter. */
export function MixList({ items }: { items: readonly MixItem[] }) {
  return (
    <Stack component="ul" gap={1.5} sx={{ m: 0, p: 0, listStyle: "none" }}>
      {items.map(({ key, label, meta, amount, share, shareText }) => (
        <Stack component="li" key={key} gap={0.5}>
          <Stack
            direction="row"
            alignItems="baseline"
            justifyContent="space-between"
            gap={1}
            flexWrap="wrap"
          >
            <Typography variant="body2" fontWeight={600}>
              {label}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {meta}
            </Typography>
            <Typography variant="body2" sx={{ ml: "auto" }}>
              {amount} · {shareText}
            </Typography>
          </Stack>
          <TickMeter label={`${label} share of volume`} value={share * 100} valueText={shareText} />
        </Stack>
      ))}
    </Stack>
  );
}
