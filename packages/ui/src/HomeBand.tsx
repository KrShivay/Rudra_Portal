import type { PropsWithChildren, ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";

const mobile = "@media (max-width: 599.95px)";

/** Dark Home band: date, greeting, actions and a grid of KPI tiles. */
export function HomeBand({
  date,
  greeting,
  actions,
  children,
}: PropsWithChildren<{ date: string; greeting: string; actions: ReactNode }>) {
  return (
    <Stack
      component="section"
      aria-label="Today at a glance"
      sx={{
        bgcolor: "var(--rd-fx-band)",
        color: "var(--rd-p-navigation-active-text)",
        border: "1px solid var(--rd-fx-band-border)",
        borderRadius: "20px",
        p: 3,
        gap: "22px",
        "& :focus-visible, & .Mui-focusVisible": { outlineColor: "var(--rd-fx-band-link)" },
        [mobile]: { p: 2.5, gap: 2, borderRadius: "20px 20px 28px 28px" },
      }}
    >
      <Stack
        direction="row"
        alignItems="end"
        justifyContent="space-between"
        gap={2}
        flexWrap="wrap"
      >
        <Box>
          <Typography variant="body2" color="var(--rd-fx-band-muted)">
            {date}
          </Typography>
          <Typography
            component="p"
            sx={{
              mt: 0.5,
              fontSize: { xs: "1.25rem", sm: "1.75rem" },
              fontWeight: 600,
              letterSpacing: "-.025em",
            }}
          >
            {greeting}
          </Typography>
        </Box>
        <Stack
          direction="row"
          gap={1}
          flexWrap="wrap"
          sx={{
            [mobile]: { display: "none" },
            "& > *": { borderRadius: "var(--rd-fx-radius-pill)", px: 2 },
            "& > a": { borderColor: "var(--rd-fx-band-muted)" },
            "& > button": {
              bgcolor: "var(--rd-p-navigation-active-text)",
              color: "var(--rd-fx-band)",
              "&:hover": { bgcolor: "var(--rd-fx-band-link)" },
              "&.Mui-disabled": {
                color: "var(--rd-fx-band-muted)",
                bgcolor: "var(--rd-fx-band-tile)",
              },
            },
          }}
        >
          {actions}
        </Stack>
      </Stack>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 205px), 1fr))",
          gap: "12px",
          [mobile]: {
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 1,
            "& > section": {
              p: 1,
              gap: 0.25,
              "& > h2": { fontSize: "var(--rd-fx-type-caption)" },
              "& > div:first-of-type": {
                fontSize: "clamp(var(--rd-fx-type-caption), 3.8vw, 1.0625rem)",
                lineHeight: 1.4,
              },
              "& > div.MuiStack-root": { display: "none" },
            },
          },
          "& [data-band-add]": {
            display: "none",
            [mobile]: {
              display: "inline-flex",
              position: "absolute",
              right: 0,
              bottom: 0,
              borderRadius: "var(--rd-fx-radius-pill)",
              bgcolor: "var(--rd-p-navigation-active-text)",
              color: "var(--rd-fx-band)",
              "&:hover": { bgcolor: "var(--rd-fx-band-link)" },
            },
          },
          "& figure": { flex: "0 1 64px", minWidth: 32, color: "var(--rd-fx-band-link)" },
          "& figure svg path[vector-effect]": { stroke: "currentColor" },
        }}
      >
        {children}
      </Box>
    </Stack>
  );
}
