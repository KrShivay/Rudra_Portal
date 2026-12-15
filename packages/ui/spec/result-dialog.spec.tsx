import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ResultDialog, ThemeProvider, type ResultDialogProps } from "../src/index";

const action = vi.fn();
const close = vi.fn();

function view(status: ResultDialogProps["status"]) {
  return (
    <ThemeProvider>
      <ResultDialog
        open
        status={status}
        title="Payment result"
        amount={125.5}
        reference={{ label: "Reference", value: "ABC123" }}
        message="Check your transaction details."
        actions={[
          { label: "View receipt", onClick: action },
          { label: "Close", onClick: close, variant: "text" },
        ]}
        onClose={close}
      />
    </ThemeProvider>
  );
}

it("updates the icon and the live status inside the same result dialog", () => {
  const { rerender } = render(view("pending"));
  const dialog = screen.getByRole("dialog", { name: "Payment result" });
  const pendingIcon = within(dialog).getByRole("img", { name: "Pending" });
  const live = dialog.querySelector('[aria-live="polite"]');
  expect(live).toHaveTextContent("Pending");

  rerender(view("success"));
  expect(pendingIcon).not.toBeInTheDocument();
  expect(within(dialog).getByRole("img", { name: "Successful" })).toBeVisible();
  expect(live).toHaveTextContent("Success");

  rerender(view("failed"));
  expect(within(dialog).getByRole("img", { name: "Failed" })).toBeVisible();
  expect(live).toHaveTextContent("Failed");
});

it("renders rupees, the reference, the message and the configured actions", () => {
  render(view("success"));
  const dialog = screen.getByRole("dialog", { name: "Payment result" });
  expect(dialog).toHaveStyle({ maxWidth: "420px" });
  expect(dialog).toHaveTextContent("₹125.50");
  expect(within(dialog).getByText("Reference", { selector: "dt" })).toBeVisible();
  expect(within(dialog).getByText("ABC123", { selector: "dd" })).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Copy Reference" })).toBeVisible();
  expect(dialog).toHaveTextContent("Check your transaction details.");
  const receipt = within(dialog).getByRole("button", { name: "View receipt" });
  expect(receipt).toHaveClass("MuiButton-contained");
  fireEvent.click(receipt);
  expect(action).toHaveBeenCalledOnce();

  const closeButton = within(dialog).getByRole("button", { name: "Close" });
  expect(closeButton).toHaveClass("MuiButton-text");
  fireEvent.click(closeButton);
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});

it("renders wide result content below the message", () => {
  const { rerender } = render(
    <ThemeProvider>
      <ResultDialog
        open
        status="success"
        title="Balance enquiry"
        message="Balance available"
        size="wide"
        actions={[]}
        onClose={close}
      >
        <p>Available balance ₹125.50</p>
      </ResultDialog>
    </ThemeProvider>,
  );
  const dialog = screen.getByRole("dialog", { name: "Balance enquiry" });
  expect(dialog).toHaveStyle({ maxWidth: "600px" });
  const message = within(dialog).getByText("Balance available");
  const balance = within(dialog).getByText("Available balance ₹125.50");
  expect(balance).toBeVisible();
  expect(message.nextElementSibling).toBe(balance);

  rerender(
    <ThemeProvider>
      <ResultDialog open status="success" title="Balance enquiry" actions={[]} onClose={close}>
        <p>Available balance ₹125.50</p>
      </ResultDialog>
    </ThemeProvider>,
  );
  expect(within(dialog).getByText("Available balance ₹125.50")).toBeVisible();
});
