import { useEffect, useId, useState, type ReactNode } from "react";
import { Box } from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import { cssVar } from "@rd/tokens";
import { focusRing, tabularNumerals } from "../theme";

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 20 });
export const formatChartValue = (value: number) => number.format(value);

export type ChartDatum = { label: string; value: number };
export type ChartProps = { label: string; formatValue?: (value: number) => string };
export type ChartRow = { label: string; values: readonly (number | null)[] };

type Props = ChartProps & {
  rows: readonly ChartRow[];
  columns: readonly string[];
  viewBox: string;
  children: (active: number | null, setHover: (index: number | null) => void) => ReactNode;
};

export function ChartFrame({
  label,
  rows,
  columns,
  viewBox,
  children,
  formatValue = formatChartValue,
}: Props) {
  const instructions = useId();
  const [hover, setHover] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const index = hover ?? cursor;
  const active = index === null ? undefined : rows[index];
  useEffect(() => {
    if (hover === null) return;
    function dismissHover(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setHover(null);
    }
    document.addEventListener("keydown", dismissHover);
    return () => document.removeEventListener("keydown", dismissHover);
  }, [hover]);

  const format = (value: number | null | undefined) => (value == null ? "—" : formatValue(value));
  return (
    <Box component="figure" sx={{ m: 0, color: "text.secondary", ...tabularNumerals }}>
      <Box onMouseLeave={() => setHover(null)} sx={{ position: "relative" }}>
        <Box
          component="svg"
          viewBox={viewBox}
          role="img"
          aria-label={`${label}, ${rows.length} ${rows.length === 1 ? "data point" : "data points"}`}
          aria-describedby={rows.length ? instructions : undefined}
          tabIndex={rows.length ? 0 : undefined}
          onFocus={() => setCursor(rows.length ? 0 : null)}
          onBlur={() => setCursor(null)}
          onKeyDown={(event) => {
            if (!rows.length) return;
            let next = Math.min(cursor ?? 0, rows.length - 1);
            switch (event.key) {
              case "ArrowLeft":
              case "ArrowUp":
                next = Math.max(0, next - 1);
                break;
              case "ArrowRight":
              case "ArrowDown":
                next = Math.min(rows.length - 1, next + 1);
                break;
              case "Home":
                next = 0;
                break;
              case "End":
                next = rows.length - 1;
                break;
              case "Escape":
                if (!active) return;
                event.stopPropagation();
                setCursor(null);
                setHover(null);
                return;
              default:
                return;
            }
            event.preventDefault();
            setHover(null);
            setCursor(next);
          }}
          sx={{
            width: "100%",
            height: "auto",
            display: "block",
            borderRadius: 1,
            "&:focus-visible": focusRing,
          }}
        >
          {children(active ? index : null, setHover)}
        </Box>
        <Box
          sx={
            active
              ? {
                  position: "absolute",
                  top: 4,
                  right: 4,
                  maxWidth: "calc(100% - 8px)",
                  overflowWrap: "anywhere",
                  p: 0.75,
                  color: "text.primary",
                  bgcolor: "background.paper",
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                  boxShadow: cssVar("fx-elevation-xs"),
                  typography: "caption",
                }
              : visuallyHidden
          }
        >
          {active && (
            <div role="tooltip">
              <strong>{active.label}</strong>
              {columns.map((column, i) => (
                <div key={i}>
                  {column}: {format(active.values[i])}
                </div>
              ))}
            </div>
          )}
        </Box>
        <Box aria-live="polite" sx={visuallyHidden}>
          {cursor !== null &&
            rows[cursor] &&
            [
              rows[cursor].label,
              ...columns.map((column, i) => `${column}: ${format(rows[cursor].values[i])}`),
            ].join(". ")}
        </Box>
        {!rows.length && <Box sx={{ typography: "caption", textAlign: "center" }}>No data</Box>}
      </Box>
      <Box sx={visuallyHidden}>
        <span id={instructions}>
          Use arrow keys to explore values. A data table follows the chart.
        </span>
        <table>
          <caption>{label} data</caption>
          <thead>
            <tr>
              <th scope="col">Label</th>
              {columns.map((column, i) => (
                <th scope="col" key={i}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, values }, i) => (
              <tr key={i}>
                <th scope="row">{label}</th>
                {columns.map((_column, columnIndex) => (
                  <td key={columnIndex}>{format(values[columnIndex])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Box>
    </Box>
  );
}

export function chartRange(values: readonly number[], includeZero = false) {
  let min = includeZero ? 0 : Infinity;
  let max = includeZero ? 0 : -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (min === Infinity) return { min: 0, max: 1 };
  return { min, max: max === min ? min + 1 : max };
}

export function shortChartLabel(label: string, length: number) {
  return label.length > length ? `${label.slice(0, length - 1)}…` : label;
}
