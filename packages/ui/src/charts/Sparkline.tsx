import { cssVar } from "@rd/tokens";
import { ChartFrame, chartRange, type ChartProps } from "./ChartFrame";

export type SparklineProps = ChartProps & { data: readonly number[]; xLabels?: readonly string[] };

/** Plot a compact trend with optional labels for each data point. */
export function Sparkline({ data, xLabels, ...props }: SparklineProps) {
  const width = 84;
  const height = 32;
  const inset = 3;
  const rows = data.map((value, index) => ({
    label: xLabels?.[index] ?? String(index + 1),
    values: [Number.isFinite(value) ? value : null],
  }));
  const { min, max } = chartRange(data.filter(Number.isFinite));
  const x = (i: number) =>
    data.length < 2 ? width / 2 : inset + (i * (width - 2 * inset)) / (data.length - 1);
  const y = (value: number) =>
    height - inset - ((value - min) / (max - min)) * (height - 2 * inset);
  const color = cssVar("fx-chart-1");
  const segments: { first: number; last: number; line: string }[] = [];
  for (const [i, value] of data.entries()) {
    if (!Number.isFinite(value)) continue;
    const point = `${x(i)} ${y(value)}`;
    const previous = segments.at(-1);
    if (previous && previous.last === i - 1) {
      previous.last = i;
      previous.line += `L${point}`;
    } else {
      segments.push({ first: i, last: i, line: `M${point}` });
    }
  }

  return (
    <ChartFrame {...props} rows={rows} columns={["Value"]} viewBox={`0 0 ${width} ${height}`}>
      {() => (
        <>
          {segments.map(({ first, last, line }) =>
            first === last ? (
              <circle key={first} cx={x(first)} cy={y(data[first])} r="3" fill={color} />
            ) : (
              <path
                key={first}
                d={line}
                fill="none"
                stroke={color}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            ),
          )}
        </>
      )}
    </ChartFrame>
  );
}
