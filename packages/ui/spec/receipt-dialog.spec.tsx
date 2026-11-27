import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReceiptDialog, ThemeProvider, receiptShareText } from "../src/index";

const completedAt = "2026-11-18T18:45:00Z";
const text = "Brand - Recharge receipt\nAmount: ₹125.50";

function show() {
  render(
    <ThemeProvider>
      <ReceiptDialog
        open
        onClose={() => {}}
        title="Payment receipt"
        ariaLabel="Recharge receipt"
        amountPaise={12550}
        rows={[{ label: "Mobile number", value: "••••3210" }]}
        transactionId="txn-1"
        completedAt={completedAt}
        shareText={text}
      />
    </ThemeProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "share");
});

it("renders the receipt card with Print, Share and Close actions", () => {
  show();
  expect(screen.getByRole("dialog", { name: "Receipt" })).toBeVisible();
  expect(screen.getByRole("article", { name: "Recharge receipt" })).toBeVisible();
  for (const name of ["Print", "Share on WhatsApp", "Close"]) {
    expect(screen.getByRole("button", { name })).toBeVisible();
  }
});

it("prints through window.print", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  show();
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
});

it("shares with navigator.share when available", () => {
  const share = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  show();
  fireEvent.click(screen.getByRole("button", { name: "Share on WhatsApp" }));
  expect(share).toHaveBeenCalledWith({ text });
  expect(open).not.toHaveBeenCalled();
});

it("opens wa.me with the encoded text when navigator.share is missing", () => {
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  show();
  fireEvent.click(screen.getByRole("button", { name: "Share on WhatsApp" }));
  expect(open).toHaveBeenCalledWith(
    `https://wa.me/?text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener,noreferrer",
  );
});

it("builds a short plain-text summary with an IST time", () => {
  const summary = receiptShareText({
    brand: "Brand",
    title: "Recharge receipt",
    amount: 12550,
    rows: [
      ["Operator", "Example Wireless"],
      ["Mobile number", "••••3210"],
    ],
    reference: "OP-1",
    completedAt,
  });
  expect(summary.split("\n")).toEqual([
    "Brand - Recharge receipt",
    "Amount: ₹125.50",
    "Operator: Example Wireless",
    "Mobile number: ••••3210",
    "Reference: OP-1",
    expect.stringMatching(/^Completed: 19 Nov 2026.*12:15\s*am IST$/i),
  ]);
});
