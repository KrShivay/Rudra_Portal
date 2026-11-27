import { Box } from "@mui/material";

/** Signed change on the dark band: up and down are coloured, with a baseline caption. */
export function Delta({
  change,
  value,
  baseline,
}: {
  change: number;
  value: string;
  baseline: string;
}) {
  return (
    <>
      <Box
        component="span"
        sx={{
          fontWeight: 600,
          color:
            change > 0
              ? "var(--rd-fx-band-positive)"
              : change < 0
                ? "var(--rd-fx-band-negative)"
                : "inherit",
        }}
      >
        {change > 0 ? "↑ " : change < 0 ? "↓ " : ""}
        {value}
      </Box>{" "}
      {baseline}
    </>
  );
}
