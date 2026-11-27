import type { ReactNode } from "react";
import { Box, Paper, Typography, useMediaQuery, useTheme } from "@mui/material";
import { Amount } from "./Amount";
import { KpiTile } from "./KpiTile";

export function WalletBalanceTile({
  label = "Wallet balance",
  available,
  preview,
  children,
}: {
  label?: string;
  /** Wallet amounts in paise. */
  available: number;
  preview?: { label: string; delta: number };
  children?: ReactNode;
}) {
  const compact = useMediaQuery(useTheme().breakpoints.down("sm"));
  if (!compact) {
    return (
      <KpiTile
        label={label}
        tone="band"
        value={<Amount value={available / 100} variant="hero" />}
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
        color: "var(--rd-fx-primary-foreground)",
        "--rd-kpi-out": "var(--rd-fx-band-negative)",
      }}
    >
      <Typography component="div" variant="caption">
        <Typography component="h2" aria-label={label} variant="inherit" sx={{ display: "inline" }}>
          Wallet
        </Typography>{" "}
        <Amount value={available / 100} />
        {preview && (
          <>
            <Box component="span" aria-hidden="true">
              {" "}
              ·{" "}
            </Box>
            <Box component="span">
              {preview.label} <Amount value={(available + preview.delta) / 100} />
            </Box>
          </>
        )}
      </Typography>
    </Paper>
  );
}
