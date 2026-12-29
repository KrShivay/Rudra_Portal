import { useState, type ReactNode } from "react";
import { Paper, Typography, useMediaQuery, useTheme } from "@mui/material";
import { KpiTile } from "./KpiTile";
import { MaskedBalance } from "./MaskedBalance";

export function WalletBalanceTile({
  label = "Wallet balance",
  available,
  children,
}: {
  label?: string;
  /** Wallet amounts in paise. */
  available: number;
  preview?: { label: string; delta: number };
  children?: ReactNode;
}) {
  const [revealed, setRevealed] = useState(false);
  const compact = useMediaQuery(useTheme().breakpoints.down("sm"));
  if (!compact) {
    return (
      <KpiTile
        label={label}
        tone="band"
        value={
          <MaskedBalance
            amount={available}
            revealed={revealed}
            onToggle={() => setRevealed((v) => !v)}
            variant="hero"
          />
        }
        delta={children}
      />
    );
  }

  return (
    <Paper
      component="section"
      aria-label={label}
      variant="outlined"
      sx={{
        p: "var(--rd-fx-space-1)",
        borderColor: "var(--rd-fx-band-border)",
        bgcolor: "var(--rd-fx-band)",
        color: "var(--rd-p-navigation-active-text)",
        "--rd-kpi-out": "var(--rd-fx-band-negative)",
      }}
    >
      <Typography component="div" variant="caption">
        <Typography component="h2" aria-label={label} variant="inherit" sx={{ display: "inline" }}>
          Wallet
        </Typography>{" "}
        <MaskedBalance
          amount={available}
          revealed={revealed}
          onToggle={() => setRevealed((v) => !v)}
          compact
        />
      </Typography>
    </Paper>
  );
}
