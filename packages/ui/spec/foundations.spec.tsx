import { render, screen } from "@testing-library/react";
import { cssVar } from "@rd/tokens";
import { expect, it } from "vitest";
import { Amount, StatusPill, TickMeter } from "../src/index";

it.each([
  ["success", "Success"],
  ["pending", "Pending"],
  ["failed", "Failed"],
  ["reversed", "Reversed"],
  ["info", "Pending"],
  ["unknown", "Pending"],
  [undefined, "Pending"],
])("shows a labeled outcome icon for %s", (status, label) => {
  render(<StatusPill status={status} />);
  const pill = screen.getByText(label);
  expect(pill).toBeVisible();
  expect(pill.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});

it("formats rupees with Indian grouping, paise and right alignment", () => {
  render(
    <table>
      <tbody>
        <tr>
          <td>
            <Amount value={124500} />
          </td>
        </tr>
      </tbody>
    </table>,
  );
  expect(screen.getByText("₹1,24,500.00")).toHaveStyle({
    display: "block",
    textAlign: "right",
  });
});

it.each([
  [2000, "out", "−₹2,000.00", "out", "fx-status-failed-fg"],
  [54, "in", "+₹54.00", "in", "fx-status-success-fg"],
  [-1.5, undefined, "−₹1.50", "out", "fx-status-failed-fg"],
] as const)(
  "pairs the sign and tone for %s with direction %s",
  (value, sign, text, tone, token) => {
    render(<Amount value={value} sign={sign} />);
    expect(screen.getByText(text)).toHaveStyle({
      color: `var(--rd-kpi-${tone}, ${cssVar(token)})`,
    });
  },
);

it("uses smaller, muted spans for the hero currency symbol and paise", () => {
  render(<Amount value={48250.75} variant="hero" />);
  const currency = screen.getByText("₹");
  const paise = screen.getByText(".75");
  expect(currency.parentElement).toHaveTextContent("₹48,250.75");
  expect(currency).toHaveStyle({ fontSize: `max(${cssVar("fx-type-caption")}, .6em)` });
  expect(paise).toHaveStyle({ fontSize: `max(${cssVar("fx-type-caption")}, .7em)` });
  expect(currency).toHaveStyle({ color: `var(--rd-kpi-muted, ${cssVar("fx-text-tertiary")})` });
  expect(paise).toHaveStyle({ color: `var(--rd-kpi-muted, ${cssVar("fx-text-tertiary")})` });
});

it("exposes the meter range, current value and optional formatted value", () => {
  const { rerender } = render(
    <TickMeter label="Daily limit used" value={37000} max={50000} valueText="₹37,000 of ₹50,000" />,
  );
  const meter = screen.getByRole("meter", { name: "Daily limit used" });
  expect(meter).toHaveAttribute("aria-valuemin", "0");
  expect(meter).toHaveAttribute("aria-valuemax", "50000");
  expect(meter).toHaveAttribute("aria-valuenow", "37000");
  expect(meter).toHaveAttribute("aria-valuetext", "₹37,000 of ₹50,000");
  expect(getComputedStyle(meter).backgroundImage).not.toContain("repeating-linear-gradient");
  rerender(<TickMeter label="Daily limit used" value={150} />);
  expect(meter).toHaveAttribute("aria-valuemax", "100");
  expect(meter).toHaveAttribute("aria-valuenow", "100");
});
