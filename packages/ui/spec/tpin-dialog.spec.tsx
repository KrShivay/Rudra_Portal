import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLanguage, ThemeProvider, TpinDialog } from "../src/index";

afterEach(() => act(() => setLanguage("en")));

function renderDialog() {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  const dialog = (open: boolean, busy = false) => (
    <ThemeProvider>
      <TpinDialog
        open={open}
        onSubmit={onSubmit}
        onCancel={onCancel}
        busy={busy}
        title="Confirm payment"
        amountLabel="₹500.00"
        forgotTpinLink={<a href="/recover/tpin">Forgot TPIN?</a>}
        error="Incorrect TPIN."
        attemptsLeft={2}
      />
    </ThemeProvider>
  );
  const { rerender } = render(dialog(true));
  return {
    onSubmit,
    onCancel,
    setOpen: (open: boolean, busy?: boolean) => rerender(dialog(open, busy)),
  };
}

it("focuses and labels the masked input and describes validation feedback", () => {
  renderDialog();
  const dialog = screen.getByRole("dialog", { name: "Confirm payment" });
  expect(dialog).toHaveTextContent("₹500.00");
  const input = screen.getByLabelText(/^TPIN/);
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute("type", "password");
  expect(input).toHaveAttribute("inputmode", "numeric");
  expect(input).toHaveAttribute("autocomplete", "new-password");
  expect(input).toHaveAttribute("pattern", "[0-9]{6}");
  expect(input).toHaveAccessibleDescription("Incorrect TPIN. 2 attempts left.");
  expect(screen.getByRole("link", { name: "Forgot TPIN?" })).toHaveAttribute(
    "href",
    "/recover/tpin",
  );
});

it("requires six digits, submits through the form on Enter and clears immediately", () => {
  const { onSubmit } = renderDialog();
  const input = screen.getByLabelText<HTMLInputElement>(/^TPIN/);
  const confirm = screen.getByRole<HTMLButtonElement>("button", { name: "Confirm" });
  expect(confirm).toBeDisabled();
  fireEvent.change(input, { target: { value: "12a" } });
  expect(input).toHaveValue("12");
  expect(confirm).toBeDisabled();
  fireEvent.change(input, { target: { value: "135790" } });
  expect(confirm).toBeEnabled();
  // JSDOM does not perform the browser's implicit form submission from a key event.
  act(() => {
    if (fireEvent.keyDown(input, { key: "Enter" })) input.form?.requestSubmit(confirm);
  });
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith("135790");
  expect(input).toHaveValue("");
  expect(confirm).toBeDisabled();
});

it("clears on cancel or external close, including before the exit transition completes", () => {
  const { setOpen, onCancel, onSubmit } = renderDialog();
  const input = screen.getByLabelText(/^TPIN/);
  fireEvent.change(input, { target: { value: "135790" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(input).toHaveValue("");
  fireEvent.change(input, { target: { value: "135790" } });
  setOpen(false);
  expect(input).toHaveValue("");
  setOpen(true, true);
  const sending = screen.getByRole("button", { name: "Sending…", busy: true });
  expect(sending).toBeDisabled();
  expect(input).toHaveAttribute("readonly");
  fireEvent.submit(input.closest("form")!);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onSubmit).not.toHaveBeenCalled();
});

it("updates the default title, helper text and actions when the language switches to Hindi", async () => {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  const { rerender } = render(
    <TpinDialog open busy={false} onSubmit={onSubmit} onCancel={onCancel} />,
  );
  expect(screen.getByRole("dialog", { name: "Confirm with TPIN" })).toBeVisible();

  act(() => setLanguage("hi"));
  expect(await screen.findByRole("dialog", { name: "टीपिन से पुष्टि करें" })).toBeVisible();
  expect(screen.getByLabelText("टीपिन")).toHaveAccessibleDescription(
    "अपना 6 अंकों का लेन-देन पिन दर्ज करें।",
  );
  expect(screen.getByRole("button", { name: "रद्द करें" })).toBeVisible();
  expect(screen.getByRole("button", { name: "पुष्टि करें" })).toBeDisabled();

  rerender(
    <TpinDialog
      open
      busy
      title="Approve payout"
      attemptsLeft={1}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />,
  );
  expect(screen.getByRole("dialog", { name: "Approve payout" })).toBeVisible();
  expect(screen.getByLabelText("टीपिन")).toHaveAccessibleDescription("1 प्रयास बाकी है।");
  expect(screen.getByRole("button", { name: "भेज रहे हैं…", busy: true })).toBeDisabled();
});
