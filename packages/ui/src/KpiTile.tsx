import { useId, type ReactNode } from "react";
import { Box, Link, Stack, Typography } from "@mui/material";
import { cssVar } from "@rd/tokens";
import { tabularNumerals } from "./theme";

export type KpiTileProps = {
  label: string;
  value: ReactNode;
  delta?: ReactNode;
  sparkline?: ReactNode;
  actionLink?: { href: string; label: string };
  tone?: "surface" | "band";
};

export function KpiTile({
  label,
  value,
  delta,
  sparkline,
  actionLink,
  tone = "surface",
}: KpiTileProps) {
  const labelId = useId();
  const band = tone === "band";
  return (
    <Stack
      component="section"
      aria-labelledby={labelId}
      sx={{
        minWidth: 0,
        gap: "8px",
        p: "16px 18px",
        border: "1px solid",
        borderColor: cssVar(band ? "fx-band-tile-border" : "fx-border"),
        borderRadius: cssVar("fx-radius-card"),
        bgcolor: cssVar(band ? "fx-band" : "fx-surface"),
        color: band ? "var(--rd-p-navigation-active-text)" : cssVar("fx-foreground"),
        boxShadow: cssVar(band ? "fx-elevation-none" : "fx-elevation-xs"),
        ...(band && {
          backgroundImage: `linear-gradient(${cssVar("fx-band-tile")}, ${cssVar("fx-band-tile")})`,
          "--rd-kpi-muted": cssVar("fx-band-muted"),
          "--rd-kpi-in": cssVar("fx-band-positive"),
          "--rd-kpi-out": cssVar("fx-band-negative"),
        }),
      }}
    >
      <Typography
        id={labelId}
        component="h2"
        variant="body2"
        fontWeight={500}
        color={`var(--rd-kpi-muted, ${cssVar("fx-muted")})`}
      >
        {label}
      </Typography>
      <Typography
        component="div"
        sx={{
          ...tabularNumerals,
          fontSize: cssVar("fx-type-numeric"),
          lineHeight: "2.375rem",
          letterSpacing: "-.03em",
          fontWeight: 600,
        }}
      >
        {value}
      </Typography>
      {(delta != null || sparkline != null) && (
        <Stack direction="row" gap="8px" alignItems="center" justifyContent="space-between">
          {delta != null && (
            <Typography
              component="div"
              variant="caption"
              color={`var(--rd-kpi-muted, ${cssVar("fx-muted")})`}
            >
              {delta}
            </Typography>
          )}
          {sparkline}
        </Stack>
      )}
      {actionLink && (
        <Box>
          <Link
            variant="body2"
            href={actionLink.href}
            color={band ? cssVar("fx-band-link") : undefined}
            sx={band ? { "&:focus-visible": { outlineColor: cssVar("fx-band-link") } } : undefined}
          >
            {actionLink.label}
          </Link>
        </Box>
      )}
    </Stack>
  );
}
