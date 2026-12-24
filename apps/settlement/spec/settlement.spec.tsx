import { File } from "node:buffer";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse, type RequestHandler } from "msw";
import { setupServer } from "msw/node";
import type { ListSettlementAccountsApiResponse, TransactionView } from "@rd/api-client";
import { createHandlers } from "@rd/api-client/mocks";
import {
  ApiStoreProvider,
  ConfigProvider,
  SessionProvider,
  useTransactionEvents,
} from "@rd/platform";
import { ThemeProvider, ToastProvider } from "@rd/ui";
import { routes } from "../src/routes";

vi.mock("use-sync-external-store/shim/with-selector", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useSyncExternalStoreWithSelector: (
      subscribe: Parameters<typeof useSyncExternalStore>[0],
      getSnapshot: () => unknown,
      getServerSnapshot: () => unknown,
      selector: (value: unknown) => unknown,
    ) => selector(useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)),
  };
});

const apiUrl = "http://localhost:3001";
const server = setupServer();
const validTpin = "135790";
const existing = "700012340001";
const cooling = "700012340002";
const newAccount = "123456789012";
const accountsPath = `${apiUrl}/portal/settlement/v1/accounts`;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  server.events.removeAllListeners();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function Transactions() {
  useTransactionEvents();
  return null;
}

async function open(tab = "payout", overrides: RequestHandler[] = []) {
  server.use(...overrides, ...createHandlers(apiUrl));
  const login = await fetch(`${apiUrl}/portal/auth/v1/login`, { method: "POST" });
  expect(login.ok).toBe(true);
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [`/settlement?tab=${tab}`],
    future: { v7_relativeSplatPath: true },
  });
  render(
    <ThemeProvider>
      <ToastProvider>
        <ConfigProvider config={{ apiUrl, remotes: {}, flags: {} }}>
          <ApiStoreProvider>
            <SessionProvider>
              <Transactions />
              <RouterProvider router={router} future={{ v7_startTransition: true }} />
            </SessionProvider>
          </ApiStoreProvider>
        </ConfigProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return router;
}

const button = (name: string) => screen.getByRole("button", { name });
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function pickAccount() {
  fireEvent.focus(await screen.findByRole("combobox", { name: "Settlement account" }));
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(existing) }));
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  await screen.findByText(/Available to spend/);
}

async function reviewPayout(amount = "200") {
  await pickAccount();
  fill("Amount (₹)", amount);
  fireEvent.click(button("Next"));
}

async function enterTpin(value = validTpin, title = "Confirm with TPIN") {
  const dialog = within(await screen.findByRole("dialog", { name: title }));
  const input = dialog.getByLabelText("TPIN", { exact: true });
  expect(input).toHaveValue("");
  expect(input).toHaveAttribute("autocomplete", "new-password");
  fireEvent.change(input, { target: { value } });
  fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
}

async function reviewAccount(number = newAccount) {
  fireEvent.click(await screen.findByRole("button", { name: "Add account" }));
  fill("IFSC", "FICT0000001");
  fill("Account number", number);
  fill("Confirm account number", number);
  await screen.findByText("Fictional Bank · Main Branch");
  fireEvent.click(button("Next"));
  await screen.findByRole("region", { name: "Review verification" });
}

it("shows the limits and daily remaining in the service overview", async () => {
  await open();
  expect(await screen.findByRole("heading", { name: "Service overview" })).toBeVisible();
  expect(await screen.findByText("Minimum payout")).toBeVisible();
  expect(screen.getByText("IMPS maximum")).toBeVisible();
  expect(screen.getByText("NEFT maximum")).toBeVisible();
  expect(screen.getByText("Daily remaining")).toBeVisible();
  expect(screen.getByRole("meter", { name: "Daily payout limit used" })).toBeVisible();
});

it("quotes a payout, preserves the draft on Back, and shows the full UTR and account in Today and Invoice", async () => {
  await open();
  await reviewPayout();
  const review = await screen.findByRole("region", { name: "Review payout" });
  expect(review).toHaveTextContent(existing);
  expect(review).toHaveTextContent("Bank receives₹200.00");
  expect(review).toHaveTextContent("Fees and GST₹7.08");
  expect(review).toHaveTextContent("Total debited from wallet₹207.08");
  expect(screen.getByText("After this payout")).toBeVisible();
  expect(screen.queryByText("Available balance")).toBeNull();
  fireEvent.click(button("Back"));
  expect(await screen.findByLabelText("Amount (₹)")).toHaveValue("200");
  fireEvent.click(button("Next"));
  fireEvent.click(await screen.findByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  const result = within(await screen.findByRole("dialog", { name: "Payout successful" }));
  const utr = result.getByText(/^UTR-SET-/).textContent!;
  fireEvent.click(result.getByRole("button", { name: "Invoice" }));
  const invoice = within(await screen.findByRole("article", { name: "Payment receipt" }));
  expect(invoice.getByText(existing)).toBeVisible();
  expect(invoice.getByText(utr)).toBeVisible();
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "Payment receipt" })).getByRole("button", {
      name: "Close",
    }),
  );
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Payout successful" })).getByRole("button", {
      name: "Close",
    }),
  );
  fireEvent.click(await screen.findByRole("tab", { name: "Today" }));
  const row = await screen.findByRole("row", { name: new RegExp(utr) });
  expect(row).toHaveTextContent(existing);
  expect(within(row).getByRole("cell", { name: "Payout" })).toBeVisible();
  expect(within(row).getByRole("button", { name: "Invoice" })).toBeEnabled();
});

it("opens a Today transaction in place and returns focus when closing", async () => {
  const router = await open("payout");
  await reviewPayout();
  fireEvent.click(await screen.findByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  const result = within(await screen.findByRole("dialog", { name: "Payout successful" }));
  const utr = result.getByText(/^UTR-SET-/).textContent!;
  fireEvent.click(result.getByRole("button", { name: "Close" }));
  fireEvent.click(await screen.findByRole("tab", { name: "Today" }));
  const row = await screen.findByRole("row", { name: new RegExp(utr) });
  const link = within(row).getByRole("link", { name: "Open transaction" });
  expect(link).toHaveAttribute(
    "href",
    expect.stringMatching(/^\/settlement\?tab=today&transactionId=/),
  );
  link.focus();
  fireEvent.click(link);
  expect(new URLSearchParams(router.state.location.search).get("tab")).toBe("today");
  expect(new URLSearchParams(router.state.location.search).get("transactionId")).toBeTruthy();
  const receipt = await screen.findByRole("dialog", { name: "Payment receipt" });
  expect(within(receipt).getByText(utr)).toBeVisible();
  fireEvent.click(within(receipt).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(new URLSearchParams(router.state.location.search).get("tab")).toBe("today");
  expect(new URLSearchParams(router.state.location.search).has("transactionId")).toBe(false);
  expect(link).toHaveFocus();
});

it("shows cooldown accounts and disables selection", async () => {
  await open();
  const picker = await screen.findByRole("combobox", { name: "Settlement account" });
  expect(picker).toHaveValue("");
  expect(picker).toHaveAttribute("autocomplete", "off");
  fireEvent.focus(picker);
  const option = await screen.findByRole("option", { name: new RegExp(cooling) });
  expect(option).toHaveAttribute("aria-disabled", "true");
  expect(option).toHaveTextContent(/Available from .* IST/);
  expect(screen.getByRole("option", { name: new RegExp(existing) })).toHaveAttribute(
    "aria-disabled",
    "false",
  );
});

const now = new Date().toISOString();
const readyAccount: ListSettlementAccountsApiResponse["items"][number] = {
  id: "10000000-0000-4000-8000-000000000001",
  accountNumber: existing,
  accountMasked: "XXXXXX0001",
  holderName: "Fictional Agent",
  bankName: "Fictional Bank",
  ifsc: "FICT0000001",
  status: "active",
  addedAt: now,
  payoutAllowedAt: now,
  deletedAt: null,
};
function accountsOverride(items = [readyAccount], dailyUsedPaise = 0) {
  return http.get(accountsPath, () =>
    HttpResponse.json<ListSettlementAccountsApiResponse>({
      items,
      limits: {
        minPaise: 10_000,
        impsMaxPaise: 50_000_000,
        neftMaxPaise: 100_000_000,
        dailyMaxPaise: 100_000_000,
        dailyUsedPaise,
        maxAccounts: 3,
        payoutWaitHours: 24,
      },
    }),
  );
}

it.each([
  { label: "minimum", amount: "99", mode: "IMPS", error: /Enter an amount from ₹100.00/ },
  { label: "IMPS maximum", amount: "500001", mode: "IMPS", error: /to ₹5,00,000.00/ },
  { label: "NEFT maximum", amount: "1000001", mode: "NEFT", error: /to ₹10,00,000.00/ },
  {
    label: "daily remaining",
    amount: "201",
    mode: "NEFT",
    used: 99_980_000,
    error: /Only ₹200.00 remains/,
  },
  {
    label: "available balance",
    amount: "12481",
    mode: "NEFT",
    error: /exceeds your available wallet balance/,
  },
])(
  "validates the $label inline before asking for a quote",
  async ({ amount, mode, used, error }) => {
    const quote = vi.fn(() => new HttpResponse(null, { status: 500 }));
    await open("payout", [
      accountsOverride([readyAccount], used),
      http.post(`${apiUrl}/portal/settlement/v1/quote`, quote),
    ]);
    await pickAccount();
    expect(screen.getByLabelText("Amount (₹)")).toHaveValue("");
    expect(screen.getByLabelText("Amount (₹)")).toHaveAttribute("autocomplete", "off");
    fireEvent.click(screen.getByRole("tab", { name: mode }));
    fill("Amount (₹)", amount);
    fireEvent.click(button("Next"));
    expect(await screen.findByText(error)).toBeVisible();
    expect(quote).not.toHaveBeenCalled();
  },
);

it("shows the add-account form in place when no settlement accounts exist", async () => {
  await open("payout", [accountsOverride([])]);
  expect(await screen.findByText("Add a bank account to receive payouts.")).toBeVisible();
  expect(screen.getByLabelText("IFSC")).toBeVisible();
  expect(screen.getByLabelText("Account number")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Go to Accounts" })).toBeNull();
});

it("directs agents to Accounts when pending accounts already fill the account limit", async () => {
  const pending = Array.from({ length: 3 }, (_, index) => ({
    ...readyAccount,
    id: crypto.randomUUID(),
    accountNumber: `70001234000${index}`,
    status: "pending" as const,
    payoutAllowedAt: null,
  }));
  await open("payout", [accountsOverride(pending)]);
  fireEvent.click(await screen.findByRole("button", { name: "Manage accounts" }));
  expect(await screen.findAllByText("Pending approval")).toHaveLength(3);
  expect(button("Add account")).toBeDisabled();
});

it("pre-selects the account when only one active account exists", async () => {
  await open("payout", [accountsOverride([readyAccount])]);
  const picker = (await screen.findByRole("combobox", {
    name: "Settlement account",
  })) as HTMLInputElement;
  expect(picker.value).toContain(existing);
});

it("shows Quote expired at zero and replaces an expired quote before enabling TPIN", async () => {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
  });
  try {
    let quotes = 0;
    await open("payout", [
      http.post(`${apiUrl}/portal/settlement/v1/quote`, () =>
        HttpResponse.json({
          quoteRef: crypto.randomUUID(),
          amount: 20_000,
          fee: ++quotes === 1 ? 600 : 300,
          gst: quotes === 1 ? 108 : 54,
          total: quotes === 1 ? 20_708 : 20_354,
          expiresAt: new Date(Date.now() + (quotes === 1 ? 2000 : 300_000)).toISOString(),
        }),
      ),
    ]);
    await reviewPayout();
    expect(await screen.findByRole("timer")).toHaveTextContent("Quote expires in 0:02");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByRole("timer")).toHaveTextContent("Quote expired");
    const renew = await screen.findByRole("button", { name: "Get new quote" });
    expect(screen.queryByRole("button", { name: "Continue to TPIN" })).toBeNull();
    fireEvent.click(renew);
    expect(await screen.findByRole("button", { name: "Continue to TPIN" })).toBeEnabled();
    expect(screen.getByRole("timer")).toHaveTextContent("Quote expires in 5:00");
    expect(screen.getByRole("region", { name: "Review payout" })).toHaveTextContent(
      "Total debited from wallet₹203.54",
    );
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the TPIN dialog open after a rejected PIN", async () => {
  await open();
  await reviewPayout();
  fireEvent.click(await screen.findByRole("button", { name: "Continue to TPIN" }));
  await enterTpin("111111");
  expect(await screen.findByText(/Incorrect TPIN/)).toHaveTextContent("2 attempts left");
  await enterTpin();
  expect(await screen.findByRole("dialog", { name: "Payout successful" })).toBeVisible();
});

it("takes a pending payout to success and then reversal through SSE", async () => {
  const streams: EventTarget[] = [];
  class TestEventSource extends EventTarget {
    constructor() {
      super();
      streams.push(this);
    }
    close() {}
  }
  vi.stubGlobal("EventSource", TestEventSource);
  const id = "00000000-0000-4000-8000-000000000081";
  let detail: TransactionView = {
    id,
    service: "settlement",
    amount: 20_708,
    state: "pending",
    partnerRef: null,
    reason: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    reversedAt: null,
  };
  await open("payout", [
    http.post(`${apiUrl}/portal/transactions/v1/transactions`, () =>
      HttpResponse.json(detail, { status: 201 }),
    ),
    http.get(`${apiUrl}/portal/transactions/v1/transactions/${id}`, () =>
      HttpResponse.json(detail),
    ),
  ]);
  await reviewPayout();
  fireEvent.click(await screen.findByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  expect(await screen.findByRole("dialog", { name: "Payout pending" })).toBeVisible();
  const completed = {
    ...detail,
    state: "success" as const,
    partnerRef: "BANK-101",
    completedAt: new Date(Date.parse(now) + 1000).toISOString(),
    updatedAt: new Date(Date.parse(now) + 1000).toISOString(),
  };
  detail = {
    ...completed,
    settlementReceipt: {
      kind: "payout",
      amount: 20_000,
      fee: 600,
      gst: 108,
      total: 20_708,
      bankRef: "BANK-101",
      utr: "COMPLETE-UTR-101",
      accountNumber: existing,
      bankName: "Fictional Bank",
      ifsc: "FICT0000001",
      holderName: "Fictional Agent",
      completedAt: completed.completedAt,
    },
  };
  act(() => {
    streams[0].dispatchEvent(new MessageEvent("transaction", { data: JSON.stringify(completed) }));
  });
  expect(await screen.findByRole("dialog", { name: "Payout successful" })).toHaveTextContent(
    "COMPLETE-UTR-101",
  );
  const reversed: TransactionView = {
    ...completed,
    state: "reversed",
    reason: { code: "PARTNER_REVERSED" },
    reversedAt: new Date(Date.parse(now) + 2000).toISOString(),
    updatedAt: new Date(Date.parse(now) + 2000).toISOString(),
  };
  act(() => {
    streams[0].dispatchEvent(new MessageEvent("transaction", { data: JSON.stringify(reversed) }));
  });
  expect(await screen.findByRole("dialog", { name: "Payout reversed" })).toHaveTextContent(
    "The bank reversed the transaction.",
  );
});

it("shows a failed payout and its reason", async () => {
  await open();
  await reviewPayout("200.13");
  fireEvent.click(await screen.findByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  const failedDialog = await screen.findByRole("dialog", { name: "Payout failed" });
  expect(failedDialog).toHaveTextContent("The partner bank or operator declined this request.");
  expect(failedDialog).toHaveTextContent("Ref 10000001");
});

it("starts new account fields empty, verifies with TPIN, and requires explicit confirmation to add", async () => {
  await open("accounts");
  const added = vi.fn();
  server.events.on("request:start", added);
  fireEvent.click(await screen.findByRole("button", { name: "Add account" }));
  const next = button("Next");
  expect(button("Cancel").parentElement).toBe(next.parentElement);
  expect(
    button("Cancel").compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  for (const label of ["IFSC", "Account number", "Confirm account number"]) {
    expect(screen.getByLabelText(label)).toHaveValue("");
    expect(screen.getByLabelText(label)).toHaveAttribute("autocomplete", "off");
  }
  const confirm = screen.getByLabelText("Confirm account number");
  expect(fireEvent.paste(confirm)).toBe(false);
  fill("IFSC", "FICT0000001");
  fill("Account number", newAccount);
  fill("Confirm account number", "123456789013");
  await screen.findByText("Fictional Bank · Main Branch");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("The account numbers do not match.")).toBeVisible();
  fill("Confirm account number", newAccount);
  fireEvent.click(button("Next"));
  const review = await screen.findByRole("region", { name: "Review verification" });
  expect(review).toHaveTextContent("Fee₹3.00");
  expect(review).toHaveTextContent("GST₹0.54");
  expect(review).toHaveTextContent("Total₹3.54");
  expect(within(review).queryByRole("timer")).toBeNull();
  expect(within(review).queryByText(/Quote expires in/i)).toBeNull();
  fireEvent.click(button("Continue to TPIN"));
  await enterTpin();
  const result = within(await screen.findByRole("dialog", { name: "Verification successful" }));
  const stepper = screen.getByRole("region", {
    name: "Confirm account",
    hidden: true,
  }).parentElement!;
  expect(within(stepper).queryByRole("button", { name: "Confirm & add", hidden: true })).toBeNull();
  expect(within(stepper).queryByRole("button", { name: "Cancel", hidden: true })).toBeNull();
  expect(result.getByText("Name at bank: Fictional Agent")).toBeVisible();
  expect(result.getByText("Name at bank: Fictional Agent").tagName).toBe("P");
  const adds = () =>
    added.mock.calls.filter(
      ([event]) => event.request.method === "POST" && event.request.url === accountsPath,
    );
  expect(adds()).toHaveLength(0);
  fireEvent.change(result.getByLabelText("Account holder name"), {
    target: { value: "Fictional Agent" },
  });
  fireEvent.click(result.getByRole("button", { name: "Confirm & add" }));
  expect(await screen.findByText(new RegExp(newAccount))).toBeVisible();
  expect(adds()).toHaveLength(1);
  server.events.removeListener("request:start", added);
  expect(await screen.findByRole("button", { name: "Add account" })).toBeDisabled();
  expect(button("Add account")).toHaveAccessibleDescription(/up to 3 active or pending accounts/);
  fireEvent.click(await screen.findByRole("tab", { name: "Today" }));
  expect(await screen.findByRole("row", { name: /Account verification/ })).toHaveTextContent(
    newAccount,
  );
});

it("cancels adding an account when the verification dialog is dismissed", async () => {
  await open("accounts");
  await reviewAccount();
  fireEvent.click(button("Continue to TPIN"));
  await enterTpin();
  const dialog = await screen.findByRole("dialog", { name: "Verification successful" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(dialog).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(await screen.findByRole("button", { name: "Add account" })).toBeVisible();
});

it("returns to the original entries after verification fails", async () => {
  await open("accounts");
  await reviewAccount("123456780000");
  fireEvent.click(button("Continue to TPIN"));
  await enterTpin();
  const result = within(await screen.findByRole("dialog", { name: "Verification failed" }));
  expect(
    result.getByText("The partner bank or operator declined this request.", { exact: false }),
  ).toBeVisible();
  expect(result.getByText(/^Ref 10000001/)).toBeVisible();
  fireEvent.click(result.getByRole("button", { name: "Back" }));
  expect(await screen.findByLabelText("Account number")).toHaveValue("123456780000");
  expect(screen.getByLabelText("Confirm account number")).toHaveValue("123456780000");
});

it("hides the quote countdown when adding an account and shows Fee updated on silent re-quote", async () => {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
  });
  try {
    let quotes = 0;
    await open("accounts", [
      http.post(`${apiUrl}/portal/settlement/v1/quote`, () =>
        HttpResponse.json({
          quoteRef: crypto.randomUUID(),
          amount: 0,
          fee: ++quotes === 1 ? 300 : 400,
          gst: quotes === 1 ? 54 : 72,
          total: quotes === 1 ? 354 : 472,
          expiresAt: new Date(Date.now() + (quotes === 1 ? 1000 : 300_000)).toISOString(),
        }),
      ),
    ]);
    await reviewAccount();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.queryByText(/Quote expires in/i)).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(screen.queryByText("Quote expired")).toBeNull();
    fireEvent.click(button("Continue to TPIN"));
    expect(await screen.findByText("Fee updated")).toBeVisible();
    expect(screen.getByRole("region", { name: "Review verification" })).toHaveTextContent(
      "Total₹4.72",
    );
  } finally {
    vi.useRealTimers();
  }
});

it("explains an invalid verification reference and lets the agent verify again", async () => {
  await open("accounts", [
    http.post(accountsPath, () =>
      HttpResponse.json({ code: "VERIFICATION_INVALID" }, { status: 422 }),
    ),
  ]);
  await reviewAccount();
  fireEvent.click(button("Continue to TPIN"));
  await enterTpin();
  const result = within(await screen.findByRole("dialog", { name: "Verification successful" }));
  fireEvent.change(result.getByLabelText("Account holder name"), {
    target: { value: "Fictional Agent" },
  });
  fireEvent.click(result.getByRole("button", { name: "Confirm & add" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /verification is invalid or has expired/,
  );
  fireEvent.click(button("Verify again"));
  expect(screen.getByLabelText("Account number")).toHaveValue(newAccount);
});

it("confirms deletion with TPIN and lists deleted accounts in the collapsed section", async () => {
  await open("accounts");
  const row = (await screen.findByText(new RegExp(existing))).closest("li")!;
  fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
  const confirm = within(await screen.findByRole("dialog", { name: "Delete account?" }));
  expect(confirm.getByText(new RegExp(existing))).toBeVisible();
  fireEvent.click(confirm.getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin("111111", "Confirm deletion with TPIN");
  expect(await screen.findByText(/Incorrect TPIN/)).toBeVisible();
  await enterTpin(validTpin, "Confirm deletion with TPIN");
  const deleted = (await screen.findByText("Deleted accounts (1)")).closest("details")!;
  expect(deleted).not.toHaveAttribute("open");
  await waitFor(() => expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1));
  fireEvent.click(within(deleted).getByText("Deleted accounts (1)"));
  expect(within(deleted).getByText(new RegExp(existing))).toBeVisible();
});

it("surfaces a polling failure notice in Payout pending and recovers via Check status", async () => {
  const id = "00000000-0000-4000-8000-000000000082";
  const detail: TransactionView = {
    id,
    service: "settlement",
    amount: 20_708,
    state: "pending",
    partnerRef: null,
    reason: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    reversedAt: null,
  };
  let statusCalls = 0;
  await open("payout", [
    http.post(`${apiUrl}/portal/transactions/v1/transactions`, () =>
      HttpResponse.json(detail, { status: 201 }),
    ),
    http.get(`${apiUrl}/portal/transactions/v1/transactions/${id}`, () => {
      statusCalls++;
      if (statusCalls === 1) return HttpResponse.error();
      if (statusCalls === 2) return HttpResponse.json(detail);
      return HttpResponse.json({
        ...detail,
        state: "success",
        partnerRef: "BANK-202",
        completedAt: now,
        settlementReceipt: {
          kind: "payout",
          amount: 20_000,
          fee: 600,
          gst: 108,
          total: 20_708,
          bankRef: "BANK-202",
          utr: "UTR-SET-202",
          accountNumber: existing,
          bankName: "Fictional Bank",
          ifsc: "FICT0000001",
          holderName: "Fictional Agent",
          completedAt: now,
        },
      });
    }),
  ]);
  await reviewPayout();
  fireEvent.click(await screen.findByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();

  const dialog = await screen.findByRole("dialog", { name: "Payout pending" });
  expect(
    await within(dialog).findByText("Couldn't get the latest status. Check again before retrying."),
  ).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  await waitFor(() =>
    expect(
      within(dialog).queryByText("Couldn't get the latest status. Check again before retrying."),
    ).toBeNull(),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  expect(await screen.findByRole("dialog", { name: "Payout successful" })).toBe(dialog);
  expect(within(dialog).getByText("UTR-SET-202")).toBeVisible();
});

it("shows Available to settle with a Use max button that fills the amount", async () => {
  await open();
  await pickAccount();
  expect(screen.getByText(/Available to settle/)).toBeVisible();
  fireEvent.click(button("Use max"));
  expect(screen.getByLabelText("Amount (₹)")).not.toHaveValue("");
});

it("masks bank account entry by default with a visibility toggle", async () => {
  await open("accounts");
  fireEvent.click(await screen.findByRole("button", { name: "Add account" }));
  const accountInput = await screen.findByLabelText("Account number");
  expect(accountInput).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show Account number" }));
  expect(accountInput).toHaveAttribute("type", "text");
});

it("shows all Add account field errors on empty submit and focuses first field", async () => {
  await open("accounts");
  fireEvent.click(await screen.findByRole("button", { name: "Add account" }));
  await screen.findByLabelText("IFSC");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("IFSC is 11 characters, like SBIN0001234.")).toBeVisible();
  expect(screen.getByText("Enter 6 to 25 letters or digits.")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByLabelText("IFSC"));
});

it("maps server fieldErrors onto Payout amount and focuses it", async () => {
  await open("payout", [
    http.post(`${apiUrl}/portal/settlement/v1/quote`, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { amount: "Amount exceeds bank IMPS limit" },
        },
        { status: 422 },
      ),
    ),
  ]);
  await pickAccount();
  const amountInput = await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "200");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Amount exceeds bank IMPS limit")).toBeVisible();
  expect(document.activeElement).toBe(amountInput);
});

it("asks before sending a name mismatch OTP, shows attempts and verifies the account", async () => {
  await open("accounts");
  await reviewAccount();
  fireEvent.click(button("Continue to TPIN"));
  await enterTpin();
  const result = within(await screen.findByRole("dialog", { name: "Verification successful" }));
  fireEvent.change(result.getByLabelText("Account holder name"), {
    target: { value: "Another Name" },
  });
  fireEvent.click(result.getByRole("button", { name: "Confirm & add" }));

  const prompt = within(await screen.findByRole("dialog", { name: "Verify account holder name" }));
  expect(prompt.getByText(/names differ/)).toHaveTextContent("******0001");
  expect(prompt.queryByLabelText("SMS OTP")).toBeNull();
  fireEvent.click(prompt.getByRole("button", { name: "Send SMS OTP" }));
  const input = await prompt.findByLabelText("SMS OTP");
  expect(prompt.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  fireEvent.change(input, { target: { value: "111111" } });
  fireEvent.click(prompt.getByRole("button", { name: "Verify OTP" }));
  expect(await prompt.findByText(/Attempts left: 2/)).toBeVisible();
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "123456" } });
  fireEvent.click(prompt.getByRole("button", { name: "Verify OTP" }));
  expect(await screen.findByText(new RegExp(newAccount))).toBeVisible();
});

it.each([
  ["AB1234567890", "Pending approval", "Your cancelled cheque is awaiting review."],
  ["AB123450000", "Denied", "Please upload a legible cancelled cheque."],
])(
  "uses the bank directory, authorizes manual add, and displays %s review status",
  async (number, status, remarks) => {
    await open("accounts");
    fireEvent.click(await screen.findByRole("button", { name: "Add account" }));
    fireEvent.click(screen.getByRole("tab", { name: "Manual add" }));
    fireEvent.click(button("Continue to TPIN"));
    expect(await screen.findByText("Upload a cancelled cheque.")).toBeVisible();
    expect(screen.getByText("Enter the account holder name.")).toBeVisible();
    fireEvent.click(button("Find IFSC by bank"));
    const directory = within(await screen.findByRole("dialog", { name: "Find IFSC by bank" }));
    for (const [label, option] of [
      ["Bank", "Fictional Bank"],
      ["State", "Maharashtra"],
      ["District", "Pune"],
      ["Branch", "Main Branch"],
    ]) {
      const select = directory.getByRole("combobox", { name: label });
      const item = await within(select).findByRole("option", { name: option });
      expect(select).toBeEnabled();
      fireEvent.change(select, { target: { value: (item as HTMLOptionElement).value } });
    }
    fireEvent.click(directory.getByRole("button", { name: "Use IFSC" }));
    await screen.findByText("Fictional Bank · Main Branch");
    expect(screen.getByLabelText("IFSC")).toHaveValue("FICT0000001");
    fill("Account number", number);
    fill("Confirm account number", number);
    fill("Account holder name", "Fictional Agent");
    fireEvent.change(screen.getByLabelText("Cancelled cheque"), {
      target: { files: [new File(["%PDF-"], "cheque.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(button("Continue to TPIN"));
    await enterTpin("654321");
    expect(await screen.findByText(/Incorrect TPIN/)).toBeVisible();
    await enterTpin();
    expect(await screen.findByText(status)).toBeVisible();
    expect(screen.getByText(remarks)).toBeVisible();
    expect(screen.getByText(/24 hours after approval/)).toBeVisible();
    fireEvent.click(screen.getByRole("tab", { name: "Payout" }));
    fireEvent.focus(await screen.findByRole("combobox", { name: "Settlement account" }));
    expect(screen.queryByRole("option", { name: new RegExp(number) })).toBeNull();
  },
);
