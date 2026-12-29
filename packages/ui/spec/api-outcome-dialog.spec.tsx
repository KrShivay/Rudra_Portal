import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiOutcomeDialog, setLanguage, ThemeProvider, type ApiOutcomeDialogProps } from "../src";

const support = {
  occurredAt: Date.UTC(2026, 11, 4, 7, 1, 5),
  version: "2.3.0",
  build: "20261204T070000Z",
  requestId: "req-42-abcd-1234",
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
  setLanguage("en");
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
  [undefined, [], ""],
  [
    { agentCode: "10000042", maskedMobile: "••••1234", mobile: "9999001234" },
    ["Agent code 10000042", "Mobile ••••1234"],
    "Agent code10000042Mobile9999001234",
  ],
  [
    { agentCode: "staff@backoffice.example", label: "Staff" },
    ["Staff staff@backoffice.example"],
    "Staffstaff@backoffice.example",
  ],
] as const)(
  "shows who and when at once, collapses the rest and copies a masked mobile for identity %j",
  async (identity, accountLines, summary) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      renderOutcome({ support: { ...support, identity } });
      const footer = within(screen.getByTestId("support-details"));
      const toggle = footer.getByRole("button", { name: "Show details" });
      const when = "04 Dec 2026, 12:31:05 IST";
      const lines = ["App 2.3.0 · Build 20261204T070000Z", "Ref req-42-abcd-1234"];
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByTestId("support-details-summary")).toHaveTextContent(
        `${summary}Date and time${when}`,
      );
      expect(footer.getByText("Ref req-42-a")).toBeVisible();
      for (const line of lines) expect(footer.queryByText(line)).toBeNull();
      await act(async () =>
        fireEvent.click(footer.getByRole("button", { name: "Copy support details" })),
      );
      expect(writeText).toHaveBeenCalledWith([...accountLines, when, ...lines].join("\n"));
      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(toggle).toHaveTextContent("Hide details");
      for (const line of lines) expect(footer.getByText(line)).toBeVisible();
      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveTextContent("Show details");
      expect(footer.queryByText("Ref req-42-abcd-1234")).toBeNull();
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  },
);

it("localizes the agent-only summary and details in Hindi", async () => {
  setLanguage("hi");
  renderOutcome({
    support: { ...support, requestId: undefined, identity: { agentCode: "10000042" } },
  });
  const footer = within(screen.getByTestId("support-details"));
  expect(await footer.findByText("एजेंट कोड")).toBeVisible();
  expect(footer.getByText("10000042")).toBeVisible();
  expect(footer.getByText("दिनांक और समय")).toBeVisible();
  expect(footer.getByRole("button", { name: "सहायता विवरण कॉपी करें" })).toBeVisible();
  fireEvent.click(footer.getByRole("button", { name: "विवरण दिखाएँ" }));
  expect(footer.getByRole("button", { name: "विवरण छिपाएँ" })).toBeVisible();
});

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

it("localizes the result status and the default close and retry actions in Hindi", async () => {
  renderOutcome({ onRetry: vi.fn() });
  act(() => setLanguage("hi"));
  const dialog = within(screen.getByRole("alertdialog", { name: "Request failed" }));
  expect(await dialog.findByRole("button", { name: "बंद करें" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "फिर कोशिश करें" })).toBeEnabled();
  expect(dialog.getByRole("img", { name: "विफल" })).toBeVisible();
  expect(dialog.getByText("विफल", { selector: "span" })).toBeVisible();
});
