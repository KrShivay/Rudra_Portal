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
  const login = await fetch(`${apiUrl}/v1/login`, { method: "POST" });
  expect(login.ok).toBe(true);
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [`/upi${tab ? `?tab=${tab}` : ""}`],
    future: { v7_relativeSplatPath: true },
  });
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

async function generate(mobile?: string, amount?: string) {
  await review(mobile, amount);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button("Generate QR"));
}

const collectionUrl = `${apiUrl}/v1/upi/collections`;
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
    "₹100.00",
    "₹500.00",
    "₹1,000.00",
    "₹2,000.00",
    "₹5,000.00",
  ]);
  fireEvent.click(group.getByRole("button", { name: "₹1,000.00" }));
  expect(screen.getByLabelText("Amount (₹)")).toHaveValue("1000");
});

it("validates the mobile number and the amount before quoting", async () => {
  await open();
  await screen.findByLabelText("Customer mobile number");
  fireEvent.click(button("Review"));
  expect(await screen.findByText(/Enter a 10-digit mobile number/)).toBeVisible();
  expect(screen.getByText(/Enter an amount from ₹100.00 to ₹5,000.00/)).toBeVisible();
  fill("Customer mobile number", "5123456789");
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue("");
  fill("Customer mobile number", "9876543210");
  fill("Amount (₹)", "150");
  fireEvent.click(button("Review"));
  expect(await screen.findByText(/in steps of ₹100.00/)).toBeVisible();
  fill("Amount (₹)", "9000");
  fireEvent.click(button("Review"));
  expect(await screen.findByText(/Enter an amount from/)).toBeVisible();
});

it("quotes, needs the customer consent, then shows the QR with the amount to collect", async () => {
  await open();
  const heading = await review();
  const region = heading.closest("section")!;
  expect(region).toHaveTextContent("Cash to give₹500.00");
  expect(region).toHaveTextContent("Customer fee₹2.50");
  expect(region).toHaveTextContent("Customer pays on the QR₹502.50");
  expect(region).toHaveTextContent("Your commission₹1.50");
  expect(region).toHaveTextContent("Wallet credit₹504.00");
  expect(button("Generate QR")).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button("Generate QR"));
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
  expect(receipt.getByText("UPI cash withdrawal")).toBeVisible();
  expect(receipt.getByText("9876543210")).toBeVisible();
  expect(receipt.queryByText("XXXXXX3210")).toBeNull();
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

it("finds an earlier IST range, opens its receipt and preserves dates on return", async () => {
  const requests: URL[] = [];
  const router = await open("history", [
    http.get(collectionUrl, ({ request }) => {
      const url = new URL(request.url);
      requests.push(url);
      return HttpResponse.json({
        items: url.searchParams.get("from") === "2026-01-02" ? [historical] : [],
        nextCursor: null,
      });
    }),
    http.get(`${collectionUrl}/:id`, () => HttpResponse.json(historical)),
  ]);
  fireEvent.click(await screen.findByRole("tab", { name: "Custom" }));
  await screen.findByLabelText(/From date \(IST\)/);
  fill("From date (IST)", "2026-01-02");
  fill("To date (IST)", "2026-01-03");
  fireEvent.click(button("Apply dates"));
  const table = await screen.findByRole("table", { name: "UPI withdrawal history" });
  expect(within(table).getByText("9876543210")).toBeVisible();
  expect(within(table).getByText("2 Jan 2026, 12:00 am IST")).toBeVisible();
  expect(
    requests.some(
      (url) =>
        url.searchParams.get("from") === "2026-01-02" &&
        url.searchParams.get("to") === "2026-01-03",
    ),
  ).toBe(true);
  fireEvent.click(within(table).getByRole("button", { name: "Receipt" }));
  await screen.findByText(/Payment received. Give/);
  expect(new URLSearchParams(router.state.location.search).get("id")).toBe(historical.id);
  expect(new URLSearchParams(router.state.location.search).get("period")).toBe("custom");
  expect(new URLSearchParams(router.state.location.search).get("from")).toBe("2026-01-02");
  expect(new URLSearchParams(router.state.location.search).get("to")).toBe("2026-01-03");
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("9876543210")).toBeVisible();
  fireEvent.click(button("View receipt"));
  const receipt = within(await screen.findByRole("dialog"));
  expect(receipt.getByText("9876543210")).toBeVisible();
  expect(receipt.getByText(historical.utr)).toBeVisible();
  fireEvent.click(receipt.getByRole("button", { name: /Close/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Back to History" }));
  expect(await screen.findByLabelText(/From date \(IST\)/)).toHaveValue("2026-01-02");
  expect(screen.getByLabelText(/To date \(IST\)/)).toHaveValue("2026-01-03");
});

it("validates custom ranges and clears pagination on date and status changes", async () => {
  const requests: URL[] = [];
  await open("history", [
    http.get(collectionUrl, ({ request }) => {
      requests.push(new URL(request.url));
      return HttpResponse.json({ items: [historical], nextCursor: "page-two" });
    }),
  ]);
  await screen.findByRole("table", { name: "UPI withdrawal history" });
  fireEvent.click(button("Next"));
  await waitFor(() => expect(requests.at(-1)?.searchParams.get("cursor")).toBe("page-two"));
  fireEvent.click(screen.getByRole("tab", { name: "Yesterday" }));
  await waitFor(() => expect(requests.at(-1)?.searchParams.has("cursor")).toBe(false));
  const yesterday = requests.at(-1)?.searchParams.get("from");
  expect(requests.at(-1)?.searchParams.get("to")).toBe(yesterday);
  fireEvent.click(button("Next"));
  await waitFor(() => expect(requests.at(-1)?.searchParams.get("cursor")).toBe("page-two"));
  fireEvent.click(
    within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", {
      name: "Paid",
    }),
  );
  await waitFor(() => {
    expect(requests.at(-1)?.searchParams.get("status")).toBe("success");
    expect(requests.at(-1)?.searchParams.has("cursor")).toBe(false);
  });
  fireEvent.click(screen.getByRole("tab", { name: "Custom" }));
  await screen.findByLabelText(/From date \(IST\)/);
  const count = requests.length;
  for (const [from, to] of [
    ["", "2026-01-02"],
    ["2026-01-03", "2026-01-02"],
    ["2026-01-01", "2026-02-01"],
  ]) {
    fill("From date (IST)", from);
    fill("To date (IST)", to);
    fireEvent.click(button("Apply dates"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter an ordered date range of up to 31 days.",
    );
  }
  expect(requests).toHaveLength(count);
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
  await open("history", [
    http.get(`${apiUrl}/v1/me`, () =>
      HttpResponse.json({
        id: "agent-1",
        name: "Fictional Agent",
        mobile: "9000000001",
        role: "agent",
        entitlements: [],
        required: [],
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
