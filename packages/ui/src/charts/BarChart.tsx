import { cssVar } from "@rd/tokens";
import {
  ChartFrame,
  chartRange,
  shortChartLabel,
  type ChartDatum,
  type ChartProps,
} from "./ChartFrame";

export type BarChartProps = ChartProps & {
  data: readonly ChartDatum[];
  orientation?: "vertical" | "horizontal";
  highlightIndex?: number;
};

/** Compare category values in a vertical or horizontal bar chart. */
export function BarChart({
  data,
  orientation = "vertical",
  highlightIndex,
  ...props
}: BarChartProps) {
  const points = data
    .map((datum, index) => ({ ...datum, highlighted: index === highlightIndex }))
    .filter(({ value }) => Number.isFinite(value));
  const rows = points.map(({ label, value }) => ({ label, values: [value] }));
  const { min, max } = chartRange(
    rows.map(({ values }) => values[0]),
    true,
  );
  const horizontal = orientation === "horizontal";
  const width = 560;
  const height = horizontal ? Math.max(120, rows.length * 34 + 16) : 220;
  const axisStart = horizontal ? 128 : 16;
  const axisEnd = horizontal ? width - 12 : height - 28;
  const crossStart = horizontal ? 8 : 16;
  const crossLength = (horizontal ? height : width) - 2 * crossStart;
  const step = crossLength / Math.max(rows.length, 1);
  const thickness = Math.min(step * 0.68, horizontal ? 18 : 44);
  const scale = (value: number) => {
    const ratio = (value - min) / (max - min);
    return horizontal
      ? axisStart + ratio * (axisEnd - axisStart)
      : axisEnd - ratio * (axisEnd - axisStart);
  };
  const zero = scale(0);
  const labelStride = horizontal ? 1 : Math.max(1, Math.ceil(rows.length / 8));

  return (
    <ChartFrame {...props} rows={rows} columns={["Value"]} viewBox={`0 0 ${width} ${height}`}>
      {(active, setHover) => (
        <>
          <path
            d={
              horizontal
                ? `M${zero} ${crossStart}v${crossLength}`
                : `M${crossStart} ${zero}h${crossLength}`
            }
            stroke={cssVar("fx-border-strong")}
          />
          {rows.map(({ label, values }, i) => {
            const center = crossStart + step * (i + 0.5);
            const along = Math.min(zero, scale(values[0]));
            const extent = Math.max(1, Math.abs(scale(values[0]) - zero));
            const cross = center - thickness / 2;
            return (
              <g key={i} onMouseEnter={() => setHover(i)}>
                <rect
                  x={horizontal ? along : cross}
                  y={horizontal ? cross : along}
                  width={horizontal ? extent : thickness}
                  height={horizontal ? thickness : extent}
                  rx="2"
                  fill={cssVar(
                    highlightIndex === undefined || points[i].highlighted
                      ? "fx-chart-1"
                      : "fx-chart-3",
                  )}
                  stroke={i === active ? cssVar("fx-foreground") : undefined}
                  strokeWidth="2"
                />
                {i % labelStride === 0 && (
                  <text
                    x={horizontal ? axisStart - 8 : center}
                    y={horizontal ? center : height - 8}
                    textAnchor={horizontal ? "end" : "middle"}
                    dominantBaseline={horizontal ? "middle" : undefined}
                    fill="currentColor"
                    fontSize={cssVar("fx-type-caption")}
                  >
                    {shortChartLabel(label, horizontal ? 17 : 8)}
                  </text>
                )}
                <rect
                  x={horizontal ? 0 : center - step / 2}
                  y={horizontal ? center - step / 2 : 0}
                  width={horizontal ? width : step}
                  height={horizontal ? step : height}
                  fill="transparent"
                />
              </g>
            );
          })}
        </>
      )}
    </ChartFrame>
  );
}
