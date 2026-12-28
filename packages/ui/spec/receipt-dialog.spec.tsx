import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  ReceiptDialog,
  ServicePaymentReceipt,
  setLanguage,
  ThemeProvider,
  receiptShareText,
} from "../src/index";

const completedAt = "2026-11-18T18:45:00Z";
const text = "Brand - Recharge receipt\nAmount: ₹125.50";

function show() {
  render(
    <ThemeProvider>
      <ReceiptDialog
        open
        onClose={() => {}}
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
  act(() => setLanguage("en"));
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "share");
});

it("localizes receipt card labels and dialog actions in Hindi", async () => {
  show();
  act(() => setLanguage("hi"));
  expect(await screen.findByRole("dialog", { name: "भुगतान रसीद" })).toBeVisible();
  expect(screen.getByRole("article", { name: "भुगतान रसीद" })).toBeVisible();
  expect(screen.getByText("लेन-देन आईडी")).toBeVisible();
  expect(screen.getByText("पूरा हुआ", { selector: "span" })).toBeVisible();
  for (const name of ["प्रिंट करें", "WhatsApp पर शेयर करें", "बंद करें"]) {
    expect(screen.getByRole("button", { name })).toBeVisible();
  }
});

it("localizes the service receipt defaults and share text while keeping label overrides", async () => {
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  const props = {
    open: true,
    status: "success",
    amount: 12550,
    id: "txn-1",
    timestamp: completedAt,
    shareRecipient: "Example Customer",
    onClose: vi.fn(),
    onInvoice: vi.fn(),
    onNew: vi.fn(),
  } as const;
  const { rerender } = render(<ServicePaymentReceipt {...props} />);
  act(() => setLanguage("hi"));
  expect(await screen.findByRole("dialog", { name: "भुगतान रसीद" })).toBeVisible();
  expect(screen.getByText("लेन-देन आईडी")).toBeVisible();
  expect(screen.getByTestId("payment-receipt-copy-id")).toBeVisible();
  expect(screen.getByText("सफल")).toBeVisible();
  expect(screen.getByRole("button", { name: "रसीद देखें" })).toBeVisible();
  expect(screen.getByRole("button", { name: "नया लेन-देन" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "WhatsApp पर शेयर करें" }));
  const shareUrl = new URL(String(open.mock.calls[0]?.[0]));
  expect(shareUrl.searchParams.get("text")).toContain("राशि: ₹125.50");
  expect(shareUrl.searchParams.get("text")).toContain("पूरा हुआ: ");

  rerender(
    <ServicePaymentReceipt
      {...props}
      title="Custom receipt"
      idLabel="Payment code"
      invoiceLabel="Open invoice"
      newLabel="Start again"
    />,
  );
  expect(screen.getByRole("dialog", { name: "Custom receipt" })).toBeVisible();
  expect(screen.getByText("Payment code")).toBeVisible();
  expect(screen.getByRole("button", { name: "Open invoice" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Start again" })).toBeVisible();
});

it("renders the receipt card with Print, Share and Close actions", () => {
  show();
  expect(screen.getByRole("dialog", { name: "Payment receipt" })).toBeVisible();
  expect(screen.getByRole("article", { name: "Payment receipt" })).toBeVisible();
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

it("shows customer collection only on success and guards New transaction and N while pending", () => {
  const onNew = vi.fn();
  const base = {
    open: true,
    onClose: vi.fn(),
    onNew,
    amount: 20900,
    id: "txn-pending",
    message: "Operator is processing the request.",
    statusCheck: { checking: false, onCheck: vi.fn() },
  } as const;
  const { rerender } = render(
    <ThemeProvider>
      <ServicePaymentReceipt {...base} status="pending" title="Recharge pending" />
    </ThemeProvider>,
  );
  const dialog = screen.getByRole("dialog", { name: "Recharge pending" });
  expect(dialog).toHaveTextContent("₹209.00");
  expect(screen.getByText("Operator is processing the request.")).toBeVisible();
  expect(screen.queryByText("Collected from customer")).toBeNull();
  expect(screen.queryByText("Collect from customer")).toBeNull();
  expect(screen.getByRole("button", { name: "Print" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Check status" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New transaction" })).toBeNull();
  fireEvent.keyDown(dialog, { key: "n" });
  expect(onNew).not.toHaveBeenCalled();

  rerender(
    <ThemeProvider>
      <ServicePaymentReceipt
        {...base}
        status="failed"
        title="Recharge failed"
        statusCheck={undefined}
      />
    </ThemeProvider>,
  );
  expect(screen.queryByText("Collected from customer")).toBeNull();
  expect(screen.queryByText("Collect from customer")).toBeNull();
  expect(screen.getByRole("button", { name: "New transaction" })).toBeVisible();
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Recharge failed" }), { key: "n" });
  expect(onNew).toHaveBeenCalledTimes(1);

  rerender(
    <ThemeProvider>
      <ServicePaymentReceipt
        {...base}
        status="success"
        title="Recharge successful"
        timestamp={completedAt}
        statusCheck={undefined}
      />
    </ThemeProvider>,
  );
  expect(screen.getByText("Collected from customer")).toBeVisible();
  expect(screen.getByRole("button", { name: "New transaction" })).toBeVisible();
});
