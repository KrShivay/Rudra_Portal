import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse, type RequestHandler } from "msw";
import { setupServer } from "msw/node";
import { createHandlers } from "@rd/api-client/mocks";
import { ApiStoreProvider, ConfigProvider, SessionProvider } from "@rd/platform";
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
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  server.events.removeAllListeners();
});
afterAll(() => server.close());

async function open(tab = "", overrides: RequestHandler[] = []) {
  server.use(...overrides, ...createHandlers(apiUrl));
  const login = await fetch(`${apiUrl}/portal/auth/v1/login`, { method: "POST" });
  expect(login.ok).toBe(true);
  const router = createMemoryRouter(
    [
      ...routes.routes,
      { path: "/reports", element: <p data-testid="shared-reports">Shared reports</p> },
    ],
    {
      initialEntries: [`/upi${tab ? `?tab=${tab}` : ""}`],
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
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });

async function review(mobile = "9876543210", amount = "500") {
  await screen.findByLabelText("Customer mobile number");
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  fill("Customer mobile number", mobile);
  fill("Amount (₹)", amount);
  fireEvent.click(button("Review"));
  return screen.findByRole("heading", { name: "Review withdrawal" });
}

async function enterTpin(value = "135790") {
  const dialog = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
  const pin = dialog.getByLabelText("TPIN", { exact: true });
  expect(pin).toHaveValue("");
  fireEvent.change(pin, { target: { value } });
  fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
}

async function generate(mobile?: string, amount?: string) {
  await review(mobile, amount);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button("Generate QR"));
  await enterTpin();
}

const collectionUrl = `${apiUrl}/portal/upi/v1/collections`;
// The next poll of a QR created for 9876543210 and ₹500 answers with this later state.
const later = (patch: object | (() => object)) =>
  http.get(`${collectionUrl}/:id`, ({ params }) => {
    const at = new Date(Date.now() + 1000).toISOString();
    return HttpResponse.json({
      id: params.id,
      clientRef: params.id,
      customerMobile: "9876543210",
      amount: 50000,
      fee: 250,
      payable: 50250,
      commission: 150,
      status: "pending",
      reason: null,
      qrPayload: "upi://pay?pa=sim@simbank&am=502.50",
      expiresAt: new Date(Date.now() + 120_000).toISOString(),
      utr: null,
      walletCredit: null,
      createdAt: new Date().toISOString(),
      updatedAt: at,
      paidAt: null,
      completedAt: at,
      ...(typeof patch === "function" ? patch() : patch),
    });
  });

it("shows the limits and the quick amounts", async () => {
  await open();
  expect(await screen.findByRole("heading", { name: "Service overview" })).toBeVisible();
  expect(await screen.findByText("Daily remaining")).toBeVisible();
  const group = within(screen.getByRole("group", { name: "Quick amounts" }));
  expect(group.getAllByRole("button").map((item) => item.textContent)).toEqual([
    "₹100",
    "₹500",
    "₹1,000",
    "₹2,000",
    "₹5,000",
  ]);
  fireEvent.click(group.getByRole("button", { name: "₹1,000" }));
  expect(screen.getByLabelText("Amount (₹)")).toHaveValue("1000");
});

it("validates the mobile number and the amount before quoting", async () => {
  await open();
  await screen.findByLabelText("Customer mobile number");
  fireEvent.click(button("Review"));
  expect(await screen.findByText(/Enter a 10-digit mobile number/)).toBeVisible();
  expect(screen.getByText(/Enter withdrawal amount/)).toBeVisible();
  expect(document.activeElement).toBe(screen.getByLabelText("Customer mobile number"));
  fill("Customer mobile number", "5123456789");
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue("5123456789");
  expect(screen.getByText(/starting with 6, 7, 8 or 9/)).toBeVisible();
  fill("Customer mobile number", "9876543210");
  expect(screen.queryByText(/starting with 6, 7, 8 or 9/)).not.toBeInTheDocument();
  fill("Amount (₹)", "150");
  fireEvent.click(button("Review"));
  expect(await screen.findByText(/in steps of ₹100.00/)).toBeVisible();
  fill("Amount (₹)", "9000");
  fireEvent.click(button("Review"));
  expect(await screen.findByText(/Enter an amount from/)).toBeVisible();
});

it("quotes, needs the customer consent, then shows the QR with the amount to collect", async () => {
  let submits = 0;
  await open("", [
    http.post(collectionUrl, async ({ request }) => {
      submits++;
      expect(await request.clone().json()).toMatchObject({ consent: true, tpin: "135790" });
    }),
  ]);
  const heading = await review();
  const region = heading.closest("section")!;
  expect(region).toHaveTextContent("Cash to give₹500.00");
  expect(region).toHaveTextContent("Customer fee₹2.50");
  expect(region).toHaveTextContent("Customer pays on the QR₹502.50");
  expect(region).toHaveTextContent("Your commission₹1.50");
  expect(region).toHaveTextContent("Wallet credit₹504.00");
  fireEvent.click(button("Generate QR"));
  expect(
    await screen.findByText("Confirm that the customer agrees to the withdrawal and fee."),
  ).toBeVisible();
  expect(document.activeElement).toBe(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button("Generate QR"));
  await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  expect(submits).toBe(0);
  await enterTpin();
  expect(await screen.findByRole("img", { name: "UPI QR code for ₹502.50" })).toBeVisible();
  expect(screen.getAllByText("Waiting for payment")[0]).toBeVisible();
  expect(screen.getByRole("timer")).toHaveTextContent(/Expires in 1:5\d|Expires in 2:00/);
  expect(screen.getByText("XXXXXX3210")).toBeVisible();
});

it("tells the agent to give cash when the payment succeeds, with a receipt", async () => {
  await open("", [later({ status: "success", utr: "UPI000000000042", walletCredit: 50400 })]);
  await generate();
  expect(await screen.findByText(/Payment received. Give ₹500.00 cash/)).toBeVisible();
  expect(screen.getByText(/₹504.00 is credited to your wallet/)).toBeVisible();
  fireEvent.click(button("View receipt"));
  const receipt = within(await screen.findByRole("dialog"));
  expect(receipt.getByText("UPI000000000042")).toBeVisible();
  expect(receipt.getByRole("heading", { name: "Payment receipt" })).toBeVisible();
  expect(receipt.getByText("9876543210")).toBeVisible();
  expect(receipt.queryByText("XXXXXX3210")).toBeNull();
  expect(receipt.queryByText(/Commission|Wallet credit/i)).toBeNull();
  const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
  try {
    fireEvent.click(receipt.getByRole("button", { name: "Share on WhatsApp" }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    const [url] = openSpy.mock.calls[0]!;
    expect(String(url)).toMatch(/^https:\/\/wa\.me\/\?text=/);
    const shared = decodeURIComponent(String(url).replace(/^https:\/\/wa\.me\/\?text=/, ""));
    expect(shared).toContain("Payment receipt");
    expect(shared).toContain("Customer mobile: 9876543210");
    expect(shared).toContain("UPI reference: UPI000000000042");
    expect(shared).not.toContain("XXXXXX3210");
    expect(shared).not.toMatch(/Commission|Wallet credit/);
  } finally {
    openSpy.mockRestore();
  }
});

it("keeps the last confirmed QR status on a failed poll and recovers on demand", async () => {
  let checks = 0;
  await open("", [
    http.get(`${collectionUrl}/:id`, () => {
      if (++checks > 1) return HttpResponse.error();
    }),
    later({ status: "pending" }),
  ]);
  await generate();
  expect(
    await screen.findByText("Couldn't get the latest status", {}, { timeout: 4500 }),
  ).toBeVisible();
  expect(screen.getAllByText("Waiting for payment").length).toBeGreaterThan(0);
  expect(
    screen.getByText("Wait for confirmation before handing cash to the customer"),
  ).toBeVisible();

  server.use(later({ status: "success", walletCredit: 50150 }));
  fireEvent.click(button("Check again"));
  expect(await screen.findByText(/Payment received. Give .* cash to the customer/)).toBeVisible();
  expect(screen.queryByText("Couldn't get the latest status")).toBeNull();
}, 10_000);

it("ends automatic checks after the expiry window and opens the same collection in History", async () => {
  const checked: string[] = [];
  await open("", [
    http.get(`${collectionUrl}/:id`, ({ params }) => {
      checked.push(String(params.id));
    }),
    later(() => ({ status: "expired", expiresAt: new Date(Date.now() - 58_000).toISOString() })),
  ]);
  await generate();
  expect(await screen.findByText("The QR expired. Do not give cash.")).toBeVisible();
  expect(screen.queryByText("Automatic status checks have ended.")).toBeNull();
  expect(
    await screen.findByText("Automatic status checks have ended.", {}, { timeout: 4000 }),
  ).toBeVisible();
  const link = screen.getByRole("link", { name: "View collection in History" });
  const id = checked[0];
  expect(id).toBeTruthy();
  expect(link).toHaveAttribute("href", `/upi?tab=history&id=${id}`);

  const historyChecks: string[] = [];
  server.use(
    http.get(`${collectionUrl}/:id`, ({ params }) => {
      historyChecks.push(String(params.id));
    }),
    later({ status: "late_refunded" }),
  );
  fireEvent.click(link);
  expect(await screen.findByText("Paid after the QR expired. Do not give cash.")).toBeVisible();
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
  expect(historyChecks).toEqual([id]);
}, 10_000);

it("says not to give cash when the QR expired, the payment failed or it was paid late", async () => {
  await open("", [
    later({
      customerMobile: "9876543202",
      status: "late_refunded",
      reason: { code: "LATE_PAYMENT", message: "Paid after the QR expired" },
    }),
  ]);
  await generate("9876543202");
  expect(await screen.findByText(/Paid after the QR expired. Do not give cash/)).toBeVisible();
  expect(screen.getByText(/refunded to the customer/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "View receipt" })).toBeNull();
  fireEvent.click(button("Start again"));
  expect(await screen.findByLabelText("Customer mobile number")).toHaveValue("");
});

it("shows a failed payment with its reason", async () => {
  await open("", [
    later({
      customerMobile: "9876543201",
      status: "failed",
      reason: { code: "PAYMENT_DECLINED", message: "Bank declined" },
    }),
  ]);
  await generate("9876543201");
  expect(await screen.findByText("Payment failed. Do not give cash.")).toBeVisible();
  expect(screen.getByText("Bank declined")).toBeVisible();
});

it("cancels a pending QR", async () => {
  await open();
  await generate();
  fireEvent.click(await screen.findByRole("button", { name: "Cancel QR" }));
  expect(await screen.findByText("The QR was cancelled.")).toBeVisible();
  fireEvent.click(button("Start again"));
  expect(await screen.findByLabelText("Amount (₹)")).toBeVisible();
});

it("shows a Core rejection in the form and keeps the draft", async () => {
  await open("", [
    http.post(collectionUrl, () =>
      HttpResponse.json(
        {
          type: "about:blank",
          title: "Conflict",
          status: 409,
          code: "UPI_DUPLICATE_COLLECTION",
          detail: "A QR for this customer and amount is already waiting for payment",
        },
        { status: 409 },
      ),
    ),
  ]);
  await generate();
  expect(await screen.findByText(/already waiting for payment/)).toBeVisible();
  expect(button("Generate QR")).toBeEnabled();
});

it("lists today's withdrawals with full mobile and reopens a pending QR", async () => {
  await open();
  await generate();
  await screen.findByRole("img", { name: /UPI QR code/ });
  fireEvent.click(screen.getByRole("tab", { name: "History" }));
  expect(await screen.findByRole("dialog", { name: "QR is still live" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Leave" }));
  const table = await screen.findByRole("table", { name: "UPI withdrawal history" });
  expect(within(table).getByText("9876543210")).toBeVisible();
  expect(within(table).getByText("₹500.00")).toBeVisible();
  fireEvent.click(within(table).getByRole("button", { name: "Open QR" }));
  expect(await screen.findByRole("img", { name: "UPI QR code for ₹502.50" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "Withdraw" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("XXXXXX3210")).toBeVisible();
  expect(screen.queryByText("9876543210")).toBeNull();
});

it("masks the mobile on a pending history deep link", async () => {
  await open("history&id=00000000-0000-4000-8000-000000000042", [later({ status: "pending" })]);
  expect(await screen.findByRole("img", { name: "UPI QR code for ₹502.50" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("XXXXXX3210")).toBeVisible();
  expect(screen.queryByText("9876543210")).toBeNull();
});

const historical = {
  id: "00000000-0000-4000-8000-000000000042",
  clientRef: "00000000-0000-4000-8000-000000000042",
  customerMobile: "9876543210",
  amount: 50000,
  fee: 250,
  payable: 50250,
  commission: 150,
  status: "success",
  reason: null,
  qrPayload: "upi://pay?pa=sim@simbank&am=502.50",
  expiresAt: "2026-01-02T18:31:00Z",
  utr: "UPI000000000042",
  walletCredit: 50400,
  createdAt: "2026-01-01T18:30:00Z",
  updatedAt: "2026-01-01T18:31:00Z",
  paidAt: "2026-01-01T18:31:00Z",
  completedAt: "2026-01-01T18:31:00Z",
};

it("queries today's IST date, paginates, and links to All reports", async () => {
  const requests: URL[] = [];
  await open("history", [
    http.get(collectionUrl, ({ request }) => {
      requests.push(new URL(request.url));
      return HttpResponse.json({ items: [historical], nextCursor: "page-two" });
    }),
  ]);
  const table = await screen.findByRole("table", { name: "UPI withdrawal history" });
  expect(within(table).getByText("9876543210")).toBeVisible();
  expect(screen.getByRole("link", { name: "All reports" })).toHaveAttribute(
    "href",
    "/reports?service=upi",
  );
  expect(screen.queryByRole("tab", { name: "Custom" })).toBeNull();
  expect(screen.queryByLabelText(/From date \(IST\)/)).toBeNull();
  expect(screen.queryByRole("group", { name: "Filter by status" })).toBeNull();
  const initialFrom = requests.at(-1)?.searchParams.get("from");
  expect(initialFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(requests.at(-1)?.searchParams.get("to")).toBe(initialFrom);

  fireEvent.click(button("Next"));
  await waitFor(() => expect(requests.at(-1)?.searchParams.get("cursor")).toBe("page-two"));
  fireEvent.click(button("Previous"));
  await waitFor(() => expect(requests.at(-1)?.searchParams.has("cursor")).toBe(false));
});

it("pages through today's Dynamic QR history and retries the current cursor", async () => {
  const first = { ...historical, id: "merchant-one" };
  const second = { ...historical, id: "merchant-two" };
  const requests: URLSearchParams[] = [];
  let failed = false;
  await open("history", [
    http.get(`${apiUrl}/portal/upi/v1/dynamic-qr`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      if (!params.has("cursor")) {
        return HttpResponse.json({ items: [first], nextCursor: "merchant-page-two" });
      }
      if (!failed) {
        failed = true;
        return new HttpResponse(null, { status: 500 });
      }
      return HttpResponse.json({ items: [second], nextCursor: null });
    }),
  ]);

  const receipt = (id: string) => `upi-merchant-history-receipt-${id}`;
  await screen.findByTestId(receipt(first.id));
  fireEvent.click(screen.getByTestId("upi-merchant-history-next"));
  fireEvent.click(await screen.findByTestId("upi-merchant-history-retry"));
  expect(await screen.findByTestId(receipt(second.id))).toHaveAttribute(
    "href",
    "/upi?tab=history&kind=dynamic_qr&id=merchant-two",
  );
  expect(screen.queryByTestId(receipt(first.id))).toBeNull();
  expect(screen.getByTestId("upi-merchant-history-next")).toBeDisabled();
  const paging = requests.filter((params) => params.has("cursor"));
  expect(paging.map((params) => params.get("cursor"))).toEqual([
    "merchant-page-two",
    "merchant-page-two",
  ]);
  for (const params of paging) {
    expect(params.get("from")).toBe(requests[0]?.get("from"));
    expect(params.get("to")).toBe(params.get("from"));
    expect(params.get("limit")).toBe("10");
  }
  fireEvent.click(screen.getByTestId("upi-merchant-history-previous"));
  expect(await screen.findByTestId(receipt(first.id))).toBeVisible();
});

it("redirects legacy UPI history date-range URLs to /reports?service=upi", async () => {
  const router = await open("history&period=custom&from=2026-01-02&to=2026-01-03");
  expect(await screen.findByTestId("shared-reports")).toBeVisible();
  expect(router.state.location.pathname).toBe("/reports");
  expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
    service: "upi",
    period: "custom",
    from: "2026-01-02",
    to: "2026-01-03",
  });
});

it.each(["failed", "expired", "cancelled", "late_refunded", "late_credited"])(
  "opens details for a %s history row",
  async (status) => {
    await open("history", [
      http.get(collectionUrl, () =>
        HttpResponse.json({ items: [{ ...historical, status }], nextCursor: null }),
      ),
      http.get(`${collectionUrl}/:id`, () => HttpResponse.json({ ...historical, status })),
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Details" }));
    expect(await screen.findByRole("button", { name: "Back to History" })).toBeVisible();
    expect(screen.getByText("9876543210")).toBeVisible();
  },
);

it("does not fetch collections without the UPI entitlement", async () => {
  let collections = 0;
  await open("", [
    http.get(`${apiUrl}/portal/auth/v1/me`, () =>
      HttpResponse.json({
        id: "agent-1",
        name: "Fictional Agent",
        mobile: "9000000001",
        role: "agent",
        entitlements: [],
        required: [],
        agentCode: "10000001",
        moneyBlockedUntil: null,
      }),
    ),
    http.get(collectionUrl, () => {
      collections++;
      return HttpResponse.json({ items: [], nextCursor: null });
    }),
  ]);
  expect(
    await screen.findByText("UPI cash withdrawal is unavailable for this account."),
  ).toBeVisible();
  expect(collections).toBe(0);
});

it("keeps earlier collections reachable without the UPI entitlement", async () => {
  await open("history", [
    http.get(`${apiUrl}/portal/auth/v1/me`, () =>
      HttpResponse.json({
        id: "agent-1",
        name: "Fictional Agent",
        mobile: "9000000001",
        role: "agent",
        entitlements: [],
        required: [],
        agentCode: "10000001",
        moneyBlockedUntil: null,
      }),
    ),
    http.get(collectionUrl, () => HttpResponse.json({ items: [], nextCursor: null })),
  ]);
  expect(await screen.findByTestId("upi-history-empty")).toBeVisible();
  expect(screen.queryByTestId("upi-navigation")).toBeNull();
});

it("shows unknown-status guidance on an unresolved QR creation and reuses the same key on retry", async () => {
  const keys: Array<string | null> = [];
  const pins: string[] = [];
  let attempt = 0;
  await open("", [
    http.post(collectionUrl, async ({ request }) => {
      pins.push(((await request.json()) as { tpin: string }).tpin);
      keys.push(request.headers.get("Idempotency-Key"));
      attempt++;
      if (attempt === 1) return HttpResponse.error();
      const now = new Date().toISOString();
      return HttpResponse.json(
        {
          id: crypto.randomUUID(),
          clientRef: crypto.randomUUID(),
          customerMobile: "9876543210",
          amount: 50_000,
          fee: 250,
          payable: 50_250,
          commission: 150,
          status: "pending",
          reason: null,
          qrPayload: "upi://pay?pa=sim@simbank&am=502.50",
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
          utr: null,
          walletCredit: null,
          createdAt: now,
          updatedAt: now,
          paidAt: null,
          completedAt: null,
        },
        { status: 201 },
      );
    }),
  ]);
  await generate();

  expect(
    await screen.findByText(
      /status is unknown.*Do not start a new withdrawal.*History or Reports/i,
    ),
  ).toBeVisible();
  fireEvent.click(button("Generate QR"));
  await enterTpin();
  expect(await screen.findByRole("img", { name: "UPI QR code for ₹502.50" })).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
  expect(pins).toEqual(["135790", "135790"]);
  expect(screen.queryByText(/status is unknown/i)).toBeNull();
});

it("keeps the key and shows the shared message when UPI is switched off mid-payment", async () => {
  const keys: Array<string | null> = [];
  await open("", [
    http.post(collectionUrl, ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      return HttpResponse.json(
        { code: "SERVICE_NOT_ENABLED", detail: "server text", status: 403 },
        { status: 403 },
      );
    }),
  ]);
  await generate();
  expect(await screen.findByText("This service is not available. Contact support.")).toBeVisible();
  fireEvent.click(button("Generate QR"));
  await enterTpin();
  await waitFor(() => expect(keys).toHaveLength(2));
  expect(keys[1]).toBe(keys[0]);
});

it("opens the receipt dialog directly for a success history row", async () => {
  const router = await open("history", [
    http.get(collectionUrl, () =>
      HttpResponse.json({
        items: [{ ...historical, status: "success", utr: "123456789012", walletCredit: 50_100 }],
        nextCursor: null,
      }),
    ),
  ]);
  fireEvent.click(await screen.findByRole("button", { name: "Receipt" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toBeVisible();
  expect(within(dialog).getByRole("heading", { name: "Payment receipt" })).toBeVisible();
  expect(router.state.location.search).toBe("?tab=history");
});

it("uses replace history when opening and closing a details row", async () => {
  const router = await open("history", [
    http.get(collectionUrl, () =>
      HttpResponse.json({ items: [{ ...historical, status: "failed" }], nextCursor: null }),
    ),
    http.get(`${collectionUrl}/:id`, () => HttpResponse.json({ ...historical, status: "failed" })),
  ]);
  fireEvent.click(await screen.findByRole("button", { name: "Details" }));
  expect(await screen.findByRole("button", { name: "Back to History" })).toBeVisible();
  expect(router.state.historyAction).toBe("REPLACE");
  fireEvent.click(screen.getByRole("button", { name: "Back to History" }));
  expect(router.state.historyAction).toBe("REPLACE");
});

it("normalizes pasted +91 and leading-zero mobile numbers to 10 digits", async () => {
  await open();
  const input = await screen.findByLabelText("Customer mobile number");
  fireEvent.change(input, { target: { value: "+91 98765 43210" } });
  expect(input).toHaveValue("9876543210");
  fireEvent.change(input, { target: { value: "09876543210" } });
  expect(input).toHaveValue("9876543210");
});

it("hides the QR and shows expired state with New QR when the timer hits zero", async () => {
  const router = await open("", [
    http.post(collectionUrl, () => {
      const now = new Date().toISOString();
      return HttpResponse.json(
        {
          id: "col-expired-timer",
          clientRef: "col-expired-timer",
          customerMobile: "9876543210",
          amount: 50_000,
          fee: 250,
          payable: 50_250,
          commission: 150,
          status: "pending",
          reason: null,
          qrPayload: "upi://pay?pa=sim@simbank&am=502.50",
          expiresAt: new Date(Date.now() - 1000).toISOString(),
          utr: null,
          walletCredit: null,
          createdAt: now,
          updatedAt: now,
          paidAt: null,
          completedAt: null,
        },
        { status: 201 },
      );
    }),
  ]);
  await generate();
  expect(
    await screen.findByText(/QR validity ended/i, { selector: '[role="timer"]' }),
  ).toBeVisible();
  expect(screen.queryByRole("img", { name: /UPI QR code/i })).toBeNull();
  expect(screen.queryByText(/scans this QR/i)).toBeNull();
  expect(screen.getByText(/Expired\. Do not collect payment/i)).toBeVisible();

  // Leave guard remains active while collection status is pending.
  void router.navigate("/reports");
  expect(await screen.findByRole("dialog", { name: "QR is still live" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Stay" }));

  fireEvent.click(screen.getByRole("button", { name: "New QR" }));
  expect(await screen.findByLabelText("Customer mobile number")).toBeVisible();
});

it("maps server fieldErrors onto the matching field and focuses it", async () => {
  await open("", [
    http.post(`${apiUrl}/portal/upi/v1/quote`, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { customerMobile: "Customer mobile is blocked" },
        },
        { status: 422 },
      ),
    ),
  ]);
  await screen.findByLabelText("Customer mobile number");
  fill("Customer mobile number", "9876543210");
  fill("Amount (₹)", "500");
  fireEvent.click(button("Review"));
  expect(await screen.findByText("Customer mobile is blocked")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByLabelText("Customer mobile number"));
});

it(
  "creates a merchant QR without mobile, polls expiry, and retries with a fresh key and TPIN",
  { timeout: 12_000 },
  async () => {
    const url = `${apiUrl}/portal/upi/v1/dynamic-qr`;
    const keys: (string | null)[] = [];
    let reads = 0;
    await open("dynamic", [
      http.post(url, async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        expect(await request.clone().json()).toEqual({
          amount: 50_000,
          payable: 50_500,
          tpin: "135790",
        });
      }),
      http.get(`${url}/:id`, ({ params }) => {
        if (params.id === "limits") return;
        const now = new Date().toISOString();
        const expired = keys.length === 1 && ++reads > 1;
        return HttpResponse.json({
          id: params.id,
          clientRef: params.id,
          amount: 50000,
          fee: 500,
          payable: 50500,
          commission: 0,
          status: expired ? "expired" : "pending",
          reason: null,
          qrPayload: "upi://pay?pa=merchant@simbank&am=505.00",
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
          utr: null,
          walletCredit: null,
          paidAt: null,
          updatedAt: new Date(Date.now() + 1000).toISOString(),
          completedAt: expired ? now : null,
          createdAt: now,
          message: expired ? "The simulated merchant QR expired." : undefined,
        });
      }),
    ]);
    await screen.findByLabelText("Amount (₹)");
    expect(screen.queryByLabelText("Customer mobile number")).toBeNull();
    expect(screen.getByText("Flat fee")).toBeVisible();
    fill("Amount (₹)", "500");
    fireEvent.click(button("Generate QR"));
    await screen.findByRole("dialog", { name: "Confirm with TPIN" });
    expect(keys).toEqual([]);
    await enterTpin();
    expect(await screen.findByRole("img", { name: "UPI QR code for ₹505.00" })).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent("Expires in");
    expect(
      await screen.findByText("The simulated merchant QR expired.", {}, { timeout: 5500 }),
    ).toBeVisible();
    expect(screen.queryByRole("img", { name: "UPI QR code for ₹505.00" })).toBeNull();
    fireEvent.click(button("Retry with a new QR"));
    expect(await screen.findByLabelText("Amount (₹)")).toHaveValue("500");
    fireEvent.click(button("Generate QR"));
    await enterTpin();
    expect(await screen.findByRole("img", { name: "UPI QR code for ₹505.00" })).toBeVisible();
    expect(new Set(keys).size).toBe(2);
  },
);

it("routes Dynamic QR history receipts to the merchant status endpoint by kind", async () => {
  const url = `${apiUrl}/portal/upi/v1/dynamic-qr`;
  const now = new Date().toISOString();
  const row = {
    id: "merchant-paid",
    clientRef: "merchant-paid",
    amount: 50000,
    fee: 500,
    payable: 50500,
    commission: 0,
    status: "success",
    reason: null,
    qrPayload: "upi://pay?pa=merchant@simbank",
    expiresAt: now,
    utr: "QR000000000042",
    walletCredit: 50000,
    paidAt: now,
    updatedAt: now,
    completedAt: now,
    createdAt: now,
  };
  const calls: string[] = [];
  await open("history", [
    http.get(url, () => HttpResponse.json({ items: [row], nextCursor: null })),
    http.get(`${url}/:id`, ({ params }) => {
      calls.push(String(params.id));
      return HttpResponse.json(row);
    }),
    http.get(`${collectionUrl}/:id`, () => {
      calls.push("withdrawal");
      return new HttpResponse(null, { status: 404 });
    }),
  ]);
  const link = await screen.findByRole("link", { name: "Receipt" });
  expect(link).toHaveAttribute("href", "/upi?tab=history&kind=dynamic_qr&id=merchant-paid");
  fireEvent.click(link);
  fireEvent.click(await screen.findByRole("button", { name: "View receipt" }));
  const receipt = within(await screen.findByRole("dialog"));
  expect(receipt.getByRole("heading", { name: "Payment receipt" })).toBeVisible();
  expect(receipt.getByText(row.utr)).toBeVisible();
  expect(receipt.queryByText("Customer mobile")).toBeNull();
  expect(calls).toContain("merchant-paid");
  expect(calls).not.toContain("withdrawal");
});

it("prefills an AePS handoff amount and applies withdrawal limits and customer consent", async () => {
  await open("withdraw&amount=600000");
  expect(await screen.findByLabelText("Amount (₹)")).toHaveValue("6000");
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue("");
  fill("Customer mobile number", "9876543210");
  fireEvent.click(button("Review"));
  expect(await screen.findByText(/Enter an amount from ₹100.00 to ₹5,000.00/)).toBeVisible();
  fill("Amount (₹)", "500");
  fireEvent.click(button("Review"));
  await screen.findByRole("heading", { name: "Review withdrawal" });
  fireEvent.click(button("Generate QR"));
  expect(await screen.findByText(/Confirm that the customer agrees/)).toBeVisible();
  expect(screen.queryByRole("dialog", { name: "Confirm with TPIN" })).toBeNull();
});

it("reuses the merchant QR key after an uncertain response and asks for a fresh TPIN", async () => {
  const url = `${apiUrl}/portal/upi/v1/dynamic-qr`;
  const keys: (string | null)[] = [];
  const pins: string[] = [];
  await open("dynamic", [
    http.post(url, async ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      pins.push(((await request.clone().json()) as { tpin: string }).tpin);
      if (keys.length === 1) return HttpResponse.error();
    }),
  ]);
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "500");
  fireEvent.click(button("Generate QR"));
  await enterTpin();
  expect(await screen.findByText(/QR status is unknown/)).toBeVisible();
  expect(screen.getByLabelText("Amount (₹)")).toBeDisabled();
  fireEvent.click(button("Generate QR"));
  const dialog = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
  expect(dialog.getByLabelText("TPIN", { exact: true })).toHaveValue("");
  await enterTpin();
  expect(await screen.findByRole("img", { name: "UPI QR code for ₹505.00" })).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[0-9a-f-]{36}$/), keys[0]]);
  expect(pins).toEqual(["135790", "135790"]);
});

it("shows usable range and daily remaining beside the amount for partially used limits", async () => {
  await open("", [
    http.get(`${apiUrl}/portal/upi/v1/limits`, () =>
      HttpResponse.json({
        minAmount: 10000,
        maxAmount: 500000,
        step: 10000,
        dailyMax: 500000,
        dailyUsed: 300000,
        qrValiditySeconds: 120,
        quickAmounts: [10000, 50000, 100000, 200000, 500000],
      }),
    ),
  ]);
  await screen.findByLabelText("Amount (₹)");
  expect(screen.queryByTestId("upi-withdraw-limit-notice")).toBeNull();
  expect(
    screen.getByText("₹100.00–₹2,000.00 in steps of ₹100.00 · Daily remaining: ₹2,000.00"),
  ).toBeVisible();
});

it.each([
  {
    name: "zero",
    dailyUsed: 500000,
    expected: "Your daily UPI cash withdrawal limit has been reached. Try again tomorrow.",
  },
  {
    name: "below-minimum",
    dailyUsed: 495000,
    expected:
      "Only ₹50.00 remains in your daily limit, which is below the minimum withdrawal of ₹100.00.",
  },
])(
  "explains $name remaining daily limit before customer entry",
  async ({ dailyUsed, expected }) => {
    await open("", [
      http.get(`${apiUrl}/portal/upi/v1/limits`, () =>
        HttpResponse.json({
          minAmount: 10000,
          maxAmount: 500000,
          step: 10000,
          dailyMax: 500000,
          dailyUsed,
          qrValiditySeconds: 120,
          quickAmounts: [10000, 50000, 100000],
        }),
      ),
    ]);
    const notice = await screen.findByTestId("upi-withdraw-limit-notice");
    expect(notice).toHaveTextContent(expected);
    expect(screen.getByLabelText("Amount (₹)")).toHaveAccessibleDescription(expected);
  },
);

it("navigates to History in-app when clicking View all in the overview (UX-4.30)", async () => {
  await open();
  await generate();
  await screen.findByRole("img", { name: "UPI QR code for ₹502.50" });
  const viewAll = screen.getByRole("link", { name: "View all" });
  fireEvent.click(viewAll);
  const guard = within(await screen.findByRole("dialog", { name: "QR is still live" }));
  fireEvent.click(guard.getByRole("button", { name: "Leave" }));
  expect(await screen.findByRole("heading", { name: "UPI withdrawal history" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
});

it("clears a left withdrawal QR only after confirming Leave and keeps it on Stay (UX-4.31)", async () => {
  await open();
  await generate();
  const qr = await screen.findByRole("img", { name: "UPI QR code for ₹502.50" });
  expect(qr).toBeVisible();
  const initialTimer = screen.getByRole("timer").textContent;

  fireEvent.click(screen.getByRole("tab", { name: "History" }));
  const guard = within(await screen.findByRole("dialog", { name: "QR is still live" }));
  fireEvent.click(guard.getByRole("button", { name: "Stay" }));
  expect(screen.getByRole("img", { name: "UPI QR code for ₹502.50" })).toBeVisible();
  expect(screen.getByRole("timer").textContent).toBe(initialTimer);

  fireEvent.click(screen.getByRole("tab", { name: "Dynamic QR" }));
  const guard2 = within(await screen.findByRole("dialog", { name: "QR is still live" }));
  fireEvent.click(guard2.getByRole("button", { name: "Leave" }));
  expect(await screen.findByTestId("upi-dynamic-form")).toBeVisible();

  fireEvent.click(screen.getByRole("tab", { name: "Withdraw" }));
  expect(await screen.findByLabelText("Customer mobile number")).toBeVisible();
  expect(screen.queryByRole("img", { name: "UPI QR code for ₹502.50" })).toBeNull();
});

it("clears a left Dynamic QR after confirming Leave and keeps it on Stay (UX-4.31)", async () => {
  await open("dynamic");
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "500");
  fireEvent.click(button("Generate QR"));
  await enterTpin();
  expect(await screen.findByRole("img", { name: "UPI QR code for ₹505.00" })).toBeVisible();

  fireEvent.click(screen.getByRole("tab", { name: "Withdraw" }));
  const guard = within(await screen.findByRole("dialog", { name: "QR is still live" }));
  fireEvent.click(guard.getByRole("button", { name: "Stay" }));
  expect(screen.getByRole("img", { name: "UPI QR code for ₹505.00" })).toBeVisible();

  fireEvent.click(screen.getByRole("tab", { name: "Withdraw" }));
  const guard2 = within(await screen.findByRole("dialog", { name: "QR is still live" }));
  fireEvent.click(guard2.getByRole("button", { name: "Leave" }));
  expect(await screen.findByLabelText("Customer mobile number")).toBeVisible();

  fireEvent.click(screen.getByRole("tab", { name: "Dynamic QR" }));
  expect(await screen.findByTestId("upi-dynamic-form")).toBeVisible();
  expect(screen.queryByRole("img", { name: "UPI QR code for ₹505.00" })).toBeNull();
});

it("shows a shrinking validity meter and final-20s warning from expiry timestamp (UX-4.32, UX-4.33)", async () => {
  const base = Date.now();
  const createdAt = new Date(base - 105_000).toISOString();
  const expiresAt = new Date(base + 15_000).toISOString();
  await open("", [
    http.post(`${apiUrl}/portal/upi/v1/collections`, async () =>
      HttpResponse.json({
        id: "qr-expiring-soon",
        clientRef: "qr-expiring-soon",
        customerMobile: "9876543210",
        amount: 50000,
        fee: 250,
        payable: 50250,
        commission: 150,
        status: "pending",
        reason: null,
        qrPayload: "upi://pay?pa=sim@simbank&am=502.50",
        expiresAt,
        utr: null,
        walletCredit: null,
        createdAt,
        updatedAt: new Date(base).toISOString(),
        paidAt: null,
        completedAt: null,
      }),
    ),
    later({ createdAt, expiresAt }),
  ]);
  await generate();
  const meter = await screen.findByRole("meter", { name: "QR validity remaining" });
  expect(meter).toHaveAttribute("aria-valuemax", "120");
  expect(Number(meter.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(15);
  expect(screen.getByTestId("upi-qr-expiring-soon")).toBeVisible();
  expect(screen.getByTestId("upi-qr-scan-instructions")).toBeVisible();
  expect(screen.getByText(/any UPI app/)).toBeVisible();
});

it("shows Dynamic QR limits beside the empty amount field and keeps the hint after correction (UX-4.42)", async () => {
  await open("dynamic");
  const input = await screen.findByLabelText("Amount (₹)");
  expect(input).toHaveValue("");
  expect(input).toHaveAccessibleDescription("₹100.00–₹10,000.00 in steps of ₹1.00");

  fill("Amount (₹)", "100.5");
  fireEvent.click(button("Generate QR"));
  expect(await screen.findByText(/Enter an amount from ₹100.00 to ₹10,000.00/)).toBeVisible();

  fill("Amount (₹)", "200");
  expect(input).toHaveAccessibleDescription("₹100.00–₹10,000.00 in steps of ₹1.00");
});
