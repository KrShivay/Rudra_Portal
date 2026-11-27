import { Box, Typography } from "@mui/material";
import { Fragment, type ReactNode } from "react";
import { CopyButton } from "./CopyButton";
import { tabularNumerals } from "./theme";

export type KeyValueListProps = {
  rows: readonly { label: string; value: ReactNode; copyText?: string }[];
  inline?: boolean;
};

/** Lay out receipt details with aligned values and optional copy controls. */
export function KeyValueList({ rows, inline }: KeyValueListProps) {
  return (
    <Box
      component={inline ? "div" : "dl"}
      sx={{
        display: "grid",
        gridTemplateColumns: inline ? "minmax(0, 1fr)" : "minmax(0, auto) minmax(0, 1fr)",
        columnGap: 2,
        rowGap: 0.5,
        m: 0,
        alignItems: "baseline",
        overflowWrap: "anywhere",
        ...tabularNumerals,
      }}
    >
      {rows.map(({ label, value, copyText }, index) => {
        const key = `${label}-${index}`;
        const copy = copyText !== undefined && (
          <CopyButton text={copyText} label={`Copy ${label}`} />
        );
        return inline ? (
          <Box
            key={key}
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Typography variant="body2">
              {label}: {value}
            </Typography>
            {copy}
          </Box>
        ) : (
          <Fragment key={key}>
            <Typography component="dt" variant="body2" color="text.secondary" textAlign="start">
              {label}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, textAlign: "end" }}>
              {value}
              {copy}
            </Typography>
          </Fragment>
        );
      })}
    </Box>
  );
}
