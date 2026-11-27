import { act, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { BarChart, Sparkline } from "../src/index";

it("renders a single-point sparkline and labels its value for keyboard users", () => {
  render(<Sparkline label="Balance trend" data={[150000.75]} xLabels={["Monday"]} />);
  const chart = screen.getByRole("img", { name: "Balance trend, 1 data point" });
  expect(chart.querySelector("circle")).toBeInTheDocument();
  act(() => chart.focus());
  expect(screen.getByRole("tooltip")).toHaveTextContent("Monday");
  expect(screen.getByRole("tooltip")).toHaveTextContent("1,50,000.75");
});

it.each(["horizontal", "vertical"] as const)(
  "draws negative and positive %s bars around zero",
  (orientation) => {
    render(
      <BarChart
        label="Net activity"
        orientation={orientation}
        data={[
          { label: "Debit", value: -25 },
          { label: "Credit", value: 40 },
        ]}
      />,
    );
    const chart = screen.getByRole("img", { name: "Net activity, 2 data points" });
    const bars = chart.querySelectorAll('rect[fill="var(--rd-fx-chart-1)"]');
    expect(bars).toHaveLength(2);
    const direction = orientation === "horizontal" ? "x" : "y";
    const start = Number(bars[0].getAttribute(direction));
    const end = Number(bars[1].getAttribute(direction));
    expect(orientation === "horizontal" ? start < end : start > end).toBe(true);
    expect(
      within(screen.getByRole("table")).getByRole("cell", { name: "-25" }),
    ).toBeInTheDocument();
  },
);

it("highlights today and exposes its value in the volume chart", () => {
  render(
    <BarChart
      label="Volume"
      highlightIndex={1}
      data={[
        { label: "Saturday", value: 30 },
        { label: "Today", value: 40 },
      ]}
    />,
  );
  const chart = screen.getByRole("img", { name: "Volume, 2 data points" });
  const bars = [...chart.querySelectorAll("rect")].filter((rect) => rect.getAttribute("rx"));
  expect(bars[0]).toHaveAttribute("fill", "var(--rd-fx-chart-3)");
  expect(bars[1]).toHaveAttribute("fill", "var(--rd-fx-chart-1)");
  expect(screen.getByRole("row", { name: "Today 40" })).toBeInTheDocument();
});
