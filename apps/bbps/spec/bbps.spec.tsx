import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse, type RequestHandler } from "msw";
import { setupServer } from "msw/node";
import { subscribeApiErrors, type TransactionView } from "@rd/api-client";
import { createHandlers, type AuthMockScenario } from "@rd/api-client/mocks";
import { istToday } from "@rd/history";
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
const config = { apiUrl, remotes: {}, flags: {} };
const transactionsUrl = apiUrl + "/portal/transactions/v1/transactions";
const apiMessage = "The service is temporarily unavailable.";
const pending: TransactionView = {
  id: "00000000-0000-4000-8000-000000000011",
  service: "bbps",
  amount: 12511,
  state: "pending",
  reason: null,
  partnerRef: null,
  createdAt: "2026-11-19T08:00:00Z",
  updatedAt: "2026-11-19T08:00:00Z",
  completedAt: null,
  reversedAt: null,
};
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

class FakeEventSource extends EventTarget {
  static current: FakeEventSource | undefined;
  constructor() {
    super();
    FakeEventSource.current = this;
  }
  close() {}
}

function TransactionEvents() {
  useTransactionEvents();
  return null;
}

async function open({
  scenario,
  path = "/bbps",
  handlers = [],
}: {
  scenario?: AuthMockScenario;
  path?: string;
  handlers?: RequestHandler[];
} = {}) {
  server.use(...handlers, ...createHandlers(apiUrl, scenario));
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [path],
    future: { v7_relativeSplatPath: true },
  });
  render(
    <ThemeProvider>
      <ToastProvider>
        <ConfigProvider config={config}>
          <ApiStoreProvider>
            <SessionProvider>
              <main>
                <RouterProvider router={router} future={{ v7_startTransition: true }} />
              </main>
              <TransactionEvents />
            </SessionProvider>
          </ApiStoreProvider>
        </ConfigProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return router;
}

const main = () => within(screen.getByRole("main", { hidden: true }));
const button = (name: string | RegExp) => main().getByRole("button", { name });
const field = (name: string) => main().getByLabelText(name, { exact: false });
const fill = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const heading = (name: string) => main().findByRole("heading", { name }, { timeout: 5_000 });
const billerSearch = () => main().getByRole("combobox", { name: "Search billers" });
const billerOption = (name: string | RegExp) => main().findByRole("option", { name });
const resultDialog = async (title: string) =>
  within(await screen.findByRole("dialog", { name: title }));

async function choose(category: string, biller: RegExp) {
  fireEvent.click(await main().findByRole("button", { name: category }));
  fireEvent.focus(billerSearch());
  fireEvent.click(await billerOption(biller));
  fill("Account number", "1234567890");
}

async function enterTpin(value = "135790") {
  const tpin = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
  fireEvent.change(tpin.getByLabelText("TPIN", { exact: true }), { target: { value } });
  fireEvent.click(tpin.getByRole("button", { name: "Confirm" }));
}

async function submit() {
  fireEvent.click(button("Review payment"));
  const review = within(await main().findByRole("region", { name: "Confirm" }));
  expect(review.getByText("Collect from customer")).toBeVisible();
  expect(review.getByText("Convenience fee")).toBeVisible();
  expect(main().getByText("Account number · •••• 7890")).toBeVisible();
  expect(main().queryByRole("textbox", { name: "Account number" })).toBeNull();
  fireEvent.click(button("Pay bill"));
  await enterTpin();
}

it("searches billers, pays the exact fetched amount, and opens a printable receipt with full account details", async () => {
  await open();
  expect(await main().findByText("Pay electricity, water, gas and broadband bills.")).toBeVisible();
  fireEvent.click(await main().findByRole("button", { name: "Electricity" }));
  expect(await heading("Biller")).toBeVisible();
  expect(main().queryByRole("heading", { name: "Category" })).toBeNull();
  const search = billerSearch();
  expect(search).toHaveValue("");
  expect(search).toHaveAttribute("autocomplete", "off");
  fireEvent.focus(search);
  expect(await billerOption(/^Harbour Electric/)).toBeVisible();
  fireEvent.change(search, { target: { value: "c" } });
  expect(await billerOption(/^Harbour Electric/)).toBeVisible();
  fireEvent.change(search, { target: { value: "cedar" } });
  expect(main().getByRole("status")).toHaveTextContent("Loading");
  const biller = await billerOption(/^Cedar Power/);
  expect(biller).toHaveTextContent("Fetch bill · Exact amount");
  expect(main().queryByRole("option", { name: /^Harbour Electric/ })).toBeNull();
  fireEvent.click(biller);
  expect(await heading("Details")).toBeVisible();
  expect(field("Account number")).toHaveValue("");
  expect(field("Account number")).toHaveAttribute("autocomplete", "off");
  fill("Account number", "1234567890");
  fireEvent.click(button("Fetch bill"));
  expect(await heading("Bill details")).toBeVisible();
  const overview = within(main().getByTestId("bbps-overview"));
  expect(overview.getByText("Asha Rao")).toBeVisible();
  expect(overview.getByText("BILL-7890")).toBeVisible();
  expect(overview.getByText("Due date")).toBeVisible();
  expect(main().queryByText(/Quote valid until/)).toBeNull();
  expect(main().queryByText("Collect from customer")).toBeNull();
  expect(main().queryByLabelText("Amount (₹)", { exact: false })).toBeNull();
  expect(main().getByText("Bill amount · ₹486.00")).toBeVisible();
  await submit();

  const result = await resultDialog("Bill payment successful");
  expect(result.getByText(/^BBPS-/)).toBeVisible();
  fireEvent.click(result.getByRole("button", { name: "View receipt" }));
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  const invoice = within(screen.getByRole("dialog", { name: "Payment receipt" }));
  expect(receipt).toHaveTextContent("Cedar Power");
  expect(receipt).toHaveTextContent("Convenience fee");
  expect(receipt).toHaveTextContent("₹5.00");
  expect(receipt).toHaveTextContent("₹491.00");
  expect(receipt).toHaveTextContent("1234567890");
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  fireEvent.click(invoice.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
  const opened = vi.spyOn(window, "open").mockImplementation(() => null);
  fireEvent.click(invoice.getByRole("button", { name: "Share on WhatsApp" }));
  const share = decodeURIComponent(String(opened.mock.calls[0][0]).split("?text=")[1]);
  expect(share).toContain("Cedar Power");
  expect(share).toContain("1234567890");
  expect(share).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  fireEvent.click(invoice.getByRole("button", { name: "Close" }));
  fireEvent.click(
    (await resultDialog("Bill payment successful")).getByRole("button", { name: "Close" }),
  );
  expect(await heading("Confirm")).toBeVisible();
  fireEvent.click(button("View result"));
  fireEvent.click(
    (await resultDialog("Bill payment successful")).getByRole("button", {
      name: "New transaction",
    }),
  );
  expect(await heading("Category")).toBeVisible();
  fireEvent.click(await main().findByRole("button", { name: "Electricity" }));
  fireEvent.focus(billerSearch());
  fireEvent.click(await billerOption(/^Cedar Power/));
  expect(field("Account number")).toHaveValue("");
});

it("requires payer details only when quoted and validates them before showing TPIN", async () => {
  await open();
  await choose("Electricity", /^Meadow Energy/);
  fill("Amount (₹)", "499.99");
  fireEvent.click(button("Review payment"));
  await heading("Confirm");
  expect(main().queryByRole("heading", { name: "Payer details" })).toBeNull();
  expect(screen.queryByRole("dialog", { name: "Confirm with TPIN" })).toBeNull();
  fireEvent.click(button("Back"));
  fill("Amount (₹)", "500.00");
  fireEvent.click(button("Review payment"));
  await heading("Payer details");
  fireEvent.click(button("Review payment"));
  expect(await main().findByText("Enter payer mobile number.")).toBeVisible();
  expect(screen.queryByRole("dialog", { name: "Confirm with TPIN" })).toBeNull();

  fill("Payer mobile number", "9876543210");
  fill("Payer name", "आशा");
  fill("Date of birth", "1990-01-01");
  fill("Gender", "female");
  fill("Address", "3 Park Road");
  fill("Pincode", "110001");
  const office = main().getByRole("combobox", { name: "Post office" });
  fireEvent.change(office, { target: { value: "Connaught" } });
  fireEvent.click(await screen.findByRole("option", { name: "Connaught Place" }));
  fill("ID document type", "pan");
  fill("ID document number", "BAD");
  fireEvent.click(button("Review payment"));
  expect(await main().findByText("Enter the payer name in English.")).toBeVisible();
  expect(await main().findByText("Enter a valid ID document number.")).toBeVisible();

  fill("Payer name", "Asha Rao");
  fill("ID document number", "AAAAA1234A");
  fireEvent.click(button("Review payment"));
  const confirm = within(await main().findByRole("region", { name: "Confirm" }));
  expect(confirm.getByText("Convenience fee")).toBeVisible();
  expect(confirm.getByText("₹7.00")).toBeVisible();
  expect(confirm.getAllByText("₹507.00")).toHaveLength(2);
  expect(confirm.queryByText("AAAAA1234A")).toBeNull();
  fireEvent.click(button("Pay bill"));
  await enterTpin();
  const paid = await resultDialog("Bill payment successful");
  fireEvent.click(paid.getByRole("button", { name: "View receipt" }));
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  expect(receipt).not.toHaveTextContent("••••234A");
  expect(receipt).not.toHaveTextContent("AAAAA1234A");
});

it("shows masked card details from the fetched card bill", async () => {
  await open();
  fireEvent.click(await main().findByRole("button", { name: "Credit card" }));
  fireEvent.focus(billerSearch());
  fireEvent.click(await billerOption(/^Cedar Card/));
  fill("Card account reference", "1234567890");
  fireEvent.click(button("Fetch bill"));
  expect(await main().findByTestId("bbps-bill-details")).toHaveTextContent("VISA · ••••7890");
  expect(within(main().getByTestId("bbps-overview")).getByText("VISA · ••••7890")).toBeVisible();
});

it("keeps required params and partial-amount validation inline, and clears a quote when params change", async () => {
  await open();
  await choose("Electricity", /^Harbour Electric/);
  fireEvent.click(button("Fetch bill"));
  expect(await main().findByText(/Enter division code \(6 letters or digits\)\./i)).toBeVisible();
  fireEvent.keyDown(field("Division code"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /DIV123/ }));
  fireEvent.click(button("Fetch bill"));
  await heading("Bill details");
  fireEvent.click(button("Bill amount · ₹486.00"));
  expect(field("Amount (₹)")).toHaveValue("486.00");
  expect(main().getByText(/Available to spend/)).toBeVisible();
  expect(main().queryByRole("region", { name: "Wallet balance" })).toBeNull();
  expect(main().queryByText("After this payment")).toBeNull();
  fill("Amount (₹)", "486.01");
  fireEvent.click(button("Review payment"));
  await waitFor(() => expect(field("Amount (₹)")).toHaveAttribute("aria-invalid", "true"));
  expect(await heading("Details")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.keyDown(field("Division code"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /DIV456/ }));
  expect(main().queryByRole("heading", { name: "Bill details" })).toBeNull();
  expect(button("Fetch bill")).toBeEnabled();
});

it("keeps full details when navigating back from review", async () => {
  await open();
  await choose("Broadband", /^Spruce Fibre/);
  expect(main().queryByRole("button", { name: "Fetch bill" })).toBeNull();
  fill("Amount (₹)", "12.345");
  fireEvent.click(button("Review payment"));
  await waitFor(() => expect(field("Amount (₹)")).toHaveAttribute("aria-invalid", "true"));
  fill("Amount (₹)", "35.00");
  fireEvent.click(button("Review payment"));
  await heading("Confirm");
  fireEvent.click(button("Change Account details"));
  expect(await heading("Details")).toBeVisible();
  expect(field("Amount (₹)")).toHaveValue("35.00");
  expect(field("Account number")).toHaveValue("1234567890");
});

it.each([
  ["1234560000", "No bill was found for these account details."],
  ["1234569999", "This bill quote expired. Fetch the bill again."],
])("shows field feedback for an unavailable bill for %s", async (number, message) => {
  await open();
  await choose("Electricity", /^Cedar Power/);
  fill("Account number", number);
  fireEvent.click(button("Fetch bill"));
  expect(await main().findByText(message)).toBeVisible();
  if (number.endsWith("0000")) expect(field("Account number")).toHaveAccessibleDescription(message);
  expect(main().queryByLabelText("Amount (₹)", { exact: false })).toBeNull();
});

it("updates the same pending result dialog to success from a transaction event", async () => {
  vi.stubGlobal("EventSource", FakeEventSource);
  await open({
    handlers: [
      http.post(transactionsUrl, () => HttpResponse.json(pending, { status: 201 })),
      http.get(`${transactionsUrl}/${pending.id}`, () => HttpResponse.json(pending)),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.11");
  await submit();
  const dialog = await screen.findByRole("dialog", { name: "Bill payment pending" });
  expect(within(dialog).queryByRole("button", { name: "View receipt" })).toBeNull();
  await act(async () => {
    FakeEventSource.current!.dispatchEvent(
      new MessageEvent("transaction", {
        data: JSON.stringify({
          ...pending,
          state: "success",
          partnerRef: "BBPS-LIVE",
          completedAt: "2026-11-19T08:00:10Z",
          updatedAt: "2026-11-19T08:00:10Z",
        }),
      }),
    );
  });
  expect(await screen.findByRole("dialog", { name: "Bill payment successful" })).toBe(dialog);
  expect(within(dialog).getByText("BBPS-LIVE")).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "View receipt" })).toBeVisible();
});

it("updates a pending quick payment to failure", async () => {
  await open();
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.12");
  await submit();
  const dialog = await screen.findByRole("dialog", { name: "Bill payment pending" });
  expect(
    await screen.findByRole("dialog", { name: "Bill payment failed" }, { timeout: 4500 }),
  ).toBe(dialog);
  expect(
    within(dialog).getByText("The partner bank or operator declined this request.", {
      exact: false,
    }),
  ).toBeVisible();
  expect(within(dialog).getByText(/^Ref 10000001/)).toBeVisible();
  expect(within(dialog).queryByRole("button", { name: "View receipt" })).toBeNull();
}, 8000);

it("redirects old history URLs to Today and opens the invoice for today's report row", async () => {
  const requests = vi.fn<(request: Request) => void>();
  const captureReport = ({ request }: { request: Request }) => {
    if (new URL(request.url).pathname === "/portal/reports/v1/reports") requests(request);
  };
  server.events.on("request:start", captureReport);
  try {
    const router = await open({ path: "/bbps/history" });
    const today = within(await main().findByRole("tabpanel", { name: "Today" }));
    expect(router.state.location.pathname + router.state.location.search).toBe("/bbps?tab=today");
    expect(main().getByRole("tab", { name: "Today" })).toHaveAttribute("aria-selected", "true");
    const row = within((await today.findAllByRole("row", { name: /Cedar Power/ }))[0]!);
    expect(row.getByText("Cedar Power")).toBeVisible();
    expect(row.getByText("1200345678")).toBeVisible();
    const filters = new URL(requests.mock.calls[0][0].url).searchParams;
    expect(Object.fromEntries(filters)).toMatchObject({
      service: "bbps",
      from: istToday(),
      to: istToday(),
    });
    fireEvent.click(row.getByRole("button", { name: "Invoice" }));
    expect(await screen.findByRole("article", { name: "Payment receipt" })).toHaveTextContent(
      "1200345678",
    );
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Payment receipt" })).getByRole("button", {
        name: "Close",
      }),
    );
    fireEvent.click(main().getByRole("tab", { name: "Pay bill" }));
    expect(await heading("Category")).toBeVisible();
    await act(async () => router.navigate(-1));
    expect(await main().findByRole("tabpanel", { name: "Today" })).toBeVisible();
  } finally {
    server.events.removeListener("request:start", captureReport);
  }
});

it.each([
  ["categories", "No categories to display", "Electricity"],
  ["billers", "No billers to display", /^Cedar Power/],
])(
  "offers Retry for unavailable %s and sends API errors to the store bus",
  async (endpoint, title, choice) => {
    const toast = vi.fn();
    const unsubscribe = subscribeApiErrors(toast);
    try {
      await open({
        handlers: [
          http.get(
            `${apiUrl}/portal/bbps/v1/${endpoint}`,
            () => HttpResponse.json({ detail: apiMessage }, { status: 500 }),
            { once: true },
          ),
        ],
      });
      if (endpoint === "billers")
        fireEvent.click(await main().findByRole("button", { name: "Electricity" }));
      expect(await main().findByText(title)).toBeVisible();
      expect(main().queryByText(apiMessage)).toBeNull();
      expect(toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ status: 500, data: { detail: apiMessage } }),
        expect.objectContaining({ endpointName: expect.stringMatching(/^listBbps/) }),
      );
      fireEvent.click(button("Retry"));
      if (endpoint === "billers") {
        fireEvent.focus(billerSearch());
        expect(await billerOption(choice)).toBeVisible();
      } else {
        expect(await main().findByRole("button", { name: choice })).toBeVisible();
      }
    } finally {
      unsubscribe();
    }
  },
);

it("sends fetch errors to the store bus and leaves Details ready to retry", async () => {
  const toast = vi.fn();
  const unsubscribe = subscribeApiErrors(toast);
  try {
    await open({
      handlers: [
        http.post(
          apiUrl + "/portal/bbps/v1/bills/fetch",
          () => HttpResponse.json({ detail: apiMessage }, { status: 500 }),
          { once: true },
        ),
      ],
    });
    await choose("Electricity", /^Cedar Power/);
    fireEvent.click(button("Fetch bill"));
    await waitFor(() => expect(toast).toHaveBeenCalledOnce());
    expect(main().queryByText(apiMessage)).toBeNull();
    await waitFor(() => expect(button("Fetch bill")).toBeEnabled());
    fireEvent.click(button("Fetch bill"));
    expect(await heading("Bill details")).toBeVisible();
  } finally {
    unsubscribe();
  }
});

it("shows a retryable transaction error as one toast and retries the same operation", async () => {
  const keys: Array<string | null> = [];
  await open({
    handlers: [
      http.post(transactionsUrl, ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        return keys.length === 1
          ? HttpResponse.json({ detail: apiMessage }, { status: 429 })
          : HttpResponse.json({ ...pending, state: "success" }, { status: 201 });
      }),
      http.get(`${transactionsUrl}/${pending.id}`, () =>
        HttpResponse.json({ ...pending, state: "success" }),
      ),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.11");
  await submit();
  await waitFor(() =>
    expect(screen.getByText(apiMessage, { selector: ".MuiAlert-message" })).toBeVisible(),
  );
  expect(await heading("Confirm")).toBeVisible();
  expect(main().queryByText(apiMessage)).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(button("Retry payment"));
  await enterTpin();
  await resultDialog("Bill payment successful");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
}, 15_000);

it("moves a server amount-rule error back to the amount field", async () => {
  const message = "Enter an amount allowed by the biller";
  await open({
    handlers: [
      http.post(transactionsUrl, () =>
        HttpResponse.json(
          { code: "AMOUNT_NOT_ALLOWED", fieldErrors: { amount: message } },
          { status: 422 },
        ),
      ),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "35.00");
  await submit();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 5000 });
  expect(main().getByRole("heading", { name: /^Details$/ })).toBeVisible();
  expect(field("Amount (₹)")).toHaveAccessibleDescription(message);
});

it("shows a final business error in the failed dialog", async () => {
  const message = "Payment cannot be accepted for this account.";
  await open({
    handlers: [
      http.post(transactionsUrl, () =>
        HttpResponse.json({ code: "ACCOUNT_REJECTED", detail: message }, { status: 422 }),
      ),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "35.00");
  await submit();
  const result = await resultDialog("Bill payment failed");
  expect(result.getByText(message)).toBeVisible();
  expect(result.queryByRole("button", { name: "View receipt" })).toBeNull();
});

it("shows a pending dialog after the shared hook exhausts processing retries", async () => {
  const request = vi.fn(() =>
    HttpResponse.json(
      { code: "REQUEST_IN_PROGRESS" },
      { status: 409, headers: { "Retry-After": "0" } },
    ),
  );
  await open({ handlers: [http.post(transactionsUrl, request)] });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "35.00");
  await submit();
  for (let attempt = 1; attempt < 4; attempt++) {
    await waitFor(() => expect(request).toHaveBeenCalledTimes(attempt));
    await waitFor(() =>
      expect(screen.getByLabelText("TPIN", { exact: true })).not.toHaveAttribute("readonly"),
    );
    await enterTpin();
  }
  const result = await resultDialog("Bill payment pending");
  expect(request).toHaveBeenCalledTimes(4);
  expect(
    result.getByText("The payment may have gone through. Check Today before trying again."),
  ).toBeVisible();
  expect(result.queryByText("Collected from customer")).toBeNull();
  expect(result.queryByText("Collect from customer")).toBeNull();
  expect(result.queryByRole("button", { name: "View receipt" })).toBeNull();
}, 8000);

it("keeps an incorrect TPIN inside the TPIN prompt", async () => {
  await open({
    handlers: [
      http.post(transactionsUrl, () =>
        HttpResponse.json({ code: "TPIN_INVALID", attemptsLeft: 2 }, { status: 422 }),
      ),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "35.00");
  await submit();
  const tpin = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
  expect(await tpin.findByText(/Incorrect TPIN.*2 attempts left/)).toBeVisible();
  fireEvent.click(tpin.getByRole("button", { name: "Cancel" }));
  expect(await heading("Confirm")).toBeVisible();
});

it("guards direct entry when the agent lacks the BBPS entitlement", async () => {
  await open({ scenario: "bbps-not-enabled" });
  expect(await main().findByText("Bill payments are unavailable for this account.")).toBeVisible();
  expect(main().queryByRole("button", { name: "Electricity" })).toBeNull();
});

it("shows the biller amount rule in the service overview once a biller is chosen", async () => {
  await open();
  const panel = within(await screen.findByRole("region", { name: "Service overview" }));
  expect(panel.queryByText("Amount rule")).toBeNull();
  fireEvent.click(await main().findByRole("button", { name: "Electricity" }));
  fireEvent.focus(billerSearch());
  fireEvent.click(await billerOption(/^Cedar Power/));
  expect(await panel.findByText("Amount rule")).toBeVisible();
  expect(panel.getByText("Exact bill amount")).toBeVisible();
});

it("shows unknown-status guidance on an unresolved network submission and clears it on retry", async () => {
  const keys: Array<string | null> = [];
  let attempt = 0;
  await open({
    handlers: [
      http.post(transactionsUrl, ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        attempt++;
        if (attempt === 1) return HttpResponse.error();
        return HttpResponse.json(
          { ...pending, state: "success", partnerRef: "BBPS-777" },
          { status: 201 },
        );
      }),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.00");
  await submit();

  expect(
    await main().findByText(/status is unknown.*Do not pay again.*Today or Reports/i),
  ).toBeVisible();
  fireEvent.click(await main().findByRole("button", { name: "Retry payment" }));
  await enterTpin();
  const result = await resultDialog("Bill payment successful");
  expect(result.getByText("BBPS-777")).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
  expect(main().queryByText(/status is unknown/i)).toBeNull();
});

it("surfaces a polling failure notice in BBPS pending and recovers via Check status", async () => {
  let statusCalls = 0;
  await open({
    handlers: [
      http.post(transactionsUrl, () => HttpResponse.json(pending, { status: 201 })),
      http.get(`${transactionsUrl}/${pending.id}`, () => {
        statusCalls++;
        if (statusCalls === 1) return HttpResponse.error();
        if (statusCalls === 2) return HttpResponse.json(pending);
        return HttpResponse.json({
          ...pending,
          state: "success",
          partnerRef: "BBPS-888",
          completedAt: "2026-11-19T08:01:00Z",
        });
      }),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.11");
  await submit();

  const dialog = await screen.findByRole("dialog", { name: "Bill payment pending" });
  expect(
    await within(dialog).findByText(
      "Couldn't get the latest status. The payment may have gone through — check Today before trying again.",
    ),
  ).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  await waitFor(() =>
    expect(
      within(dialog).queryByText(
        "Couldn't get the latest status. The payment may have gone through — check Today before trying again.",
      ),
    ).toBeNull(),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  expect(await screen.findByRole("dialog", { name: "Bill payment successful" })).toBe(dialog);
  expect(within(dialog).getByText("BBPS-888")).toBeVisible();
});

it("offers New payment on Confirm after closing a final result, but not when pending", async () => {
  let attempt = 0;
  await open({
    handlers: [
      http.post(transactionsUrl, () => {
        attempt++;
        return HttpResponse.json(
          attempt === 1 ? pending : { ...pending, id: "tx-final", state: "success" },
          { status: 201 },
        );
      }),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.11");
  await submit();

  // Pending result: closing dialog leaves View result only (no New payment).
  const pendingDialog = await screen.findByRole("dialog", { name: "Bill payment pending" });
  fireEvent.click(within(pendingDialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(main().getByRole("button", { name: "View result" })).toBeVisible();
  expect(main().queryByRole("button", { name: "New payment" })).toBeNull();

  // Reopen and use New payment only once status becomes final.
  fireEvent.click(main().getByRole("button", { name: "View result" }));
  const finalDialog = await screen.findByRole("dialog", { name: "Bill payment pending" });
  expect(finalDialog).toBeVisible();
});

it("offers New payment on Confirm after closing a successful result", async () => {
  await open();
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.11");
  await submit();

  const dialog = await resultDialog("Bill payment successful");
  fireEvent.click(dialog.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(main().getByRole("button", { name: "View result" })).toBeVisible();
  fireEvent.click(main().getByRole("button", { name: "New payment" }));
  expect(await heading("Category")).toBeVisible();
});

it("shows all required field errors on empty submit, focuses first field, and maps server fieldErrors", async () => {
  await open({
    handlers: [
      http.post(`${apiUrl}/portal/bbps/v1/payments/quote`, () =>
        HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            detail: "Check the form fields.",
            fieldErrors: { amount: "Amount below biller minimum" },
          },
          { status: 422 },
        ),
      ),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Account number", "");
  fireEvent.click(button("Review payment"));
  await waitFor(() => expect(field("Account number")).toHaveAttribute("aria-invalid", "true"));
  expect(field("Amount (₹)")).toHaveAttribute("aria-invalid", "true");
  expect(document.activeElement).toBe(field("Account number"));

  fill("Account number", "1234567890");
  fill("Amount (₹)", "125");
  fireEvent.click(button("Review payment"));
  expect(await screen.findByText("Amount below biller minimum")).toBeVisible();
  expect(document.activeElement).toBe(field("Amount (₹)"));
});

it("blocks BBPS payment until agent consent is accepted", async () => {
  let accepted = false;
  await open({
    handlers: [
      http.get(apiUrl + "/portal/bbps/v1/consent", () =>
        HttpResponse.json({
          status: accepted ? "accepted" : "pending",
          message: "Accept BBPS terms to proceed.",
          acceptedAt: accepted ? new Date().toISOString() : null,
        }),
      ),
      http.post(apiUrl + "/portal/bbps/v1/consent", () => {
        accepted = true;
        return HttpResponse.json({
          status: "accepted",
          message: "Accept BBPS terms to proceed.",
          acceptedAt: new Date().toISOString(),
        });
      }),
    ],
  });
  const dialog = await screen.findByRole("dialog", { name: "BBPS terms & consent" });
  expect(screen.queryByRole("region", { name: "Category" })).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Accept & continue" }));
  expect(
    await within(dialog).findByText("Confirm the BBPS terms before continuing."),
  ).toBeVisible();
  fireEvent.click(within(dialog).getByRole("checkbox"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Accept & continue" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "BBPS terms & consent" })).toBeNull(),
  );
  expect(await main().findByRole("heading", { name: "Category" })).toBeVisible();
});

it("raises a complaint from Today and lists it in the Complaints tab", async () => {
  const txnId = crypto.randomUUID();
  const now = new Date().toISOString();
  await open({
    path: "/bbps?tab=today",
    handlers: [
      http.get(apiUrl + "/portal/reports/v1/reports", () =>
        HttpResponse.json({
          items: [
            {
              id: txnId,
              service: "bbps",
              state: "success",
              amount: 49100,
              createdAt: now,
              completedAt: now,
              partnerRef: "BBPS-REF-1",
              billerName: "Cedar Power",
              account: "1234567890",
            },
          ],
          nextCursor: null,
        }),
      ),
    ],
  });
  fireEvent.click(await screen.findByRole("button", { name: "Raise complaint" }));
  const dialog = await screen.findByRole("dialog", { name: "Raise BBPS complaint" });
  fireEvent.mouseDown(within(dialog).getByLabelText(/Complaint type/));
  fireEvent.click(
    await screen.findByRole("option", { name: /Amount debited but biller has not updated/ }),
  );
  fireEvent.change(within(dialog).getByLabelText(/Description/), {
    target: { value: "Bill not credited after payment" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Submit complaint" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Raise BBPS complaint" })).toBeNull(),
  );
  expect(await main().findByText("Bill not credited after payment")).toBeVisible();
  expect(main().getByText("Open")).toBeVisible();
});

it("keeps BBPS pending context across close/reopen, blocks N reset, and restores actions on final result", async () => {
  let statusCalls = 0;
  const postPayment = vi.fn();
  await open({
    handlers: [
      http.post(transactionsUrl, () => {
        postPayment();
        return HttpResponse.json(pending, { status: 201 });
      }),
      http.get(`${transactionsUrl}/${pending.id}`, () => {
        statusCalls++;
        if (statusCalls === 1) return HttpResponse.json(pending);
        return HttpResponse.json({
          ...pending,
          state: "success",
          partnerRef: "BBPS-FINAL",
          completedAt: "2026-11-19T08:01:00Z",
        });
      }),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.11");
  await submit();

  const dialog = await screen.findByRole("dialog", { name: "Bill payment pending" });
  expect(dialog).toHaveTextContent("₹125.11");
  expect(within(dialog).queryByText("Collected from customer")).toBeNull();
  expect(within(dialog).queryByText("Collect from customer")).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "New transaction" })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Check status" }).className).toContain(
    "MuiButton-contained",
  );
  expect(within(dialog).getByRole("button", { name: "Print" })).toBeVisible();

  fireEvent.keyDown(dialog, { key: "n" });
  expect(screen.getByRole("dialog", { name: "Bill payment pending" })).toBeVisible();
  expect(postPayment).toHaveBeenCalledTimes(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Bill payment pending" })).toBeNull(),
  );
  expect(main().queryByRole("button", { name: "New payment" })).toBeNull();

  fireEvent.click(main().getByRole("button", { name: "View result" }));
  const reopened = await screen.findByRole("dialog", { name: "Bill payment pending" });
  expect(within(reopened).getByText(pending.id)).toBeVisible();

  fireEvent.click(within(reopened).getByRole("button", { name: "Check status" }));
  const finalDialog = await screen.findByRole("dialog", { name: "Bill payment successful" });
  expect(within(finalDialog).getByText("Collected from customer")).toBeVisible();
  expect(within(finalDialog).getByRole("button", { name: "New transaction" })).toBeVisible();
  expect(postPayment).toHaveBeenCalledTimes(1);

  fireEvent.keyDown(finalDialog, { key: "n" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Bill payment successful" })).toBeNull(),
  );
  expect(await main().findByRole("heading", { name: "Category" })).toBeVisible();
});

it("hides collection row on failed BBPS receipt while keeping amount and message", async () => {
  await open({
    handlers: [
      http.post(transactionsUrl, () =>
        HttpResponse.json(
          {
            ...pending,
            state: "failed",
            reason: "BILLER_DECLINED",
            message: "Biller rejected this payment.",
            completedAt: "2026-11-19T08:01:00Z",
          },
          { status: 201 },
        ),
      ),
    ],
  });
  await choose("Broadband", /^Spruce Fibre/);
  fill("Amount (₹)", "125.11");
  await submit();

  const dialog = await screen.findByRole("dialog", { name: "Bill payment failed" });
  expect(dialog).toHaveTextContent("₹125.11");
  expect(within(dialog).getByText("Biller rejected this payment.")).toBeVisible();
  expect(within(dialog).queryByText("Collected from customer")).toBeNull();
  expect(within(dialog).queryByText("Collect from customer")).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "Print" })).toBeNull();
});

it("shows compact bill details before Review payment and clears stale details when account changes or re-fetching", async () => {
  let fetchCount = 0;
  let resolveSecond!: () => void;
  const secondHold = new Promise<void>((resolve) => {
    resolveSecond = resolve;
  });
  await open({
    handlers: [
      http.post(`${apiUrl}/portal/bbps/v1/bills/fetch`, async () => {
        fetchCount += 1;
        if (fetchCount === 1) {
          return HttpResponse.json({
            fetchRef: "fetch-1",
            customerName: "First Customer",
            billNumber: "BILL-101",
            dueDate: "2026-12-31",
            amount: 45000,
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
          });
        }
        await secondHold;
        return HttpResponse.json({
          fetchRef: "fetch-2",
          customerName: "Second Customer",
          amount: 82000,
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
        });
      }),
    ],
  });
  await choose("Electricity", /^Cedar Power/);
  fill("Account number", "1234567890");
  fireEvent.click(main().getByRole("button", { name: "Fetch bill" }));

  const details = await main().findByTestId("bbps-bill-details");
  expect(details).toHaveTextContent("First Customer");
  expect(details).toHaveTextContent("BILL-101");
  expect(details).toHaveTextContent("₹450.00");

  // Starting a second fetch must immediately clear the old bill details.
  fireEvent.click(main().getByTestId("bbps-fetch-again-button"));
  await waitFor(() => expect(main().queryByTestId("bbps-bill-details")).toBeNull());
  expect(main().queryByTestId("bbps-bill-summary")).toBeNull();

  resolveSecond();
  const nextDetails = await main().findByTestId("bbps-bill-details");
  expect(nextDetails).toHaveTextContent("Second Customer");
  expect(nextDetails).toHaveTextContent("₹820.00");
  expect(nextDetails).not.toHaveTextContent("First Customer");
  expect(nextDetails).not.toHaveTextContent("BILL-101");

  // Changing the account parameter must immediately clear the fetched bill.
  fill("Account number", "9999999999");
  await waitFor(() => expect(main().queryByTestId("bbps-bill-details")).toBeNull());
  expect(main().queryByTestId("bbps-bill-summary")).toBeNull();
});
