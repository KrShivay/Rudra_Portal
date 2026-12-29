import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse, type RequestHandler } from "msw";
import { setupServer } from "msw/node";
import { createHandlers } from "@rd/api-client/mocks";
import { ApiStoreProvider, ConfigProvider, SessionProvider } from "@rd/platform";
import { setLanguage, ThemeProvider, ToastProvider } from "@rd/ui";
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
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  setLanguage("en");
  server.resetHandlers();
  server.events.removeAllListeners();
});
afterAll(() => server.close());

async function open(path = "/pg", overrides: RequestHandler[] = []) {
  server.use(...overrides, ...createHandlers(apiUrl));
  const login = await fetch(`${apiUrl}/portal/auth/v1/login`, { method: "POST" });
  expect(login.ok).toBe(true);
  const router = createMemoryRouter(
    [
      ...routes.routes,
      { path: "/reports", element: <p data-testid="shared-reports">Shared reports</p> },
    ],
    {
      initialEntries: [path],
      future: { v7_relativeSplatPath: true },
    },
  );
  render(
    <ThemeProvider>
      <ToastProvider>
        <ConfigProvider config={{ apiUrl, remotes: {}, flags: {} }}>
          <ApiStoreProvider>
            <SessionProvider>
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
const visibleAmount = (amount: string) => (_: string, node: Element | null) =>
  node?.textContent === amount && [...node.children].every((child) => child.textContent !== amount);
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const pgUrl = apiUrl + "/portal/pg/v1";
const sampleId = "42953e99-d24f-4878-a13e-832729b77916";
const at = "2026-04-02T10:00:00.000Z";

function payment(status = "success") {
  return {
    id: sampleId,
    status,
    amount: 100_000,
    fee: 500,
    settlementAmount: 99_500,
    method: "card",
    card: { network: "Visa", type: "debit" },
    accountId: null,
    accountLast4: null,
    providerRef: "FICTIONAL-PG",
    createdAt: at,
    expiresAt: at,
    completedAt: status === "success" ? at : null,
    reason: null,
  };
}

async function choose(label: string, option: string) {
  const input =
    screen.queryByRole("combobox", { name: label }) ??
    screen.getByRole("button", { name: (name) => name.startsWith(label) });
  if (input.tagName === "INPUT") fireEvent.keyDown(input, { key: "ArrowDown" });
  else fireEvent.mouseDown(input);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

async function confirm(tpin = "135790") {
  const dialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  fireEvent.change(within(dialog).getByLabelText("TPIN"), { target: { value: tpin } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
}

async function bankPreview() {
  await screen.findByLabelText("IFSC");
  fill("IFSC", "fict0000001");
  fireEvent.click(button("Look up IFSC"));
  expect(await screen.findByText(/Bank · Fictional/)).toBeVisible();
  fill("Account number", "AB1234567890");
  await choose("Account type", "Savings");
  fireEvent.click(button("Verify bank account"));
  expect(await screen.findByText("RAVI FICTIONAL")).toBeVisible();
  fireEvent.click(button("Confirm bank account"));
  await confirm();
}

async function paymentQuote(card = true, billerOption = "Other") {
  if (card) {
    await choose("Card bank", billerOption);
    fill("First six digits of the card", "400000");
    fill("Last four digits of the card", "1234");
  }
  const category = screen.getByTestId("pg-collect-category");
  fireEvent.change(category, { target: { value: "Trav" } });
  fireEvent.click(await screen.findByRole("option", { name: "Travel" }));
  expect(category).toHaveValue("Travel");
  expect(category).toHaveAccessibleDescription(/₹.*–.*₹|between ₹/);
  const quickAmount = within(screen.getByTestId("pg-collect-quick-amounts")).getByRole("button", {
    name: "₹1,000",
  });
  fireEvent.click(quickAmount);
  expect(quickAmount).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("Gateway fee (MDR)")).toBeVisible();
}

it("settles now through onboarding OTP, hosted KYC return, email, customer penny-drop, payment OTP and TPIN", async () => {
  const bodies: Record<string, unknown>[] = [];
  server.events.on("request:start", ({ request }) => {
    if (request.method === "POST" && request.url === pgUrl + "/sessions") {
      void request
        .clone()
        .json()
        .then((body: Record<string, unknown>) => bodies.push(body));
    }
  });
  await open();
  await screen.findByLabelText("Customer mobile");
  fill("Customer mobile", "9876543210");
  fireEvent.click(button("Look up customer"));
  expect(await screen.findByText("Verify customer mobile")).toBeVisible();
  fireEvent.click(button("Send OTP"));
  await screen.findByLabelText("Customer OTP");
  expect(screen.getByRole("button", { name: /Resend OTP in/ })).toBeDisabled();
  fill("Customer OTP", "111111");
  fireEvent.click(button("Continue"));
  expect(await screen.findByText("Enter the correct customer OTP.")).toBeVisible();
  expect(screen.getByLabelText("Customer OTP")).toHaveFocus();
  fill("Customer OTP", "123456");
  fireEvent.click(button("Continue"));
  fireEvent.click(await screen.findByRole("button", { name: "Open DigiLocker" }));
  expect(await screen.findByText("DigiLocker verification complete.")).toBeVisible();
  fill("Customer email", "fictional@example.test");
  fireEvent.click(button("Save email"));
  fireEvent.click(await screen.findByRole("button", { name: "Add bank account" }));
  await bankPreview();
  await screen.findByLabelText("First six digits of the card");
  await paymentQuote();
  fireEvent.click(button("Send OTP"));
  await screen.findByLabelText("Customer OTP");
  fill("Customer OTP", "123456");
  fireEvent.click(button("Continue"));
  fireEvent.click(await screen.findByRole("button", { name: "Open payment gateway" }));
  await confirm();
  expect(
    await screen.findByRole("dialog", { name: "Payment successful" }, { timeout: 5000 }),
  ).toBeVisible();
  expect(bodies).toEqual([
    expect.objectContaining({
      mode: "settle_now",
      amount: 100_000,
      category: "TRAVEL",
      bin: "400000",
      last4: "1234",
      customerId: expect.any(String),
      accountId: expect.any(String),
      otpRef: expect.any(String),
      expectedFee: 500,
      tpin: "135790",
    }),
  ]);
  fireEvent.click(button("View receipt"));
  const receipt = await screen.findByRole("dialog", { name: "Payment receipt" });
  expect(within(receipt).getByText("AB1234567890")).toBeVisible();
  expect(within(receipt).getByText("9876543210")).toBeVisible();
}, 15_000);

it("loads incomplete DigiLocker status using the hosted customerId", async () => {
  await open(`/pg/return?customerId=${sampleId}`, [
    http.get(`${pgUrl}/customers/${sampleId}/digilocker/status`, () =>
      HttpResponse.json({
        id: sampleId,
        mobile: "9876543210",
        name: null,
        email: null,
        status: "kyc_required",
        digiLockerVerified: false,
      }),
    ),
  ]);
  expect(await screen.findByText(/DigiLocker verification is incomplete/)).toBeVisible();
  expect(button("Open DigiLocker")).toBeEnabled();
  expect(screen.queryByLabelText("Customer email")).not.toBeInTheDocument();
});

it("settles later into the PG wallet and retries a timeout with the same key and a fresh TPIN", async () => {
  const attempts: Array<{ key: string | null; body: Record<string, unknown> }> = [];
  await open("/pg?tab=later", [
    http.post(pgUrl + "/sessions", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      attempts.push({ key: request.headers.get("Idempotency-Key"), body });
      return attempts.length === 1
        ? HttpResponse.error()
        : HttpResponse.json({ ...payment(), redirectUrl: null }, { status: 201 });
    }),
    http.get(pgUrl + "/payments/" + sampleId, () => HttpResponse.json(payment())),
  ]);
  await screen.findByLabelText("Payer mobile");
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("Enter a valid 10-digit mobile number.")).toBeVisible();
  expect(screen.getByText("Enter the first six digits of the card.")).toBeVisible();
  expect(screen.getByText("Enter the last four digits of the card.")).toBeVisible();
  expect(screen.getByText("Select a payment category.")).toBeVisible();
  expect(screen.getByText("Enter an amount.")).toBeVisible();
  expect(screen.getByLabelText("Payer mobile")).toHaveFocus();
  fill("Payer mobile", "9876543210");
  await choose("Payment method", "Net banking");
  await paymentQuote(false);
  expect(screen.getByText("PG wallet credit")).toBeVisible();
  fireEvent.click(button("Open payment gateway"));
  await confirm();
  expect(await screen.findByRole("alertdialog", { name: "Outcome unknown" })).toBeVisible();
  fireEvent.click(button("Close"));
  fireEvent.click(button("Retry"));
  const dialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  expect(within(dialog).getByLabelText("TPIN")).toHaveValue("");
  await confirm("246802");
  expect(await screen.findByRole("dialog", { name: "Payment successful" })).toBeVisible();
  expect(attempts[0]?.key).toMatch(/^[\da-f-]{36}$/);
  expect(attempts[1]?.key).toBe(attempts[0]?.key);
  expect(attempts.map(({ body }) => body)).toEqual(
    ["135790", "246802"].map((tpin) => ({
      mode: "settle_later",
      accountId: null,
      customerMobile: "9876543210",
      method: "net_banking",
      category: "TRAVEL",
      amount: 100_000,
      expectedFee: expect.any(Number),
      tpin,
    })),
  );
});

it("suggests predictable in-range amounts for Settle Now before quoting", async () => {
  await open("/pg", [
    http.post(pgUrl + "/customers/lookup", () =>
      HttpResponse.json({
        id: sampleId,
        mobile: "9876543210",
        name: "Fictional Customer",
        email: "fictional@example.test",
        status: "verified",
        digiLockerVerified: true,
      }),
    ),
    http.get(pgUrl + "/customers/" + sampleId + "/accounts", () =>
      HttpResponse.json({ items: [savedAccount] }),
    ),
  ]);
  await screen.findByLabelText("Customer mobile");
  fill("Customer mobile", "9876543210");
  fireEvent.click(button("Look up customer"));
  await screen.findByRole("combobox", { name: "Bank account" });
  await choose("Bank account", "RAVI FICTIONAL · •••• 7890");
  fireEvent.click(button("Continue"));
  const category = await screen.findByTestId("pg-collect-category");
  fireEvent.change(category, { target: { value: "Trav" } });
  fireEvent.click(await screen.findByRole("option", { name: "Travel" }));
  const amount = screen.getByTestId("pg-collect-amount");
  const review = screen.getByTestId("pg-collect-review");
  fireEvent.change(amount, { target: { value: "500" } });
  expect(review).toBeDisabled();
  const chips = () => within(screen.getByTestId("pg-collect-limit-amounts"));
  expect(
    chips()
      .getAllByRole("button")
      .map((chip) => chip.textContent),
  ).toEqual(["₹1,400", "₹1,300", "₹1,200", "₹1,100", "₹1,000"]);
  fireEvent.change(amount, { target: { value: "16000" } });
  expect(review).toBeDisabled();
  expect(
    chips()
      .getAllByRole("button")
      .map((chip) => chip.textContent),
  ).toEqual(["₹15,000", "₹14,900", "₹14,800", "₹14,700", "₹14,600"]);
  fireEvent.click(screen.getByTestId("pg-collect-limit-amounts-chip-1"));
  expect(amount).toHaveValue("15000");
  expect(screen.queryByTestId("pg-collect-limit-amounts")).toBeNull();
  expect(review).toBeEnabled();
});

it("maps a stale Settle Now quote to its field and focuses the form", async () => {
  await open("/pg", [
    http.post(pgUrl + "/customers/lookup", () =>
      HttpResponse.json({
        id: sampleId,
        mobile: "9876543210",
        name: "Fictional Customer",
        email: "fictional@example.test",
        status: "verified",
        digiLockerVerified: true,
      }),
    ),
    http.get(pgUrl + "/customers/" + sampleId + "/accounts", () =>
      HttpResponse.json({ items: [savedAccount] }),
    ),
    http.post(pgUrl + "/customers/" + sampleId + "/otp", () =>
      HttpResponse.json(
        {
          detail: "Fee changed",
          fieldErrors: { "intent.expectedFee": "The fee changed. Get a new quote." },
        },
        { status: 422 },
      ),
    ),
  ]);
  await screen.findByLabelText("Customer mobile");
  fill("Customer mobile", "9876543210");
  fireEvent.click(button("Look up customer"));
  await screen.findByRole("combobox", { name: "Bank account" });
  await choose("Bank account", "RAVI FICTIONAL · •••• 7890");
  fireEvent.click(button("Continue"));
  await paymentQuote();
  fireEvent.click(button("Send OTP"));
  expect(await screen.findByText("The fee changed. Get a new quote.")).toBeVisible();
  expect(screen.getByLabelText("Amount (₹)")).toHaveFocus();
});

it("validates add-bank fields before submitting and confirms a bank-verified name with agent TPIN", async () => {
  await open("/pg?tab=accounts");
  await screen.findByLabelText("IFSC");
  fireEvent.click(button("Verify bank account"));
  expect(await screen.findByText("Enter an 11-character IFSC.")).toBeVisible();
  expect(screen.getByText("Enter 6–40 letters or digits.")).toBeVisible();
  expect(screen.getByText("Select an account type.")).toBeVisible();
  expect(screen.getByLabelText("IFSC")).toHaveFocus();
  fill("IFSC", "none0000000");
  fireEvent.click(button("Look up IFSC"));
  expect(await screen.findByText("This IFSC was not found.")).toBeVisible();
  await bankPreview();
  expect(await screen.findByLabelText("Account number")).toHaveValue("");
});

const savedAccount = {
  id: sampleId,
  status: "active",
  accountNumber: "AB1234567890",
  holderName: "RAVI FICTIONAL",
  bankName: "Fictional Bank",
  ifsc: "FICT0000001",
  accountType: "savings",
  last4: "7890",
  otpExpiresAt: null,
};
const settlementQuote = {
  accountId: sampleId,
  amount: 100_000,
  serviceFee: 200,
  gst: 36,
  totalCharges: 236,
  debitAmount: 100_236,
  availableBalance: 200_000,
};

it("shows the settlement charges, keeps the payout key across failure, and refreshes the masked PG wallet", async () => {
  const keys: (string | null)[] = [];
  let balance = 200_000;
  let finishQuote = () => {};
  const quotePending = new Promise<void>((resolve) => {
    finishQuote = resolve;
  });
  await open("/pg?tab=wallet", [
    http.get(pgUrl + "/wallet", () => HttpResponse.json({ balance, currency: "INR" })),
    http.get(pgUrl + "/accounts", () => HttpResponse.json({ items: [savedAccount] })),
    http.post(pgUrl + "/settlement/charges", async ({ request }) => {
      expect(await request.json()).toEqual({ accountId: sampleId, amount: 100_000 });
      await quotePending;
      return HttpResponse.json(settlementQuote);
    }),
    http.post(pgUrl + "/settlements", async ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      const input = (await request.json()) as { tpin: string; expectedCharges: number };
      expect(input.expectedCharges).toBe(236);
      expect(input.tpin).toBe("135790");
      if (keys.length === 1) return HttpResponse.error();
      balance -= settlementQuote.debitAmount;
      return HttpResponse.json({
        ...settlementQuote,
        id: sampleId,
        status: "success",
        createdAt: at,
        message: "Payout complete.",
        accountNumber: savedAccount.accountNumber,
      });
    }),
  ]);
  const show = await screen.findByRole("button", { name: "Show PG wallet balance" });
  expect(screen.getByText("₹ ••••")).toBeVisible();
  fireEvent.click(show);
  expect(await screen.findByText(visibleAmount("₹2,000.00"))).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "Settle account" }));
  await screen.findByRole("combobox", { name: "Bank account" });
  await choose("Bank account", "RAVI FICTIONAL · •••• 7890");
  fill("Amount (₹)", "1000");
  fireEvent.click(button("Get quote"));
  try {
    await waitFor(() => expect(screen.getByTestId("pg-settlement-account")).toBeDisabled());
  } finally {
    finishQuote();
  }
  expect(await screen.findByText("GST")).toBeVisible();
  expect(screen.getByText("₹0.36")).toBeVisible();
  expect(screen.getByText("₹1,002.36")).toBeVisible();
  expect(screen.queryByText("₹2,000.00")).not.toBeInTheDocument();
  fireEvent.click(button("Settle account"));
  await confirm();
  expect(await screen.findByRole("alertdialog", { name: "Outcome unknown" })).toBeVisible();
  fireEvent.click(button("Close"));
  fireEvent.click(button("Retry"));
  expect(within(await screen.findByRole("dialog")).getByLabelText("TPIN")).toHaveValue("");
  await confirm();
  expect(await screen.findByText("Payout complete.")).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
  fireEvent.click(button("Close"));
  fireEvent.click(screen.getByRole("tab", { name: "PG wallet" }));
  expect(await screen.findByText("₹ ••••")).toBeVisible();
  fireEvent.click(button("Show PG wallet balance"));
  expect(await screen.findByText(visibleAmount("₹997.64"))).toBeVisible();
  balance = 100_000;
  fireEvent.click(button("Refresh PG wallet balance"));
  expect(await screen.findByText(visibleAmount("₹1,000.00"))).toBeVisible();
}, 12_000);

it("preserves report order and renders dynamic rows, labels, filters, cursor pages and server CSV", async () => {
  const calls: URL[] = [];
  const filters = [
    { name: "to", label: "End", type: "date", required: true },
    { name: "from", label: "Start", type: "date", required: true },
    {
      name: "searchField",
      label: "Find by",
      type: "select",
      required: false,
      options: [{ value: "mobile", label: "Mobile" }],
    },
    { name: "search", label: "Find value", type: "text", required: false },
  ];
  const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:pg-test");
  const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const clickLink = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    await open("/pg?tab=reports", [
      http.get(pgUrl + "/reports", () =>
        HttpResponse.json({
          items: [
            { id: "zeta", label: "Zeta first", filters },
            { id: "alpha", label: "Alpha second", filters: [] },
          ],
        }),
      ),
      http.get(pgUrl + "/reports/zeta", ({ request }) => {
        const url = new URL(request.url);
        calls.push(url);
        const cursor = url.searchParams.get("cursor");
        return HttpResponse.json({
          rows: [
            ["Device", "Completeness", "Operator", "Channel", "Trace", "Extra"],
            [
              cursor ? "device-2" : "device-1",
              "Complete",
              "Server",
              "Card",
              "Trace 07",
              "Extra 01",
            ],
          ],
          nextCursor: cursor ? null : "pg-cursor-example",
          actions: [
            {
              rowIndex: 1,
              actions: [
                { name: "details", label: "Inspect server reference", reference: sampleId },
              ],
            },
          ],
        });
      }),
      http.get(pgUrl + "/reports/zeta/export", ({ request }) => {
        calls.push(new URL(request.url));
        return new HttpResponse("Device,Extra\r\ndevice-1,Extra 01", {
          headers: { "Content-Type": "text/csv" },
        });
      }),
      http.get(pgUrl + "/payments/" + sampleId, () => HttpResponse.json(payment())),
    ]);
    const table = await screen.findByRole("table", { name: "Zeta first" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Device", "Completeness", "Operator", "Channel", "Trace", "Extra"]);
    const catalogue = screen.getByRole("combobox", { name: "Reports" });
    fireEvent.keyDown(catalogue, { key: "ArrowDown" });
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Zeta first",
      "Alpha second",
    ]);
    fireEvent.keyDown(catalogue, { key: "Escape" });
    fireEvent.click(button("Inspect server reference"));
    expect(await screen.findByRole("dialog", { name: "Inspect server reference" })).toBeVisible();
    expect(await screen.findByText("FICTIONAL-PG")).toBeVisible();
    fireEvent.click(button("Close"));
    fill("Find value", "9876543210");
    fireEvent.click(button("Apply filters"));
    expect(
      await screen.findByText("Select a search field and enter a search value."),
    ).toBeVisible();
    await choose("Find by", "Mobile");
    fireEvent.click(button("Apply filters"));
    await waitFor(() => expect(calls.at(-1)?.searchParams.get("search")).toBe("9876543210"));
    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
    expect(await screen.findByText("device-2")).toBeVisible();
    expect(calls.at(-1)?.searchParams.get("cursor")).toBe("pg-cursor-example");
    fireEvent.click(button("Previous page"));
    expect(await screen.findByText("device-1")).toBeVisible();
    const timeout = vi.spyOn(globalThis, "setTimeout");
    fireEvent.click(button("Export CSV"));
    await waitFor(() => expect(clickLink).toHaveBeenCalledOnce());
    expect(createUrl.mock.calls[0]?.[0]).toMatchObject({ type: "text/csv;charset=utf-8" });
    expect(calls.at(-1)?.pathname).toBe("/portal/pg/v1/reports/zeta/export");
    expect(calls.at(-1)?.searchParams.get("searchField")).toBe("mobile");
    expect(calls.at(-1)?.searchParams.get("cursor")).toBeNull();
    // Released later so the browser keeps the download name.
    const revoke = timeout.mock.calls.find(([, delay]) => delay === 30_000)?.[0] as () => void;
    timeout.mockRestore();
    expect(revokeUrl).not.toHaveBeenCalled();
    revoke();
    expect(revokeUrl).toHaveBeenCalled();
  } finally {
    createUrl.mockRestore();
    revokeUrl.mockRestore();
    clickLink.mockRestore();
  }
});

it("shows server daily and monthly category stats", async () => {
  const seen: (string | null)[] = [];
  await open("/pg?tab=stats", [
    http.get(pgUrl + "/stats", ({ request }) => {
      const period = new URL(request.url).searchParams.get("period");
      seen.push(period);
      return HttpResponse.json({
        period,
        from: "2026-04-02",
        to: "2026-04-02",
        totals: [
          {
            category: period === "daily" ? "FASTAG" : "EDUCATION",
            count: 9,
            amount: 123_456,
            fee: 321,
            settlementAmount: 123_135,
          },
        ],
      });
    }),
  ]);
  expect(await screen.findByRole("cell", { name: "FASTag" })).toBeVisible();
  expect(screen.getByRole("cell", { name: "₹1,234.56" })).toBeVisible();
  fireEvent.click(button("Monthly"));
  expect(await screen.findByRole("cell", { name: "Education" })).toBeVisible();
  expect(seen).toEqual(["daily", "monthly"]);
});

it("polls hosted payment status using id, ignores URL status and shows a receipt", async () => {
  let calls = 0;
  await open(`/pg/return?id=${sampleId}&status=failed`, [
    http.get(pgUrl + "/payments/" + sampleId, () =>
      HttpResponse.json(payment(++calls === 1 ? "pending" : "success")),
    ),
  ]);
  expect(await screen.findByRole("dialog", { name: "Payment pending" })).toBeVisible();
  expect(
    await screen.findByRole("dialog", { name: "Payment successful" }, { timeout: 5000 }),
  ).toBeVisible();
  fireEvent.click(button("View receipt"));
  expect(await screen.findByRole("dialog", { name: "Payment receipt" })).toBeVisible();
}, 9000);

it("guards a dirty form during tab navigation and keeps its input when staying", async () => {
  const router = await open("/pg?tab=accounts");
  await screen.findByLabelText("IFSC");
  fill("IFSC", "FICT0000001");
  fireEvent.click(screen.getByRole("tab", { name: "PG wallet" }));
  const dialog = await screen.findByRole("dialog", { name: "Leave this form?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Stay" }));
  expect(screen.getByLabelText("IFSC")).toHaveValue("FICT0000001");
  await act(() => router.navigate("/pg?tab=wallet"));
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Leave this form?" })).getByRole("button", {
      name: "Leave",
    }),
  );
  expect(await screen.findByText("₹ ••••")).toBeVisible();
});

it("rejects unsafe gateway URLs and parses exact paise", async () => {
  const { hostedUrl, parsePaise } = await import("../src/pg");
  expect(() => hostedUrl("javascript:alert(1)")).toThrow();
  expect(() => hostedUrl("http://payment.example.test/")).toThrow();
  expect(hostedUrl("https://payment.example.test/checkout")).toBe(
    "https://payment.example.test/checkout",
  );
  expect(parsePaise("500.01")).toBe(50_001);
  expect(parsePaise("12.345")).toBeUndefined();
});

it("lists successful payments in Today and opens their receipts", async () => {
  await open("/pg?tab=today", [
    http.get(pgUrl + "/payments", () =>
      HttpResponse.json({
        items: [payment(), { ...payment("failed"), id: "fictional-failed-id" }],
        nextCursor: null,
      }),
    ),
  ]);
  expect(await screen.findByText(sampleId)).toBeVisible();
  expect(screen.queryByText("fictional-failed-id")).not.toBeInTheDocument();
  fireEvent.click(button("View receipt"));
  expect(await screen.findByRole("dialog", { name: "Payment receipt" })).toBeVisible();
});

async function seedPgFunds() {
  const session = await fetch(pgUrl + "/add-funds/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ amount: 200_000, tpin: "135790" }),
  });
  expect(session.status).toBe(201);
  const { id } = (await session.json()) as { id: string };
  const status = await fetch(pgUrl + "/add-funds/sessions/" + id);
  expect(await status.json()).toMatchObject({ status: "success" });
}

function watchWrites(path: string) {
  const writes: Array<Promise<Record<string, unknown>>> = [];
  server.events.on("request:start", ({ request }) => {
    if (request.url === pgUrl + path && request.method === "POST") {
      writes.push(request.clone().json() as Promise<Record<string, unknown>>);
    }
  });
  return writes;
}

async function findImps(mobile: string, vendor = false) {
  const label = vendor ? "Vendor mobile" : "Sender mobile";
  await screen.findByLabelText(label);
  fill(label, mobile);
  fireEvent.click(button(vendor ? "Find vendor" : "Find sender"));
}

async function verifyImpsOtp(otp = "123456") {
  fireEvent.click(await screen.findByRole("button", { name: "Send OTP" }));
  await screen.findByLabelText("OTP code");
  fill("OTP code", otp);
  fireEvent.click(button("Continue"));
}

async function payImps(merchant = false) {
  fireEvent.click(await screen.findByRole("button", { name: /^IMPS\b/ }));
  fill("Amount (₹)", "123.45");
  if (merchant) await choose("OTP recipient", "Merchant");
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("Total debit")).toBeVisible();
  expect(screen.getByText("₹124.90")).toBeVisible();
  await verifyImpsOtp(merchant ? "654321" : "123456");
  fireEvent.click(await screen.findByRole("button", { name: "Transfer" }));
  await confirm();
  return screen.findByRole("dialog", { name: "Payment receipt" });
}

it("runs DMP for a found sender, refreshes wallet/history and opens the report invoice", async () => {
  const router = await open("/pg?tab=dmp");
  await seedPgFunds();
  const writes = watchWrites("/imps/transfers");
  let walletReads = 0;
  server.events.on("request:start", ({ request }) => {
    if (request.url === pgUrl + "/wallet") walletReads += 1;
  });
  await findImps("9000000072");
  const receipt = await payImps();
  expect(within(receipt).getByText("Success")).toBeVisible();
  expect(await writes[0]).toMatchObject({
    amount: 12_345,
    service: "SENDER_TRANSFER",
    expectedCharges: 145,
    isMerchantOtp: false,
    tpin: "135790",
  });
  expect(walletReads).toBeGreaterThan(0);
  fireEvent.click(within(receipt).getByRole("button", { name: "Close" }));
  expect(await screen.findByRole("button", { name: "View receipt" })).toBeVisible();
  await act(async () => {
    await router.navigate("/pg?tab=reports&report=dmp");
  });
  fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
  fireEvent.click(await screen.findByRole("button", { name: "Invoice" }));
  await waitFor(() => {
    const invoice = screen.getByRole("dialog", { name: "Payment receipt" });
    expect(within(invoice).getByText("Bank-verified name")).toBeVisible();
  });
});

it("runs Vendor through the shared flow with merchant OTP", async () => {
  await open("/pg?tab=vendor");
  await seedPgFunds();
  const otp = watchWrites("/imps/otp");
  const writes = watchWrites("/imps/transfers");
  await findImps("9000000072", true);
  expect(within(await payImps(true)).getByText("Success")).toBeVisible();
  expect(await otp[0]).toMatchObject({
    purpose: "transfer",
    service: "VENDOR_TRANSFER",
    isMerchantOtp: true,
  });
  expect(await writes[0]).toMatchObject({
    service: "VENDOR_TRANSFER",
    isMerchantOtp: true,
    otpRef: expect.any(String),
  });
});

it("verifies the view OTP and repeats the sender lookup", async () => {
  await open("/pg?tab=dmp");
  const lookups = watchWrites("/imps/senders/lookup");
  await findImps("9000000073");
  expect(await screen.findByText("Verify mobile to view details")).toBeVisible();
  expect(screen.queryByText("Primary beneficiary")).not.toBeInTheDocument();
  await verifyImpsOtp();
  expect(await screen.findByText("Primary beneficiary")).toBeVisible();
  expect(await Promise.all(lookups)).toEqual([
    { mobile: "9000000073", service: "SENDER_TRANSFER" },
    { mobile: "9000000073", service: "SENDER_TRANSFER" },
  ]);
});

it("registers a sender with geography from the PIN code lookup", async () => {
  await open("/pg?tab=dmp");
  const registrations = watchWrites("/imps/senders");
  await findImps("9000000074");
  await screen.findByLabelText("First name");
  fireEvent.click(button("Register"));
  expect(screen.getByText("Enter a first name of 2–50 letters and spaces.")).toBeVisible();
  expect(screen.getByText("Select a document type.")).toBeVisible();
  expect(screen.getByLabelText("First name")).toHaveFocus();
  fill("First name", "Asha");
  fill("Last name", "Example");
  fill("Date of birth", "1992-05-20");
  await choose("Gender", "Female");
  fill("PIN code", "560001");
  fireEvent.click(button("Look up PIN code"));
  await waitFor(() => expect(screen.getByLabelText("State")).toHaveValue("Karnataka"));
  await choose("City or tehsil", "Cedar");
  fill("Address line 1", "12 Example Road");
  await choose("Document type", "Aadhaar");
  fill("Document number", "100000000042");
  fireEvent.click(button("Register"));
  expect(await screen.findByText("Asha Example · 9000000074")).toBeVisible();
  expect(await registrations[0]).toMatchObject({
    stateName: "Karnataka",
    district: "Fictional East",
    city: "Cedar",
  });
});

it("maps penny-drop field errors, verifies a beneficiary and shows a decline receipt", async () => {
  await open("/pg?tab=dmp");
  await seedPgFunds();
  const checks = watchWrites("/imps/penny-drop");
  await findImps("9000000072");
  fireEvent.click(await screen.findByRole("button", { name: "Add beneficiary" }));
  await screen.findByRole("combobox", { name: "Bank" });
  await choose("Bank", "Fictional Bank");
  fill("Account number", "1234500");
  fill("Beneficiary nickname", "Decline test");
  fireEvent.click(button("Get quote"));
  fireEvent.click(await screen.findByRole("button", { name: "Verify with penny-drop" }));
  await confirm();
  expect(await screen.findByText("The bank could not verify the account.")).toBeVisible();
  expect(screen.getByLabelText("Account number")).toHaveFocus();
  fill("Account number", "1234501");
  fireEvent.click(button("Get quote"));
  fireEvent.click(await screen.findByRole("button", { name: "Verify with penny-drop" }));
  await confirm();
  expect(await screen.findByText("Bank-verified name")).toBeVisible();
  fireEvent.click(button("Confirm beneficiary"));
  const added = await screen.findByText("Decline test");
  fireEvent.click(
    within(added.closest("section") ?? added.parentElement!.parentElement!).getByRole("button", {
      name: /^IMPS\b/,
    }),
  );
  fill("Amount (₹)", "100");
  fireEvent.click(button("Get quote"));
  await verifyImpsOtp();
  fireEvent.click(await screen.findByRole("button", { name: "Transfer" }));
  await confirm();
  const result = await screen.findByRole("dialog", { name: "Payment receipt" });
  expect(within(result).getByText("Failed")).toBeVisible();
  expect(await checks[1]).toMatchObject({
    accountNumber: "1234501",
    expectedCharges: 236,
    tpin: "135790",
  });
  fireEvent.click(within(result).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("button", { name: "View receipt" })).not.toBeInTheDocument();
  fireEvent.click(
    within(screen.getByRole("region", { name: "Decline test" })).getByRole("button", {
      name: /^Deactivate\b/,
    }),
  );
  const deactivate = await screen.findByRole("dialog", { name: "Deactivate this beneficiary?" });
  fireEvent.click(within(deactivate).getByRole("button", { name: "Deactivate" }));
  await waitFor(() => expect(screen.queryByText("Decline test")).not.toBeInTheDocument());
});

it("uses the separately rounded Intra FT quote and retries a timeout with a fresh TPIN and original key", async () => {
  const attempts: Array<{ key: string | null; body: unknown }> = [];
  await open("/pg?tab=intra-ft", [
    http.post(pgUrl + "/intra-ft/transfers", async ({ request }) => {
      attempts.push({ key: request.headers.get("Idempotency-Key"), body: await request.json() });
      if (attempts.length === 1) return HttpResponse.error();
      return HttpResponse.json({
        id: sampleId,
        status: "success",
        finalAmount: 9966,
        createdAt: at,
        message: "Transfer posted.",
      });
    }),
  ]);
  await seedPgFunds();
  await screen.findByLabelText("Recipient mobile");
  fill("Recipient mobile", "9000000071");
  fireEvent.click(button("Find recipient"));
  await screen.findByText("Sample Sub-agent · 9000000071");
  fill("Amount (₹)", "101.25");
  fill("Custom charge (%)", "1.37");
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("₹99.66")).toBeVisible();
  expect(screen.getByText("₹0.20")).toBeVisible();
  expect(screen.getByText("₹1.39")).toBeVisible();
  fireEvent.click(button("Transfer"));
  await confirm();
  expect(await screen.findByRole("alertdialog", { name: "Outcome unknown" })).toBeVisible();
  fireEvent.click(button("Close"));
  expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  fireEvent.click(button("Retry"));
  const dialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  expect(within(dialog).getByLabelText("TPIN")).toHaveValue("");
  await confirm("246802");
  expect(await screen.findAllByText("Transfer posted.")).not.toHaveLength(0);
  expect(attempts).toEqual([
    {
      key: expect.any(String),
      body: {
        recipientId: "00000000-0000-4000-8000-000000000071",
        amount: 10_125,
        customBasisPoints: 137,
        expectedFinalAmount: 9_966,
        tpin: "135790",
      },
    },
    { key: attempts[0]?.key, body: { ...(attempts[0]?.body as object), tpin: "246802" } },
  ]);
});

it("pushes to a searched mapped agent and pulls from its original report row", async () => {
  const router = await open("/pg?tab=inter-ft");
  await seedPgFunds();
  const writes = watchWrites("/inter-ft/transfers");
  await screen.findByLabelText("Agent mobile");
  fill("Agent mobile", "9000000071");
  fireEvent.click(button("Find mapped agent"));
  await screen.findByRole("button", { name: "Mapped agents" });
  fireEvent.click(button("Push funds"));
  fill("Amount (₹)", "90");
  await waitFor(() => expect(button("Review details")).toBeEnabled());
  fireEvent.click(button("Review details"));
  fireEvent.click(await screen.findByRole("button", { name: "Push funds" }));
  await confirm();
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Transfer complete" })).getByRole("button", {
      name: "Close",
    }),
  );
  await screen.findByLabelText("Agent mobile");
  await act(async () => {
    await router.navigate("/pg?tab=reports&report=inter-ft");
  });
  const pull = await screen.findByRole("button", { name: "Pull funds" });
  const row = within(pull.closest("tr")!);
  const originalId = row.getAllByRole("cell")[0].textContent;
  expect(row.getByText("90.00", { exact: true, selector: "td:nth-child(8)" })).toBeVisible();
  fireEvent.click(pull);
  expect(await screen.findByText("Remaining push principal")).toBeVisible();
  fill("Amount (₹)", "91");
  fireEvent.click(button("Review details"));
  expect(await screen.findByText("Amount exceeds the available source funds.")).toBeVisible();
  fill("Amount (₹)", "40");
  fireEvent.click(button("Review details"));
  fireEvent.click(await screen.findByRole("button", { name: "Pull funds" }));
  await confirm();
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Transfer complete" })).getByRole("button", {
      name: "Close",
    }),
  );
  await screen.findByRole("table", { name: "Inter FT" });
  expect(await writes[0]).toMatchObject({ mode: "push", amount: 9000, tpin: "135790" });
  expect(await writes[1]).toMatchObject({
    mode: "pull",
    amount: 4000,
    originalTransferId: originalId,
    counterpartyId: "00000000-0000-4000-8000-000000000071",
    tpin: "135790",
  });
  expect(await screen.findByText("50.00")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Pull funds" }));
  expect(await screen.findByText("₹50.00")).toBeVisible();
});

it("uses structured Inter FT pull details with renamed and Hindi report headers", async () => {
  await open("/pg?tab=reports&report=inter-ft", [
    http.get(pgUrl + "/reports/inter-ft", () =>
      HttpResponse.json({
        rows: [
          ["प्राप्तकर्ता", "Renamed amount"],
          ["Agent name", "—"],
        ],
        nextCursor: null,
        actions: [
          {
            rowIndex: 1,
            actions: [
              {
                name: "pull",
                label: "Pull funds",
                reference: sampleId,
                context: {
                  counterpartyId: "00000000-0000-4000-8000-000000000071",
                  remainingPaise: 5123,
                },
              },
            ],
          },
        ],
      }),
    ),
  ]);
  expect(await screen.findByRole("columnheader", { name: "प्राप्तकर्ता" })).toBeVisible();
  fireEvent.click(button("Pull funds"));
  expect(await screen.findByText("Remaining push principal")).toBeVisible();
  expect(screen.getByText("₹51.23")).toBeVisible();
});

it("disables Inter FT pull when an older report action omits context", async () => {
  await open("/pg?tab=reports&report=inter-ft", [
    http.get(pgUrl + "/reports/inter-ft", () =>
      HttpResponse.json({
        rows: [
          ["Counterparty ID", "Available to pull (INR)"],
          ["00000000-0000-4000-8000-000000000071", "75.00"],
        ],
        nextCursor: null,
        actions: [
          {
            rowIndex: 1,
            actions: [{ name: "pull", label: "Pull funds", reference: sampleId }],
          },
        ],
      }),
    ),
  ]);
  expect(await screen.findByRole("button", { name: "Pull funds" })).toBeDisabled();
  expect(screen.getByText("This report row does not have valid pull details.")).toBeVisible();
});

it("creates a hosted top-up with a fresh TPIN and reads status on return", async () => {
  const router = await open("/pg?tab=add-funds");
  const writes = watchWrites("/add-funds/sessions");
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "250");
  fireEvent.click(button("Review details"));
  expect(await screen.findByText(/Enter a multiple of/)).toBeVisible();
  fill("Amount (₹)", "300");
  fireEvent.click(button("Review details"));
  fireEvent.click(button("Add funds"));
  await confirm();
  expect(
    await within(await screen.findByRole("region", { name: "Top-up status" })).findByText(
      "Top-up ID",
    ),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe("/pg/return");
  expect(new URLSearchParams(router.state.location.search).get("topUpId")).toMatch(
    /^[\da-f-]{36}$/,
  );
  expect(await writes[0]).toEqual({ amount: 30_000, tpin: "135790" });
  expect(screen.getByRole("status")).toHaveTextContent(/Payment completed/);
});

it("uploads a raw PNG, submits a PG credit slip with TPIN, and reads the owned pending request", async () => {
  let reads = 0;
  let bytes: number[] = [];
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  await open("/pg?tab=credit-request", [
    http.post(pgUrl + "/credit/slips", async ({ request }) => {
      expect(request.headers.get("Content-Type")).toBe("image/png");
      bytes = [...new Uint8Array(await request.clone().arrayBuffer())];
    }),
    http.get(pgUrl + "/credit/requests/:id", () => {
      reads += 1;
    }),
  ]);
  const writes = watchWrites("/credit/requests");
  await screen.findByLabelText("Amount (₹)");
  await choose("Bank", "Fictional Bank · •••• 0042 · FICT0000001");
  await choose("Payment mode", "IMPS");
  fill("Amount (₹)", "302.45");
  fill("UTR", "sampleutr123");
  fill("Branch name", "Main Branch");
  fill("Branch code", "EX01");
  fill("Deposit date", screen.getByLabelText("Deposit date").getAttribute("max")!);
  fill("Remarks", "Example deposit");
  fireEvent.change(screen.getByLabelText("Deposit slip"), {
    target: { files: [new File([new Uint8Array(png)], "deposit.png", { type: "image/png" })] },
  });
  fireEvent.click(button("Review details"));
  fireEvent.click(await screen.findByRole("button", { name: "Submit request" }));
  await confirm();
  expect(await screen.findByText(/Credit request submitted/)).toBeVisible();
  expect(await writes[0]).toMatchObject({
    amount: 30_245,
    utr: "SAMPLEUTR123",
    mode: "imps",
    slipId: expect.any(String),
    tpin: "135790",
  });
  expect(bytes).toEqual(png);
  await waitFor(() => expect(reads).toBeGreaterThan(0));
});

it("opens owned credit details from the server report action without adding a column", async () => {
  let ids: string[] = [];
  const headers = ["Reference", "Amount (INR)"];
  await open("/pg?tab=reports&report=credit-request", [
    http.get(pgUrl + "/reports/credit-request", () =>
      HttpResponse.json({
        rows: [headers, [sampleId, "302.45"]],
        nextCursor: null,
        actions: [
          {
            rowIndex: 1,
            actions: [{ name: "details", label: "Deposit details", reference: sampleId }],
          },
        ],
      }),
    ),
    http.get(pgUrl + "/credit/requests/:id", ({ params }) => {
      ids = [...ids, String(params.id)];
      return HttpResponse.json({
        id: sampleId,
        account: { bankName: "Fictional Bank", accountLast4: "0042" },
        mode: "cash",
        amount: 30_245,
        state: "success",
        depositDate: "2026-04-02",
        branchName: "Main Branch",
        branchCode: "EX01",
        remarks: "Example deposit",
        hasSlip: true,
        createdAt: at,
        updatedAt: at,
        decidedAt: at,
        message: "PG credit approved.",
      });
    }),
  ]);
  const table = await screen.findByRole("table", { name: "Credit Request Report" });
  expect(
    within(table)
      .getAllByRole("columnheader")
      .map(({ textContent }) => textContent),
  ).toEqual(headers);
  fireEvent.click(within(table).getByRole("button", { name: "Deposit details" }));
  expect(await screen.findByText("PG credit approved.")).toBeVisible();
  expect(screen.getByText("Fictional Bank · •••• 0042")).toBeVisible();
  expect(ids).toEqual([sampleId]);
});

const billerList = [
  { id: "cedar-card", name: "Cedar Card" },
  { id: "maple-card", name: "Maple Card" },
];
const fetchRef1 = "11111111-1111-4111-8111-111111111111";
const fetchRef2 = "22222222-2222-4222-8222-222222222222";
const futureIso = () => new Date(Date.now() + 5 * 60_000).toISOString();
const pastIso = () => new Date(Date.now() - 1000).toISOString();

async function openVerifiedSettleNow(overrides: RequestHandler[] = []) {
  await open("/pg", [
    http.post(pgUrl + "/customers/lookup", () =>
      HttpResponse.json({
        id: sampleId,
        mobile: "9876543210",
        name: "Fictional Customer",
        email: "fictional@example.test",
        status: "verified",
        digiLockerVerified: true,
      }),
    ),
    http.get(pgUrl + "/customers/" + sampleId + "/accounts", () =>
      HttpResponse.json({ items: [savedAccount] }),
    ),
    ...overrides,
  ]);
  await screen.findByLabelText("Customer mobile");
  fill("Customer mobile", "9876543210");
  fireEvent.click(button("Look up customer"));
  await screen.findByRole("combobox", { name: "Bank account" });
  await choose("Bank account", "RAVI FICTIONAL · •••• 7890");
  fireEvent.click(button("Continue"));
  await screen.findByTestId("pg-collect-biller");
}

it("shows billers load error with retry and still allows choosing Other", async () => {
  let billerCalls = 0;
  await open("/pg?tab=later", [
    http.get(pgUrl + "/billers", () => {
      billerCalls += 1;
      return billerCalls === 1
        ? HttpResponse.json({ code: "SERVICE_UNAVAILABLE", detail: "Down" }, { status: 503 })
        : HttpResponse.json({ items: billerList });
    }),
  ]);
  expect(await screen.findByTestId("pg-collect-billers-error")).toBeVisible();
  expect(screen.getByTestId("pg-collect-billers-retry")).toBeVisible();
  await choose("Card bank", "Other");
  expect(screen.getByTestId("pg-collect-biller")).toHaveValue("Other");
  fireEvent.click(screen.getByTestId("pg-collect-billers-retry"));
  await waitFor(() => expect(screen.queryByTestId("pg-collect-billers-error")).toBeNull());
  const input = screen.getByTestId("pg-collect-biller");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(await screen.findByRole("option", { name: "Cedar Card" })).toBeVisible();
  expect(screen.getByRole("option", { name: "Other" })).toBeVisible();
});

it("sends neither billerId nor fetchRef when Other is selected in Settle Now", async () => {
  const otpBodies: Record<string, unknown>[] = [];
  const sessionBodies: Record<string, unknown>[] = [];
  const fetchBodies: Record<string, unknown>[] = [];
  await openVerifiedSettleNow([
    http.get(pgUrl + "/billers", () => HttpResponse.json({ items: billerList })),
    http.post(pgUrl + "/bills/fetch", async ({ request }) => {
      fetchBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ fetchRef: fetchRef1, expiresAt: futureIso() });
    }),
    http.post(pgUrl + "/customers/" + sampleId + "/otp", async ({ request }) => {
      otpBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({
        otpRef: sampleId,
        expiresAt: futureIso(),
        resendAvailableAt: futureIso(),
        message: "OTP sent.",
      });
    }),
    http.post(pgUrl + "/customers/" + sampleId + "/otp/verify", () =>
      HttpResponse.json({
        otpRef: sampleId,
        message: "OTP verified.",
        customer: {
          id: sampleId,
          mobile: "9876543210",
          name: "Fictional Customer",
          email: "fictional@example.test",
          status: "verified",
          digiLockerVerified: true,
        },
      }),
    ),
    http.post(pgUrl + "/sessions", async ({ request }) => {
      sessionBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ ...payment(), redirectUrl: null }, { status: 201 });
    }),
    http.get(pgUrl + "/payments/" + sampleId, () => HttpResponse.json(payment())),
  ]);
  await paymentQuote(true, "Other");
  fireEvent.click(button("Send OTP"));
  await screen.findByLabelText("Customer OTP");
  fill("Customer OTP", "123456");
  fireEvent.click(button("Continue"));
  fireEvent.click(await screen.findByRole("button", { name: "Open payment gateway" }));
  await confirm();
  expect(await screen.findByRole("dialog", { name: "Payment successful" })).toBeVisible();
  expect(fetchBodies).toHaveLength(0);
  expect((otpBodies[0] as { intent: Record<string, unknown> }).intent).not.toHaveProperty(
    "billerId",
  );
  expect((otpBodies[0] as { intent: Record<string, unknown> }).intent).not.toHaveProperty(
    "fetchRef",
  );
  expect(sessionBodies[0]).not.toHaveProperty("billerId");
  expect(sessionBodies[0]).not.toHaveProperty("fetchRef");
});

it("debounces bill fetch, fetches once per combo, drops stale ref on change and ignores late answers", async () => {
  const fetchCalls: Record<string, unknown>[] = [];
  let resolveFirst!: () => void;
  await open("/pg?tab=later", [
    http.get(pgUrl + "/billers", () => HttpResponse.json({ items: billerList })),
    http.post(pgUrl + "/bills/fetch", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      fetchCalls.push(body);
      if (fetchCalls.length === 1) {
        await new Promise<void>((resolve) => {
          resolveFirst = resolve;
        });
        return HttpResponse.json({ fetchRef: fetchRef1, expiresAt: futureIso() });
      }
      return HttpResponse.json({ fetchRef: fetchRef2, expiresAt: futureIso() });
    }),
  ]);
  await screen.findByTestId("pg-collect-biller");
  await choose("Card bank", "Cedar Card");
  fill("Payer mobile", "9876543210");
  // Typing partial digits must not trigger fetch
  fill("Last four digits of the card", "12");
  fill("Last four digits of the card", "123");
  await new Promise((r) => setTimeout(r, 350));
  expect(fetchCalls).toHaveLength(0);

  // Completing 4 digits triggers fetch once after debounce
  fill("Last four digits of the card", "1234");
  // The payment waits from the first moment, also while typing settles.
  expect(screen.getByText("Checking bill…")).toBeVisible();
  expect(button("Get quote")).toBeDisabled();
  await waitFor(() => expect(fetchCalls).toHaveLength(1));
  expect(fetchCalls[0]).toEqual({
    billerId: "cedar-card",
    customerMobile: "9876543210",
    last4: "1234",
  });

  // Changing last4 immediately drops the checking status and triggers a new fetch
  fill("Last four digits of the card", "5678");
  expect(screen.getByText("Checking bill…")).toBeVisible();
  expect(await screen.findByText("Bill found.")).toBeVisible();
  expect(fetchCalls).toHaveLength(2);
  expect(fetchCalls[1]).toEqual({
    billerId: "cedar-card",
    customerMobile: "9876543210",
    last4: "5678",
  });

  // Late response from the first fetch must be ignored (verified on submit below in pair test)
  resolveFirst();
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.getByText("Bill found.")).toBeVisible();
  expect(fetchCalls).toHaveLength(2);

  // Changing biller immediately drops bill found status
  await choose("Card bank", "Maple Card");
  expect(screen.queryByText("Bill found.")).toBeNull();
  // Going back to the first bank checks its bill again instead of leaving the form without one.
  await choose("Card bank", "Cedar Card");
  expect(await screen.findByText("Bill found.")).toBeVisible();
  expect(fetchCalls.at(-1)).toMatchObject({ billerId: "cedar-card", last4: "5678" });
});

it("sends identical billerId and fetchRef pair in OTP request and Settle Now session", async () => {
  const otpBodies: Record<string, unknown>[] = [];
  const sessionBodies: Record<string, unknown>[] = [];
  await openVerifiedSettleNow([
    http.get(pgUrl + "/billers", () => HttpResponse.json({ items: billerList })),
    http.post(pgUrl + "/bills/fetch", () =>
      HttpResponse.json({ fetchRef: fetchRef1, expiresAt: futureIso() }),
    ),
    http.post(pgUrl + "/customers/" + sampleId + "/otp", async ({ request }) => {
      otpBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({
        otpRef: sampleId,
        expiresAt: futureIso(),
        resendAvailableAt: futureIso(),
        message: "OTP sent.",
      });
    }),
    http.post(pgUrl + "/customers/" + sampleId + "/otp/verify", () =>
      HttpResponse.json({
        otpRef: sampleId,
        message: "OTP verified.",
        customer: {
          id: sampleId,
          mobile: "9876543210",
          name: "Fictional Customer",
          email: "fictional@example.test",
          status: "verified",
          digiLockerVerified: true,
        },
      }),
    ),
    http.post(pgUrl + "/sessions", async ({ request }) => {
      sessionBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ ...payment(), redirectUrl: null }, { status: 201 });
    }),
    http.get(pgUrl + "/payments/" + sampleId, () => HttpResponse.json(payment())),
  ]);
  await choose("Card bank", "Cedar Card");
  fill("First six digits of the card", "400000");
  fill("Last four digits of the card", "1234");
  expect(await screen.findByText("Bill found.")).toBeVisible();
  const category = screen.getByTestId("pg-collect-category");
  fireEvent.change(category, { target: { value: "Trav" } });
  fireEvent.click(await screen.findByRole("option", { name: "Travel" }));
  fireEvent.click(
    within(screen.getByTestId("pg-collect-quick-amounts")).getByRole("button", { name: "₹1,000" }),
  );
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("Gateway fee (MDR)")).toBeVisible();
  fireEvent.click(button("Send OTP"));
  await screen.findByLabelText("Customer OTP");
  fill("Customer OTP", "123456");
  fireEvent.click(button("Continue"));
  fireEvent.click(await screen.findByRole("button", { name: "Open payment gateway" }));
  await confirm();
  expect(await screen.findByRole("dialog", { name: "Payment successful" })).toBeVisible();
  expect((otpBodies[0] as { intent: Record<string, unknown> }).intent).toMatchObject({
    billerId: "cedar-card",
    fetchRef: fetchRef1,
  });
  expect(sessionBodies[0]).toMatchObject({
    billerId: "cedar-card",
    fetchRef: fetchRef1,
  });
});

it("refetches when fetchRef is expired before use or refused by server without auto-resubmitting", async () => {
  let fetchCount = 0;
  let sessionCount = 0;
  await open("/pg?tab=later", [
    http.get(pgUrl + "/billers", () => HttpResponse.json({ items: billerList })),
    http.post(pgUrl + "/bills/fetch", () => {
      fetchCount += 1;
      return HttpResponse.json({
        fetchRef: fetchCount === 1 ? fetchRef1 : fetchRef2,
        expiresAt: fetchCount === 1 ? pastIso() : futureIso(),
      });
    }),
    http.post(pgUrl + "/sessions", () => {
      sessionCount += 1;
      return sessionCount === 1
        ? HttpResponse.json(
            {
              code: "PG_BILL_FETCH_EXPIRED",
              detail: "The fetched bill has expired. Fetch the bill again.",
            },
            { status: 409 },
          )
        : HttpResponse.json({ ...payment(), redirectUrl: null }, { status: 201 });
    }),
    http.get(pgUrl + "/payments/" + sampleId, () => HttpResponse.json(payment())),
  ]);
  await screen.findByTestId("pg-collect-biller");
  fill("Payer mobile", "9876543210");
  await choose("Card bank", "Cedar Card");
  fill("First six digits of the card", "400000");
  fill("Last four digits of the card", "1234");
  expect(await screen.findByText("Bill found.")).toBeVisible();
  const category = screen.getByTestId("pg-collect-category");
  fireEvent.change(category, { target: { value: "Trav" } });
  fireEvent.click(await screen.findByRole("option", { name: "Travel" }));
  fireEvent.click(
    within(screen.getByTestId("pg-collect-quick-amounts")).getByRole("button", { name: "₹1,000" }),
  );
  // Clicking Get quote with expired fetchRef triggers re-fetch and prompts repeat
  fireEvent.click(button("Get quote"));
  expect(
    await screen.findByText("The bill check expired. Checking again — please repeat the step."),
  ).toBeVisible();
  fireEvent.click(button("Close"));
  await waitFor(() => expect(fetchCount).toBe(2));
  expect(await screen.findByText("Bill found.")).toBeVisible();

  // Repeat Get quote, then simulate server refusing the fetchRef on submit
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("Gateway fee (MDR)")).toBeVisible();
  fireEvent.click(button("Open payment gateway"));
  await confirm();
  expect(
    await screen.findByText(
      /The fetched bill has expired\. Fetch the bill again\. Please repeat the step/,
    ),
  ).toBeVisible();
  expect(sessionCount).toBe(1);
  await waitFor(() => expect(fetchCount).toBe(3));
});

it("shows server message and retry on failed bill fetch and allows continuing without pair", async () => {
  let fetchCount = 0;
  const sessionBodies: Record<string, unknown>[] = [];
  await open("/pg?tab=later", [
    http.get(pgUrl + "/billers", () => HttpResponse.json({ items: billerList })),
    http.post(pgUrl + "/bills/fetch", () => {
      fetchCount += 1;
      return HttpResponse.json(
        { code: "BILL_NOT_FOUND", detail: "Bill not found for this card." },
        { status: 404 },
      );
    }),
    http.post(pgUrl + "/sessions", async ({ request }) => {
      sessionBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ ...payment(), redirectUrl: null }, { status: 201 });
    }),
    http.get(pgUrl + "/payments/" + sampleId, () => HttpResponse.json(payment())),
  ]);
  await screen.findByTestId("pg-collect-biller");
  fill("Payer mobile", "9876543210");
  await choose("Card bank", "Cedar Card");
  fill("First six digits of the card", "400000");
  fill("Last four digits of the card", "0000");
  const status = await screen.findByText(/Could not check the bill\./);
  expect(status).toHaveTextContent("Bill not found for this card.");
  fireEvent.click(screen.getByTestId("pg-collect-bill-retry"));
  await waitFor(() => expect(fetchCount).toBe(2));
  await screen.findByText(/Could not check the bill\./);

  const category = screen.getByTestId("pg-collect-category");
  fireEvent.change(category, { target: { value: "Trav" } });
  fireEvent.click(await screen.findByRole("option", { name: "Travel" }));
  fireEvent.click(
    within(screen.getByTestId("pg-collect-quick-amounts")).getByRole("button", { name: "₹1,000" }),
  );
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("Gateway fee (MDR)")).toBeVisible();
  fireEvent.click(button("Open payment gateway"));
  await confirm();
  expect(await screen.findByRole("dialog", { name: "Payment successful" })).toBeVisible();
  expect(sessionBodies[0]).not.toHaveProperty("billerId");
  expect(sessionBodies[0]).not.toHaveProperty("fetchRef");
});

it("retries an unresolved card session with identical body, first fetchRef and same key", async () => {
  const attempts: Array<{ key: string | null; body: Record<string, unknown> }> = [];
  let fetchCount = 0;
  await open("/pg?tab=later", [
    http.get(pgUrl + "/billers", () => HttpResponse.json({ items: billerList })),
    http.post(pgUrl + "/bills/fetch", () => {
      fetchCount += 1;
      return HttpResponse.json({
        fetchRef: fetchCount === 1 ? fetchRef1 : fetchRef2,
        expiresAt: futureIso(),
      });
    }),
    http.post(pgUrl + "/sessions", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      attempts.push({ key: request.headers.get("Idempotency-Key"), body });
      return attempts.length === 1
        ? HttpResponse.error()
        : HttpResponse.json({ ...payment(), redirectUrl: null }, { status: 201 });
    }),
    http.get(pgUrl + "/payments/" + sampleId, () => HttpResponse.json(payment())),
  ]);
  await screen.findByTestId("pg-collect-biller");
  fill("Payer mobile", "9876543210");
  await choose("Card bank", "Cedar Card");
  fill("First six digits of the card", "400000");
  fill("Last four digits of the card", "1234");
  expect(await screen.findByText("Bill found.")).toBeVisible();
  const category = screen.getByTestId("pg-collect-category");
  fireEvent.change(category, { target: { value: "Trav" } });
  fireEvent.click(await screen.findByRole("option", { name: "Travel" }));
  fireEvent.click(
    within(screen.getByTestId("pg-collect-quick-amounts")).getByRole("button", { name: "₹1,000" }),
  );
  fireEvent.click(button("Get quote"));
  expect(await screen.findByText("Gateway fee (MDR)")).toBeVisible();
  fireEvent.click(button("Open payment gateway"));
  await confirm("135790");
  expect(await screen.findByRole("alertdialog", { name: "Outcome unknown" })).toBeVisible();
  fireEvent.click(button("Close"));
  expect(screen.queryByTestId("pg-collect-edit")).toBeNull();
  fireEvent.click(button("Retry"));
  await confirm("246802");
  expect(await screen.findByRole("dialog", { name: "Payment successful" })).toBeVisible();
  expect(fetchCount).toBe(1);
  expect(attempts).toHaveLength(2);
  expect(attempts[1]?.key).toBe(attempts[0]?.key);
  expect(attempts[0]?.body).toMatchObject({
    billerId: "cedar-card",
    fetchRef: fetchRef1,
    tpin: "135790",
  });
  expect(attempts[1]?.body).toEqual({
    ...attempts[0]?.body,
    tpin: "246802",
  });
});

it("renders card bank and bill fetch statuses in Hindi", async () => {
  setLanguage("hi");
  await open("/pg?tab=later", [
    http.get(pgUrl + "/billers", () => HttpResponse.json({ items: billerList })),
    http.post(pgUrl + "/bills/fetch", () =>
      HttpResponse.json({ fetchRef: fetchRef1, expiresAt: futureIso() }),
    ),
  ]);
  expect(await screen.findByLabelText(/कार्ड बैंक/)).toBeVisible();
  fireEvent.change(screen.getByTestId("pg-collect-mobile"), { target: { value: "9876543210" } });
  const input = screen.getByTestId("pg-collect-biller");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(await screen.findByRole("option", { name: "अन्य" })).toBeVisible();
  fireEvent.click(screen.getByRole("option", { name: "Cedar Card" }));
  fireEvent.change(screen.getByTestId("pg-collect-last-four"), { target: { value: "1234" } });
  expect(await screen.findByText("बिल मिल गया।")).toBeVisible();
});

it("UX-4.41 labels IMPS beneficiary actions and deactivate confirmation with bank and masked ending", async () => {
  const senderProfile = {
    status: "found",
    name: "Asha Sender",
    mobile: "9876543210",
    dailyLimit: 2500000,
    remainingDailyLimit: 2500000,
    profile: { documentType: "aadhaar", idLast4: "1234" },
    beneficiaries: [
      {
        id: "ben-1",
        nickname: "Supplier",
        holderName: "Alpha Traders",
        bankName: "State Bank of India",
        accountNumber: "123456781111",
        ifsc: "SBIN0000001",
        status: "active",
      },
      {
        id: "ben-2",
        nickname: "Supplier",
        holderName: "Beta Traders",
        bankName: "HDFC Bank",
        accountNumber: "987654322222",
        ifsc: "HDFC0000001",
        status: "active",
      },
    ],
  };

  await open("/pg?tab=dmp", [
    http.post(pgUrl + "/imps/senders/lookup", () => HttpResponse.json(senderProfile)),
  ]);

  await screen.findByLabelText("Sender mobile");
  fill("Sender mobile", "9876543210");
  fireEvent.click(screen.getByTestId("pg-imps-find"));
  await screen.findByTestId("pg-imps-beneficiary-row-ben-1");

  expect(screen.getByTestId("pg-imps-pay-ben-1")).toHaveAccessibleName(
    "IMPS — Supplier, State Bank of India, Bank account ending in 1111",
  );
  expect(screen.getByTestId("pg-imps-deactivate-ben-2")).toHaveAccessibleName(
    "Deactivate — Supplier, HDFC Bank, Bank account ending in 2222",
  );

  fireEvent.click(screen.getByTestId("pg-imps-deactivate-ben-2"));
  const dialog = await screen.findByTestId("pg-imps-deactivate-dialog");
  expect(within(dialog).getByText("Supplier")).toBeVisible();
  expect(within(dialog).getByText("HDFC Bank")).toBeVisible();
  expect(within(dialog).getByText("•••• 2222")).toBeVisible();

  fireEvent.click(screen.getByTestId("pg-imps-deactivate-back"));
  await waitFor(() => expect(screen.queryByTestId("pg-imps-deactivate-dialog")).toBeNull());
});

it("UX-4.46 shows OTP validity and replaces Continue with Resend OTP when expired", async () => {
  await open("/pg", [
    http.post(pgUrl + "/customers/lookup", () =>
      HttpResponse.json({
        id: "cust-1",
        mobile: "9876543210",
        status: "otp_required",
        kycStatus: "pending",
        email: null,
        accounts: [],
      }),
    ),
    http.post(pgUrl + "/customers/cust-1/otp", () =>
      HttpResponse.json({
        otpRef: "otp-ref-1",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        resendAvailableAt: new Date(Date.now() - 1000).toISOString(),
        message: "OTP sent",
      }),
    ),
  ]);

  await screen.findByLabelText("Customer mobile");
  fill("Customer mobile", "9876543210");
  fireEvent.click(button("Look up customer"));
  fireEvent.click(await screen.findByTestId("pg-customer-otp-submit"));

  const otpInput = await screen.findByTestId("pg-customer-otp");
  expect(otpInput).toBeDisabled();
  expect(screen.getByText("The OTP has expired. Request a new code.")).toBeVisible();
  expect(screen.queryByTestId("pg-customer-otp-submit")).toBeNull();
  expect(screen.getByTestId("pg-customer-otp-resend")).toBeEnabled();
});
