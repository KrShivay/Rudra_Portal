import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MaskedBalance, ThemeProvider } from "../src";

describe("MaskedBalance", () => {
  it("masks the balance by default without putting the amount in the DOM, and toggles on eye click", () => {
    const onToggle = vi.fn();
    const onRefresh = vi.fn();
    const { rerender } = render(
      <ThemeProvider>
        <MaskedBalance amount={125000} revealed={false} onToggle={onToggle} onRefresh={onRefresh} />
      </ThemeProvider>,
    );

    expect(screen.getByText("₹ ••••")).toBeVisible();
    expect(screen.queryByText(/1,250/)).toBeNull();
    expect(document.body.textContent).not.toContain("1,250");

    fireEvent.click(screen.getByRole("button", { name: "Show balance" }));
    expect(onToggle).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Refresh balance" }));
    expect(onRefresh).toHaveBeenCalledOnce();

    rerender(
      <ThemeProvider>
        <MaskedBalance amount={125000} revealed={true} onToggle={onToggle} onRefresh={onRefresh} />
      </ThemeProvider>,
    );

    expect(screen.queryByText("₹ ••••")).toBeNull();
    expect(screen.getByText("₹1,250.00")).toBeVisible();
    expect(screen.getByRole("button", { name: "Hide balance" })).toBeVisible();
  });

  it("forwards testId to root, toggle, refresh, and only renders amount testId when revealed", () => {
    const onToggle = vi.fn();
    const onRefresh = vi.fn();
    const { rerender } = render(
      <ThemeProvider>
        <MaskedBalance
          amount={125000}
          revealed={false}
          onToggle={onToggle}
          onRefresh={onRefresh}
          testId="shell-wallet-balance"
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("shell-wallet-balance")).toBeVisible();
    expect(screen.getByTestId("shell-wallet-balance-toggle")).toBeVisible();
    expect(screen.getByTestId("shell-wallet-balance-refresh")).toBeVisible();
    expect(screen.queryByTestId("shell-wallet-balance-amount")).toBeNull();

    rerender(
      <ThemeProvider>
        <MaskedBalance
          amount={125000}
          revealed={true}
          onToggle={onToggle}
          onRefresh={onRefresh}
          testId="shell-wallet-balance"
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("shell-wallet-balance-amount")).toHaveTextContent("₹1,250.00");
  });
});
