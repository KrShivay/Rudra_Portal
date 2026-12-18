import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuickAmounts, ThemeProvider } from "../src";

it("formats paise as grouped rupee chips and marks the current and over-limit amounts", () => {
  const onChange = vi.fn();
  render(
    <ThemeProvider>
      <QuickAmounts
        amounts={[10_000, 100_000, 10_000_000]}
        value={100_000}
        max={100_000}
        onChange={onChange}
        testId="test-quick-amounts"
      />
    </ThemeProvider>,
  );
  const chips = within(screen.getByTestId("test-quick-amounts"));
  const small = chips.getByRole("button", { name: "₹100" });
  const current = chips.getByRole("button", { name: "₹1,000" });
  const overLimit = chips.getByRole("button", { name: "₹1,00,000" });
  expect(small).toHaveAttribute("aria-pressed", "false");
  expect(current).toHaveAttribute("aria-pressed", "true");
  expect(current).toBeEnabled();
  expect(overLimit).toBeDisabled();
  fireEvent.click(overLimit);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(small);
  expect(onChange).toHaveBeenCalledExactlyOnceWith(10_000);
});
