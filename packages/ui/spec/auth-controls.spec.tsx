import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { FlowStepper, OtpInput, PinInput, ResendTimer, setLanguage, ThemeProvider } from "../src";

afterEach(() => vi.useRealTimers());

function Field({ pin = false }: { pin?: boolean }) {
  const [value, setValue] = useState("");
  const Input = pin ? PinInput : OtpInput;
  return (
    <ThemeProvider>
      <Input
        label={pin ? "PIN" : "OTP code"}
        value={value}
        onChange={setValue}
        error="Try again."
      />
    </ThemeProvider>
  );
}

it.each([false, true])(
  "edits a single six-digit field with the keyboard and clipboard (PIN: %s)",
  (pin) => {
    const { container } = render(<Field pin={pin} />);
    const field = screen.getByLabelText<HTMLInputElement>(pin ? "PIN" : "OTP code");
    expect(container.querySelectorAll("input")).toHaveLength(1);
    expect(field).toHaveAccessibleName(pin ? "PIN" : "OTP code");
    expect(field).toHaveAccessibleDescription("Try again.");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAttribute("inputmode", "numeric");
    expect(field).toHaveAttribute("autocomplete", pin ? "new-password" : "off");

    act(() => field.focus());
    fireEvent.change(field, { target: { value: "1a2" } });
    expect(field).toHaveValue("12");
    fireEvent.paste(field, { clipboardData: { getData: () => "246 810" } });
    expect(field).toHaveValue("246810");
    expect(field.selectionStart).toBe(6);

    // JSDOM does not apply the keyboard's native edit, so dispatch the resulting input event.
    expect(fireEvent.keyDown(field, { key: "Backspace" })).toBe(true);
    fireEvent.input(field, { target: { value: "24681", selectionStart: 5, selectionEnd: 5 } });
    expect(field).toHaveValue("24681");
    expect(field.selectionStart).toBe(5);
    field.setSelectionRange(2, 4);
    fireEvent.paste(field, { clipboardData: { getData: () => "90" } });
    expect(field).toHaveValue("24901");
    expect(field.selectionStart).toBe(4);
  },
);

it("masks PIN digits and gives the show/hide button a distinct accessible name", () => {
  render(<Field pin />);
  const field = screen.getByLabelText("PIN");
  fireEvent.change(field, { target: { value: "123456" } });
  expect(field).toHaveAttribute("type", "password");
  expect(screen.getAllByText("•")).toHaveLength(6);
  fireEvent.click(screen.getByRole("button", { name: "Show PIN" }));
  expect(field).toHaveAttribute("type", "text");
  expect(field).toHaveValue("123456");
  expect(screen.queryByText("•")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Hide PIN" }));
  expect(field).toHaveAttribute("type", "password");
});

it("localizes the PIN visibility action and its accessible name in Hindi", async () => {
  render(<Field pin />);
  act(() => setLanguage("hi"));
  try {
    const show = await screen.findByRole("button", { name: "PIN दिखाएँ" });
    expect(show).toHaveTextContent("दिखाएँ");
    fireEvent.click(show);
    expect(screen.getByRole("button", { name: "PIN छिपाएँ" })).toHaveTextContent("छिपाएँ");
  } finally {
    act(() => setLanguage("en"));
  }
});

it("counts down, permits a resend at zero seconds, and starts the next countdown", () => {
  vi.useFakeTimers();
  const resend = vi.fn();
  const { rerender } = render(<ResendTimer resendIn={28} sendsLeft={2} onResend={resend} />);
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole("timer")).toHaveTextContent("Resend in 0:27");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(27_000));
  fireEvent.click(screen.getByRole("button", { name: "Resend OTP" }));
  expect(resend).toHaveBeenCalledOnce();
  rerender(<ResendTimer resendIn={30} sendsLeft={1} onResend={resend} />);
  expect(screen.getByRole("timer")).toHaveTextContent("Resend in 0:30");
});

it.each([0, null])(
  "displays a terminal resend status without a button (%s sends left)",
  (sendsLeft) => {
    render(<ResendTimer resendIn={null} sendsLeft={sendsLeft} />);
    expect(screen.getByRole("status")).toHaveTextContent("No more codes can be sent");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  },
);

it("exposes accessible progress and advances both stepper presentations", () => {
  const steps = ["Account", "OTP", "Reset"];
  const { rerender } = render(<FlowStepper steps={steps} activeStep={1} />);
  const progress = within(screen.getByRole("region", { name: "Progress" }));
  expect(progress.getByText("Step 2 of 3")).toBeInTheDocument();
  expect(progress.getByText("OTP").closest("[aria-current]")).toHaveAttribute(
    "aria-current",
    "step",
  );
  rerender(<FlowStepper steps={steps} activeStep={2} />);
  expect(progress.getByText("Step 3 of 3")).toBeInTheDocument();
  expect(progress.getByText("Reset").closest("[aria-current]")).toHaveAttribute(
    "aria-current",
    "step",
  );
});
