import { act, fireEvent, screen, within } from "@testing-library/react";
import { apiUrl, server, show, signIn } from "./harness";
import { api, createApiStore, type GetTransactionApiResponse } from "@rd/api-client";
import { setLanguage } from "@rd/ui";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { InvoiceDialog, type ReportRow } from "../src";

const id = "41c442ec-2edf-410b-ac16-2f9b56f1af12";
const completedAt = "2026-11-19T07:10:00.000Z";
const url = apiUrl + "/portal/transactions/v1/transactions/" + id;
const common = {
  id,
  createdAt: completedAt,
  updatedAt: completedAt,
  completedAt,
  amount: 12500,
  state: "success",
  reason: null,
  partnerRef: null,
  reversedAt: null,
} as const;

const recharge = {
  ...common,
  service: "recharge",
  receipt: {
    kind: "prepaid",
    operatorName: "Example Wireless",
    circleName: "Karnataka",
    number: "9876543210",
    amount: 12500,
    operatorRef: "OP-9",
    completedAt,
  },
} satisfies GetTransactionApiResponse;

const bill = {
  ...common,
  service: "bbps",
  bbpsReceipt: {
    billerName: "Cedar Power",
    category: "electricity",
    params: { consumerNumber: "1234567890" },
    customerName: "Fictional Customer",
    billNumber: "BILL-10",
    bbpsRef: "BBPS-100",
    approvalRef: "APP-500",
    amount: 12500,
    completedAt,
  },
} satisfies GetTransactionApiResponse;

const transfer = {
  ...common,
  service: "bc",
  amount: 100000,
  dmtReceipt: {
    bankRef: "BANK-100",
    utr: "UTR-200",
    kind: "transfer",
    senderMobile: "9999001122",
    beneficiaryName: "Ravi Fictional",
    bankName: "Example Bank",
    accountNumber: "1234567890",
    ifsc: "FICT0000001",
    mode: "imps",
    amount: 100000,
    fee: 2000,
    completedAt,
  },
} satisfies GetTransactionApiResponse;

const aeps = {
  ...common,
  service: "aeps",
  aepsReceipt: {
    kind: "withdrawal",
    bankName: "Acorn Bank",
    aadhaarMasked: "XXXX XXXX 0124",
    customerMobile: "9999001234",
    amount: 10000,
    rrn: "RRN-100",
    completedAt,
  },
} satisfies GetTransactionApiResponse;

const settlement = {
  ...common,
  service: "settlement",
  amount: 20000,
  settlementReceipt: {
    kind: "payout",
    holderName: "Fictional Agent",
    bankName: "Example Bank",
    accountNumber: "00001234567890",
    ifsc: "FICT0000001",
    mode: "imps",
    amount: 20000,
    fee: 600,
    gst: 108,
    total: 20708,
    bankRef: "BANK-71",
    utr: "EXAMPLE-BANK-UTR-00001",
    completedAt,
  },
} satisfies GetTransactionApiResponse;

function detailResponse(detail: GetTransactionApiResponse) {
  server.use(http.get(url, () => HttpResponse.json(detail)));
}

function share() {
  const opened = vi.spyOn(window, "open").mockImplementation(() => null);
  fireEvent.click(screen.getByRole("button", { name: "Share on WhatsApp" }));
  const url = new URL(String(opened.mock.calls[0]?.[0]));
  expect(url.hostname).toBe("wa.me");
  const text = url.searchParams.get("text");
  expect(text).not.toContain(id);
  return text;
}

it("preserves the recharge receipt and its share text", async () => {
  detailResponse(recharge);
  const onClose = vi.fn();
  show(<InvoiceDialog service="recharge" id={id} onClose={onClose} />);
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  for (const value of ["Prepaid", "OP-9", "Example Wireless", "Karnataka", "9876543210"])
    expect(within(receipt).getByText(value)).toBeVisible();
  expect(within(receipt).getByRole("heading", { name: "Payment receipt" })).toBeVisible();
  expect(within(receipt).getByText(/IST$/)).toBeVisible();
  const text = share();
  for (const line of ["Operator: Example Wireless", "Mobile number: 9876543210", "Reference: OP-9"])
    expect(text).toContain(line);
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledOnce();
});

it("preserves BBPS labels, full consumer number, and references", async () => {
  await signIn();
  detailResponse(bill);
  server.use(
    http.get(apiUrl + "/portal/bbps/v1/categories", () =>
      HttpResponse.json({
        items: [{ code: "electricity", name: "Power bills" }],
      }),
    ),
  );
  show(<InvoiceDialog service="bbps" id={id} onClose={vi.fn()} />);
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  expect(await within(receipt).findByText("Power bills")).toBeVisible();
  for (const value of [
    "Cedar Power",
    "Consumer number",
    "1234567890",
    "Fictional Customer",
    "BILL-10",
    "BBPS-100",
    "APP-500",
  ])
    expect(within(receipt).getByText(value)).toBeVisible();
  const text = share();
  expect(text).toContain("Consumer number: 1234567890");
  expect(text).toContain("Reference: BBPS-100");
});

it("preserves the money transfer receipt and share text", async () => {
  detailResponse(transfer);
  show(<InvoiceDialog service="bc" id={id} onClose={vi.fn()} />);
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  for (const value of [
    "BANK-100",
    "UTR-200",
    "1234567890",
    "IMPS",
    "₹1,000.00",
    "₹20.00",
    "₹1,020.00",
  ])
    expect(receipt).toHaveTextContent(value);
  const text = share();
  for (const line of [
    "Beneficiary: Ravi Fictional",
    "Account number: 1234567890",
    "IFSC: FICT0000001",
    "Mode: IMPS",
    "Bank reference: BANK-100",
    "UTR: UTR-200",
  ])
    expect(text).toContain(line);
});

it("prints a neutral Hindi heading and shows a duplicate bank reference only as UTR", async () => {
  setLanguage("hi");
  try {
    detailResponse({
      ...transfer,
      dmtReceipt: { ...transfer.dmtReceipt, bankRef: "UTR-200", fee: 0 },
    });
    show(<InvoiceDialog service="bc" id={id} onClose={vi.fn()} />);
    const receipt = within(await screen.findByRole("article", { name: "भुगतान रसीद" }));
    expect(receipt.getByRole("heading", { name: "भुगतान रसीद" })).toBeVisible();
    expect(receipt.getAllByText("UTR-200")).toHaveLength(1);
    expect(receipt.queryByText("₹0.00")).toBeNull();
    expect(screen.getByRole("button", { name: "प्रिंट करें" })).toBeVisible();
    expect(screen.getByRole("button", { name: "बंद करें" })).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});

it("preserves the settlement receipt values and copies the full UTR", async () => {
  detailResponse(settlement);
  show(<InvoiceDialog service="settlement" id={id} onClose={vi.fn()} />);
  const receipt = within(await screen.findByRole("article", { name: "Payment receipt" }));
  for (const value of [
    "Fictional Agent",
    "00001234567890",
    "EXAMPLE-BANK-UTR-00001",
    "BANK-71",
    "₹200.00",
    "₹6.00",
    "₹1.08",
    id,
  ])
    expect(receipt.getByText(value)).toBeVisible();
  expect(receipt.getAllByText("₹207.08")).toHaveLength(2);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    await act(async () => fireEvent.click(receipt.getByRole("button", { name: "Copy UTR" })));
    expect(writeText).toHaveBeenCalledWith(settlement.settlementReceipt.utr);
  } finally {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  expect(share()).toContain("UTR: EXAMPLE-BANK-UTR-00001");
});

it("uses the account verification receipt title and rows", async () => {
  detailResponse({
    ...transfer,
    dmtReceipt: {
      ...transfer.dmtReceipt,
      kind: "verify",
      mode: undefined,
      utr: undefined,
      amount: 0,
      fee: 300,
    },
  });
  show(<InvoiceDialog service="bc" id={id} onClose={vi.fn()} />);
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  expect(receipt).toHaveTextContent("Verification amount");
  expect(receipt).not.toHaveTextContent("UTR");
});

it("shows the full AePS customer mobile without Aadhaar", async () => {
  detailResponse(aeps);
  show(<InvoiceDialog service="aeps" id={id} onClose={vi.fn()} />);
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  for (const value of ["Acorn Bank", "9999001234", "RRN-100", "₹100.00"])
    expect(receipt).toHaveTextContent(value);
  const text = share();
  expect(text).toContain("Customer mobile: 9999001234");
  expect(text).not.toMatch(/Aadhaar|XXXX XXXX 0124/);
  expect(receipt).not.toHaveTextContent(/Aadhaar|XXXX XXXX 0124/);
});

it("preserves the AePS mini statement rows", async () => {
  detailResponse({
    ...aeps,
    aepsReceipt: {
      ...aeps.aepsReceipt,
      kind: "mini_statement",
      miniStatement: [
        { date: completedAt, narration: "ATM withdrawal", direction: "debit", amount: 50000 },
      ],
    },
  });
  show(<InvoiceDialog service="aeps" id={id} onClose={vi.fn()} />);
  expect(await screen.findByRole("article", { name: "Payment receipt" })).toHaveTextContent(
    "ATM withdrawal · Debit · ₹500.00",
  );
  expect(share()).not.toContain("ATM withdrawal");
});

it.each([
  ["pending", "Pending"],
  ["failed", "Failed"],
  ["reversed", "Reversed"],
] as const)("shows a printable %s status slip", async (state, label) => {
  detailResponse({
    ...common,
    service: "recharge",
    state,
    reason: state === "pending" ? null : { code: "PARTNER_TIMEOUT" },
    partnerRef: "PARTNER-100",
  });
  show(<InvoiceDialog service="recharge" id={id} onClose={vi.fn()} />);
  const slip = within(await screen.findByRole("dialog", { name: "Transaction status" }));
  for (const value of [label, id, "PARTNER-100", "₹125.00"])
    expect(slip.getByText(value)).toBeVisible();
  if (state !== "pending")
    expect(slip.getByText("The payment partner did not respond in time.")).toBeVisible();
  expect(slip.queryByRole("button", { name: "Share on WhatsApp" })).toBeNull();
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  fireEvent.click(slip.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
});

it("fetches the receipt when SSE changes an open pending invoice to successful", async () => {
  const pending = { ...common, service: "recharge", state: "pending", completedAt: null } as const;
  detailResponse(pending);
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  show(<InvoiceDialog service="recharge" id={id} onClose={vi.fn()} />, store);
  expect(await screen.findByRole("dialog", { name: "Transaction status" })).toBeVisible();

  detailResponse(recharge);
  await act(async () => {
    await store.dispatch(
      api.util.upsertQueryData(
        "getTransaction",
        { id },
        {
          ...common,
          service: "recharge",
        },
      ),
    );
  });
  expect(await screen.findByRole("article", { name: "Payment receipt" })).toBeVisible();
});

it("prints and shares the credit request slip using the report row", async () => {
  const row: ReportRow = {
    ...common,
    service: "credit",
    state: "pending",
    companyAccount: "Example Bank ••0001",
    mode: "neft",
    utr: "EXAM261119006789",
    depositDate: "2026-11-19",
    amount: 12500,
    total: 12500,
    reference: null,
    reasonCode: null,
  };
  const close = vi.fn();
  show(<InvoiceDialog service="credit" row={row} onClose={close} />);
  const slip = within(screen.getByRole("dialog", { name: "Credit request slip" }));
  for (const value of [
    id,
    "Example Bank ••0001",
    "NEFT",
    "EXAM261119006789",
    "19 Nov 2026",
    "₹125.00",
    "Pending",
  ])
    expect(slip.getByText(value)).toBeVisible();
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  fireEvent.click(slip.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
  const text = share();
  expect(text).toContain("UTR: EXAM261119006789");
  expect(text).toContain("Status: Pending");
  fireEvent.keyDown(slip.getByRole("button", { name: "Close" }), { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(slip.getByRole("button", { name: "Close" }));
  expect(close).toHaveBeenCalledOnce();
});

it.each([
  {
    service: "upi" as const,
    endpoint: `/portal/upi/v1/collections/${id}`,
    payload: {
      id,
      clientRef: id,
      customerMobile: "9999002211",
      amount: 10000,
      fee: 100,
      payable: 10100,
      commission: 60,
      status: "success",
      reason: null,
      qrPayload: "upi://pay?tr=1",
      expiresAt: completedAt,
      utr: "UPI202611190001",
      walletCredit: 10160,
      createdAt: completedAt,
      updatedAt: completedAt,
      paidAt: completedAt,
      completedAt,
    },
    title: "Payment receipt",
    expected: ["9999002211", "UPI202611190001"],
  },
  {
    service: "pg" as const,
    endpoint: `/portal/pg/v1/payments/${id}`,
    payload: {
      id,
      method: "card",
      amount: 20000,
      fee: 150,
      settlementAmount: 19850,
      card: { type: "debit", network: "Visa" },
      status: "success",
      reason: null,
      accountId: id,
      accountLast4: "3456",
      providerRef: "PG-DEMO-1",
      createdAt: completedAt,
      expiresAt: completedAt,
      completedAt,
    },
    title: "Payment receipt",
    expected: ["Visa debit", "PG-DEMO-1", "Bank account ending in 3456"],
  },
  {
    service: "insurance" as const,
    endpoint: `/portal/insurance/v1/lic/payments/${id}`,
    payload: {
      id,
      policyNumber: "910000101",
      amount: 125000,
      fee: 500,
      total: 125500,
      status: "success",
      reason: null,
      providerRef: "LIC-DEMO-1",
      createdAt: completedAt,
      completedAt,
    },
    title: "Payment receipt",
    expected: ["910000101", "LIC-DEMO-1"],
  },
  {
    service: "cms" as const,
    endpoint: `/portal/cms/v1/payments/${id}`,
    payload: {
      id,
      billerId: "loan",
      billerName: "Example Finance",
      reference: "LOAN100234",
      amount: 125000,
      fee: 500,
      total: 125500,
      status: "success",
      reason: null,
      providerRef: "CMS-DEMO-1",
      createdAt: completedAt,
      completedAt,
    },
    title: "Payment receipt",
    expected: ["Example Finance", "LOAN100234", "CMS-DEMO-1"],
  },
  {
    service: "network" as const,
    endpoint: `/portal/network/v1/transfers/${id}`,
    payload: {
      id,
      kind: "credit",
      direction: "sent",
      counterparty: {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Asha",
        mobile: "9000000010",
      },
      amount: 20000,
      fee: 0,
      total: 20000,
      remarks: "Stock top-up",
      status: "success",
      reason: null,
      createdAt: completedAt,
      completedAt,
    },
    title: "Payment receipt",
    expected: ["Asha", "9000000010", "Stock top-up"],
  },
])(
  "renders the $service receipt via its service detail endpoint",
  async ({ service, endpoint, payload, title, expected }) => {
    server.use(http.get(apiUrl + endpoint, () => HttpResponse.json(payload)));
    show(<InvoiceDialog service={service} id={id} onClose={vi.fn()} />);
    const dialog = within(await screen.findByRole("dialog", { name: title }));
    for (const text of expected) expect(dialog.getByText(text)).toBeVisible();
    expect(dialog.queryByText(/Commission|Wallet credit|Agent wallet|Net settlement/)).toBeNull();
  },
);
