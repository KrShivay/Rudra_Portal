import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ThemeProvider, ToastProvider, useToast } from "../src/index";

function start() {
  function Controls() {
    const { notify } = useToast();
    return (
      <button
        onClick={() => {
          notify({ message: "First failure" });
          notify({ message: "First failure" });
          notify({ message: "Second notice", severity: "warning" });
          notify({ message: "Second notice", severity: "warning" });
          notify({ message: "First failure" });
        }}
      >
        Notify
      </button>
    );
  }
  render(
    <ThemeProvider>
      <ToastProvider>
        <Controls />
      </ToastProvider>
    </ThemeProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Notify" }));
}

const close = () => screen.getByRole("button", { name: "Close" });
const alert = () => close().closest(".MuiAlert-root");

it("queues one message at a time and collapses consecutive duplicates", () => {
  start();
  expect(alert()).toHaveClass("MuiAlert-filledError");
  expect(alert()).toHaveTextContent("First failure");
  expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent("First failure");
  expect(screen.queryByText("Second notice")).toBeNull();

  fireEvent.click(close());
  expect(alert()).toHaveClass("MuiAlert-filledWarning");
  expect(alert()).toHaveTextContent("Second notice");
  fireEvent.click(close());
  expect(alert()).toHaveTextContent("First failure");
  fireEvent.click(close());
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
});

it("auto-hides each toast before displaying the next", () => {
  vi.useFakeTimers();
  try {
    start();
    act(() => vi.advanceTimersByTime(6000));
    expect(alert()).toHaveTextContent("Second notice");
    act(() => vi.advanceTimersByTime(6000));
    expect(alert()).toHaveTextContent("First failure");
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("shows a selectable Ref line when reference is present and omits it otherwise", () => {
  function RefControls() {
    const { notify } = useToast();
    return (
      <>
        <button onClick={() => notify({ message: "Failed", reference: "req-42" })}>With ref</button>
        <button onClick={() => notify({ message: "Failed", reference: "req-43" })}>
          Same failure
        </button>
        <button onClick={() => notify({ message: "Plain failure" })}>Without ref</button>
      </>
    );
  }
  render(
    <ThemeProvider>
      <ToastProvider>
        <RefControls />
      </ToastProvider>
    </ThemeProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "With ref" }));
  // A burst of the same message from different requests collapses into the first toast.
  fireEvent.click(screen.getByRole("button", { name: "Same failure" }));
  const ref = screen.getByText("Ref: req-42");
  expect(ref).toBeVisible();
  expect(ref).toHaveStyle({ userSelect: "text" });
  fireEvent.click(close());
  expect(screen.queryByText("Ref: req-43")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Without ref" }));
  expect(alert()).toHaveTextContent("Plain failure");
  expect(screen.queryByText(/Ref:/)).toBeNull();
});
