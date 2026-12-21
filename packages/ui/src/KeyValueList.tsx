import { Box, Typography } from "@mui/material";
import { Fragment, type ReactNode } from "react";
import { CopyButton } from "./CopyButton";
import { tabularNumerals } from "./theme";

export type KeyValueListProps = {
  rows: readonly { label: string; value: ReactNode; copyText?: string; copyTestId?: string }[];
  inline?: boolean;
  layout?: "list" | "grid";
  columns?: 1 | 2;
  maxWidth?: number | string;
  labelMaxWidth?: number | string;
};

/** Lay out receipt details with aligned values and optional copy controls. */
export function KeyValueList({
  rows,
  inline,
  layout = "list",
  columns = 2,
  maxWidth,
  labelMaxWidth = 160,
}: KeyValueListProps) {
  if (!inline && layout === "grid") {
    const labelWidth = typeof labelMaxWidth === "number" ? `${labelMaxWidth}px` : labelMaxWidth;
    return (
      <Box
        component="dl"
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            md: columns === 1 ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))",
          },
          columnGap: 3,
          rowGap: 1.5,
          m: 0,
          maxWidth,
          overflowWrap: "anywhere",
          ...tabularNumerals,
        }}
      >
        {rows.map(({ label, value, copyText, copyTestId }, index) => {
          const key = `${label}-${index}`;
          const copy = copyText !== undefined && (
            <CopyButton text={copyText} label={`Copy ${label}`} testId={copyTestId} />
          );
          return (
            <Box
              key={key}
              sx={{
                display: "grid",
                gridTemplateColumns: `minmax(96px, ${labelWidth}) minmax(0, 1fr)`,
                columnGap: 1.5,
                alignItems: "baseline",
                minWidth: 0,
              }}
            >
              <Typography
                component="dt"
                variant="body2"
                color="text.secondary"
                sx={{ fontWeight: 600, textAlign: "start" }}
              >
                {label}
              </Typography>
              <Typography
                component="dd"
                variant="body2"
                sx={{
                  m: 0,
                  fontWeight: 400,
                  textAlign: "start",
                  minWidth: 0,
                  overflowWrap: "anywhere",
                }}
              >
                {value}
                {copy}
              </Typography>
            </Box>
          );
        })}
      </Box>
    );
  }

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
      {rows.map(({ label, value, copyText, copyTestId }, index) => {
        const key = `${label}-${index}`;
        const copy = copyText !== undefined && (
          <CopyButton text={copyText} label={`Copy ${label}`} testId={copyTestId} />
        );
        return inline ? (
          <Box
            key={key}
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "flex-start",
              gap: 0.5,
              overflowWrap: "anywhere",
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 400, overflowWrap: "anywhere" }}>
              <Box component="span" sx={{ fontWeight: 600 }}>
                {label}:
              </Box>{" "}
              {value}
            </Typography>
            {copy}
          </Box>
        ) : (
          <Fragment key={key}>
            <Typography
              component="dt"
              variant="body2"
              color="text.secondary"
              sx={{ fontWeight: 600, textAlign: "start" }}
            >
              {label}
            </Typography>
            <Typography
              component="dd"
              variant="body2"
              sx={{
                m: 0,
                fontWeight: 400,
                textAlign: "start",
                minWidth: 0,
                overflowWrap: "anywhere",
              }}
            >
              {value}
              {copy}
            </Typography>
          </Fragment>
        );
      })}
    </Box>
  );
}
