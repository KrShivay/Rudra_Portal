import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiOutcomeDialog, ThemeProvider, type ApiOutcomeDialogProps } from "../src";

const support = {
  occurredAt: Date.UTC(2026, 11, 4, 7, 1, 5),
  version: "2.3.0",
  build: "20261204T070000Z",
  requestId: "req-42",
};

function renderOutcome(props: Partial<ApiOutcomeDialogProps> = {}) {
  return render(
    <ThemeProvider>
      <ApiOutcomeDialog
        open
        severity="error"
        title="Request failed"
        message={"Keep  this text.\nTry again later."}
        support={support}
        onClose={vi.fn()}
        {...props}
      />
    </ThemeProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("labels and describes the alert, focuses Close, and keeps it open until dismissal", () => {
  vi.useFakeTimers();
  const onClose = vi.fn();
  renderOutcome({ onClose });
  const dialog = screen.getByRole("alertdialog", { name: "Request failed" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  const description = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
  expect(description?.textContent).toBe("Keep  this text.\nTry again later.");
  expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus();
  act(() => vi.advanceTimersByTime(60_000));
  expect(dialog).toBeVisible();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledOnce();
});

it.each([
  [undefined, []],
  [{ agentCode: "10000042", maskedMobile: "••••1234" }, ["Agent code 10000042", "Mobile ••••1234"]],
  [{ agentCode: "staff@backoffice.example", label: "Staff" }, ["Staff staff@backoffice.example"]],
] as const)(
  "shows and copies the exact support lines for identity %j",
  (identity, accountLines) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      renderOutcome({ support: { ...support, identity } });
      const dialog = screen.getByRole("alertdialog");
      const lines = [
        ...accountLines,
        "04 Dec 2026, 12:31:05 IST",
        "App 2.3.0 · Build 20261204T070000Z",
        "Ref req-42",
      ];
      for (const line of lines) expect(within(dialog).getByText(line)).toBeVisible();
      if (!identity) expect(within(dialog).queryByText(/Agent code|Staff|Mobile/)).toBeNull();
      fireEvent.click(within(dialog).getByRole("button", { name: "Copy support details" }));
      expect(writeText).toHaveBeenCalledWith(lines.join("\n"));
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  },
);

it("enables an explicit Retry action when the deadline passes", () => {
  vi.useFakeTimers();
  const onRetry = vi.fn();
  renderOutcome({ retryAt: Date.now() + 2000, onRetry });
  expect(screen.getByRole("button", { name: "Try again in 2 s" })).toBeDisabled();
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole("button", { name: "Try again in 1 s" })).toBeDisabled();
  act(() => vi.advanceTimersByTime(1000));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(onRetry).toHaveBeenCalledOnce();
});
