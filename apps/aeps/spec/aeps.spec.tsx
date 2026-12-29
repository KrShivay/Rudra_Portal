import { useEffect } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  subscribeApiErrors,
  type TransactionView,
  type ProveAepsIntentApiArg,
} from "@rd/api-client";
import {
  ApiStoreProvider,
  ConfigProvider,
  describeApiError,
  isInlineApiError,
  SessionProvider,
  useTransactionEvents,
} from "@rd/platform";
import { istToday } from "@rd/history";
import { formatDateTime, setLanguage, ThemeProvider, ToastProvider, useToast } from "@rd/ui";
import { kindLabel } from "../src/aeps";
import { createHandlers, type AuthMockScenario } from "@rd/api-client/mocks";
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
const server = setupServer();
const aadhaar = "234567890124";
const mobile = "9876543210";
const pid =
  '<PidData><Resp errCode="0" qScore="80"/><DeviceInfo dpId="dp" rdsId="rds" mi="mi" dc="dc"/><Data>fake-pid-data</Data></PidData>';
const deviceInfo = { dpId: "dp", rdsId: "rds", mi: "mi", dc: "dc" };
const button = (name: string) => screen.getByRole("button", { name });
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

class FakeEventSource extends EventTarget {
  static current: FakeEventSource | undefined;
  constructor() {
    super();
    FakeEventSource.current = this;
  }
  close() {}
}

function PortalFeedback() {
  const { notify } = useToast();
  useTransactionEvents();
  useEffect(
    () =>
      subscribeApiErrors((error) => {
        if (!isInlineApiError(error)) notify({ message: describeApiError(error).message });
      }),
    [notify],
  );
  return null;
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
  FakeEventSource.current = undefined;
  vi.restoreAllMocks();
});
afterAll(() => server.close());

async function open({
  authenticated = true,
  recentBank,
  scenario,
  useDistinctCaptures = false,
  overrides = [],
  path = "/aeps",
}: {
  authenticated?: boolean;
  recentBank?: string;
  scenario?: AuthMockScenario;
  useDistinctCaptures?: boolean;
  overrides?: Parameters<typeof server.use>;
  path?: string;
} = {}) {
  server.use(...createHandlers(apiUrl, scenario));
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  if (authenticated) {
    const response = await fetch(apiUrl + "/portal/aeps/v1/authenticate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pidData: pid, deviceInfo }),
    });
    expect(response.ok).toBe(true);
  }
  if (recentBank) {
    const response = await fetch(apiUrl + "/portal/transactions/v1/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({
        service: "aeps",
        amount: 0,
        tpin: "135790",
        details: {
          kind: "balance",
          iin: recentBank,
          customerMobile: mobile,
          aadhaar,
          consent: true,
          pidData: pid,
          deviceInfo,
        },
      }),
    });
    expect(response.status).toBe(201);
  }
  server.use(...overrides);
  const realFetch = globalThis.fetch;
  let captures = 0;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith("http://127.0.0.1:111")) return realFetch(input, init);
    if (init?.method === "CAPTURE") {
      const xml = useDistinctCaptures ? pid.replace("fake-pid-data", `capture-${++captures}`) : pid;
      return Promise.resolve(new Response(xml));
    }
    return url === "http://127.0.0.1:11100/"
      ? Promise.resolve(new Response('<RDService status="READY" info="Morpho"/>'))
      : Promise.reject(new TypeError("Connection refused"));
  });
  vi.stubGlobal("EventSource", FakeEventSource);
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [path],
    future: { v7_relativeSplatPath: true },
  });
  render(
    <ThemeProvider>
      <ConfigProvider config={config}>
        <ApiStoreProvider>
          <SessionProvider>
            <ToastProvider>
              <PortalFeedback />
              <main>
                <RouterProvider router={router} future={{ v7_startTransition: true }} />
              </main>
            </ToastProvider>
          </SessionProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeProvider>,
  );
  return router;
}

async function capture({ agent = false } = {}) {
  fireEvent.click(await screen.findByRole("button", { name: "Detect device" }));
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Capture" }));
  if (agent) await screen.findByText(/Biometric captured|Fingerprint captured/i);
}

async function fillCustomer(amount?: string, identity = aadhaar, bank = "Acorn Bank") {
  await screen.findByRole("tab", { name: "Cash withdrawal" });
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Bank" }));
  fireEvent.click(await screen.findByRole("option", { name: bank }));
  fill("Customer mobile number", mobile);
  fill("Aadhaar number", identity);
  if (amount !== undefined) fill("Amount (₹)", amount);
}

async function fingerprintStep() {
  fireEvent.click(screen.getByRole("checkbox", { name: /customer has consented/ }));
  fireEvent.click(button("Next"));
  await screen.findByRole("heading", { name: "Fingerprint" });
  expect(screen.queryByLabelText("Aadhaar number")).toBeNull();
  const summary = within(screen.getByRole("region", { name: "Customer" }));
  expect(summary.getByText(`Customer mobile •••• ${mobile.slice(-4)}`)).toBeVisible();
  expect(summary.getByRole("button", { name: "Change Customer" })).toBeEnabled();
  expect(screen.queryByText(new RegExp(mobile))).toBeNull();
}

async function enterTpin(value = "135790") {
  const dialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  fireEvent.change(within(dialog).getByLabelText("TPIN", { exact: true }), { target: { value } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
}

async function pay() {
  await fingerprintStep();
  await capture();
  await enterTpin();
}

it("authenticates the agent in a modal over the workspace after consent and a fingerprint", async () => {
  let sent: unknown;
  await open({
    authenticated: false,
    overrides: [
      http.post(`${apiUrl}/portal/aeps/v1/authenticate`, async ({ request }) => {
        sent = await request.clone().json();
      }),
    ],
  });
  const dialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  expect(dialog).toBeVisible();
  expect(screen.getByRole("tab", { name: "Cash withdrawal", hidden: true })).toBeInTheDocument();

  // Escape and backdrop click must not close the modal.
  fireEvent.keyDown(dialog, { key: "Escape" });
  const backdrop = document.querySelector(".MuiBackdrop-root");
  if (backdrop) fireEvent.click(backdrop);
  expect(screen.getByRole("dialog", { name: "Authenticate for today" })).toBeVisible();

  await capture({ agent: true });
  fireEvent.click(within(dialog).getByRole("button", { name: "Authenticate" }));
  expect(await within(dialog).findByText("Consent is required to continue.")).toBeVisible();
  expect(sent).toBeUndefined();
  fireEvent.click(within(dialog).getByRole("checkbox", { name: /my fingerprint/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Authenticate" }));
  expect(await screen.findByText(/^Authenticated until .+ IST$/)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent).toEqual({ pidData: pid, deviceInfo });
  expect(screen.getByRole("heading", { name: "Customer" })).toBeVisible();
  expect(button("Next")).toBeEnabled();
  expect(screen.queryByText(/Biometric captured|Fingerprint captured/i)).toBeNull();
});

it("keeps the workspace visible with submit disabled after cancelling authentication", async () => {
  await open({ authenticated: false });
  const dialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("tab", { name: "Cash withdrawal" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Customer" })).toBeVisible();
  expect(screen.getByText("Authenticate for today to submit transactions.")).toBeVisible();
  expect(button("Next")).toBeDisabled();
  fireEvent.click(screen.getByTestId("aeps-transaction-authenticate"));
  expect(await screen.findByRole("dialog", { name: "Authenticate for today" })).toBeVisible();
});

it("shows authentication details and three recent transactions in the service overview", async () => {
  await open();
  expect(await screen.findByRole("tab", { name: "Cash withdrawal" })).toBeVisible();
  const overview = within(await screen.findByRole("region", { name: "Service overview" }));
  expect(overview.getByText("Agent authentication")).toBeVisible();
  expect(overview.getByText("Valid until")).toBeVisible();
  expect(await overview.findAllByRole("listitem")).toHaveLength(3);
  act(() => setLanguage("hi"));
  try {
    fireEvent.click(screen.getByRole("tab", { name: "आज" }));
    expect(screen.getByTestId("aeps-history-loading")).toHaveTextContent(
      "लेन-देन का इतिहास लोड हो रहा है…",
    );
  } finally {
    act(() => setLanguage("en"));
  }
  await screen.findByRole("tabpanel");
  expect(screen.queryByRole("heading", { name: "Service overview" })).toBeNull();
});

it("requires a fresh capture when agent authentication fails", async () => {
  await open({
    authenticated: false,
    overrides: [
      http.post(`${apiUrl}/portal/aeps/v1/authenticate`, () =>
        HttpResponse.json(
          { code: "AGENT_AUTH_FAILED", detail: "Fingerprint verification failed." },
          { status: 422 },
        ),
      ),
    ],
  });
  const dialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  await capture({ agent: true });
  fireEvent.click(within(dialog).getByRole("checkbox", { name: /my fingerprint/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Authenticate" }));
  expect(await within(dialog).findByText("Fingerprint verification failed.")).toBeVisible();
  expect(
    within(dialog).getByRole("group", { name: "Agent fingerprint" }),
  ).toHaveAccessibleDescription("Fingerprint verification failed.");
  expect(within(dialog).getByRole("button", { name: "Authenticate" })).toBeEnabled();
  expect(within(dialog).getByRole("button", { name: "Detect device" })).toBeVisible();
});

it("uses the auth gate when the server's daily authorization has expired", async () => {
  await open({
    overrides: [
      http.get(`${apiUrl}/portal/aeps/v1/authentication`, () =>
        HttpResponse.json({ authenticated: true, validUntil: "2026-01-01T18:30:00.000Z" }),
      ),
    ],
  });
  expect(await screen.findByRole("dialog", { name: "Authenticate for today" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "Cash withdrawal", hidden: true })).toBeInTheDocument();
});

it("lists recent banks first, removes duplicates and filters by name", async () => {
  await open({ recentBank: "900002" });
  const bank = await screen.findByRole("combobox", { name: "Bank" });
  for (const input of [
    bank,
    ...["Aadhaar number", "Customer mobile number", "Amount (₹)"].map((label) =>
      screen.getByLabelText(label),
    ),
  ]) {
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("autocomplete", "off");
  }
  fireEvent.mouseDown(bank);
  expect(await screen.findByText("Recent")).toBeVisible();
  const options = screen.getAllByRole("option");
  expect(options).toHaveLength(8);
  expect(options[0]).toHaveTextContent("Bluebell Bank");
  expect(options[1]).toHaveTextContent("Acorn Bank");
  fireEvent.focus(bank);
  fireEvent.change(bank, { target: { value: "unmatched" } });
  expect(await screen.findByText("No matching banks")).toBeVisible();
  fireEvent.change(bank, { target: { value: "cedar" } });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  fireEvent.click(screen.getByRole("option", { name: "Cedar Bank" }));
  expect(bank).toHaveValue("Cedar Bank");
});

it("requires Verhoeff validation and customer consent before fingerprint capture", async () => {
  await open();
  await fillCustomer("100", "234567890123");
  expect(screen.getByLabelText("Aadhaar number")).toHaveValue("2345 6789 0123");
  fireEvent.click(button("Next"));
  expect(await screen.findByText(/This Aadhaar number is not valid/)).toBeVisible();
  expect(screen.getByText("Consent is required to continue.")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  fill("Aadhaar number", aadhaar);
  await fingerprintStep();
  fireEvent.click(button("Back"));
  expect(screen.getByLabelText("Aadhaar number")).toHaveValue("2345 6789 0124");
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue(mobile);
});

it.each([
  ["withdrawal", "100", 10_000],
  ["cash_deposit", "150", 15_000],
  ["balance", undefined, 0],
  ["mini_statement", undefined, 0],
  ["aadhaar_pay", "150", 15_000],
] as const)("submits %s with TPIN and shows its result", async (kind, amount, paise) => {
  let sent: unknown;
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
        sent = await request.clone().json();
      }),
    ],
  });
  fireEvent.click(await screen.findByRole("tab", { name: kindLabel[kind] }));
  if (!amount) expect(screen.queryByLabelText("Amount (₹)")).toBeNull();
  await fillCustomer(amount);
  await pay();
  const result = await screen.findByRole("dialog", { name: `${kindLabel[kind]} successful` });
  expect(result).toBeVisible();
  expect(sent).toEqual({
    service: "aeps",
    amount: paise,
    tpin: "135790",
    details: {
      kind,
      iin: "900001",
      customerMobile: mobile,
      ...(amount ? { intentId: expect.stringMatching(/^[0-9a-f-]{36}$/) } : {}),
      aadhaar,
      consent: true,
      pidData: pid,
      deviceInfo,
    },
  });

  if (kind === "withdrawal") {
    expect(screen.getByText("₹100.00 credited to your wallet.")).toBeVisible();
    expect(screen.getByText("Pay ₹100.00 cash to the customer.")).toBeVisible();
  } else if (kind === "cash_deposit") {
    expect(screen.getByText("₹150.00 debited from your wallet.")).toBeVisible();
  } else if (kind === "aadhaar_pay") {
    expect(screen.getByText("₹150.00 credited to your wallet.")).toBeVisible();
  } else if (kind === "balance") {
    expect(await screen.findByText(/bank balance: ₹10,05,000.00/)).toBeVisible();
  } else {
    const table = await screen.findByRole("table", { name: "Mini statement" });
    expect(within(table).getByText("ATM withdrawal")).toBeVisible();
    expect(within(table).getByText("Debit")).toBeVisible();
    expect(within(table).getByText("₹500.00")).toBeVisible();
    fireEvent.click(button("View receipt"));
    const receipt = await screen.findByRole("article", { name: "Payment receipt" });
    expect(receipt).toHaveTextContent("ATM withdrawal · Debit · ₹500.00");
    fireEvent.click(button("Close"));
    await screen.findByRole("dialog", { name: "Mini statement successful" });
  }
  fireEvent.click(button("New transaction"));
  expect(screen.getByLabelText("Aadhaar number")).toHaveValue("");
  expect(await screen.findByRole("heading", { name: "Customer" })).toBeVisible();
});

it("retries an incorrect TPIN with the same transaction key after clearing the Aadhaar field", async () => {
  const keys: (string | null)[] = [];
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
      }),
    ],
  });
  await fillCustomer("100");
  await fingerprintStep();
  await capture();
  await enterTpin("000000");
  expect(await screen.findByText(/Incorrect TPIN|TPIN_INVALID/)).toBeVisible();
  expect(screen.queryByLabelText("Aadhaar number")).toBeNull();
  await enterTpin();
  expect(await screen.findByRole("dialog", { name: "Cash withdrawal successful" })).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

it("opens a re-authentication dialog when AGENT_AUTH_REQUIRED occurs, keeps permitted form fields, and allows resubmit", async () => {
  let expired = true;
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, () =>
        expired ? HttpResponse.json({ code: "AGENT_AUTH_REQUIRED" }, { status: 409 }) : undefined,
      ),
    ],
  });
  await fillCustomer("100");
  await pay();
  const dialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  expect(dialog).toBeVisible();
  expect(dialog.contains(document.activeElement)).toBe(true);
  expect(within(dialog).getByText(/Use your own fingerprint/)).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Detect device" })).toBeEnabled();
  expect(within(dialog).getByRole("link", { name: /RD service/i })).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Authenticate" })).toBeEnabled();
  expect(screen.getByRole("tab", { name: "Cash withdrawal", hidden: true })).toBeInTheDocument();

  // Cancel closes the dialog and leaves permitted form values intact without Aadhaar or PID.
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("combobox", { name: "Bank" })).toHaveValue("Acorn Bank");
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue(mobile);
  expect(screen.getByLabelText("Amount (₹)")).toHaveValue("100");
  expect(screen.getByLabelText("Aadhaar number")).toHaveValue("");

  // Re-enter Aadhaar & consent, resubmit, then authenticate in the dialog and complete.
  fill("Aadhaar number", aadhaar);
  await pay();
  const retryDialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  expired = false;
  fireEvent.click(within(retryDialog).getByRole("button", { name: "Detect device" }));
  fireEvent.click(await within(retryDialog).findByRole("button", { name: "Capture" }));
  await within(retryDialog).findByText(/Biometric captured|Fingerprint captured/i);
  fireEvent.click(within(retryDialog).getByRole("checkbox", { name: /my fingerprint/ }));
  fireEvent.click(within(retryDialog).getByRole("button", { name: "Authenticate" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("combobox", { name: "Bank" })).toHaveValue("Acorn Bank");
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue(mobile);
  expect(screen.getByLabelText("Amount (₹)")).toHaveValue("100");
  fill("Aadhaar number", aadhaar);
  await pay();
  expect(await screen.findByRole("dialog", { name: "Cash withdrawal successful" })).toBeVisible();
});

it("opens re-authentication in a dialog when daily authorization expires mid-flow and returns to the same step", async () => {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
  });
  try {
    const validUntil = new Date(Date.now() + 5000).toISOString();
    await open({
      overrides: [
        http.get(`${apiUrl}/portal/aeps/v1/authentication`, () =>
          HttpResponse.json({ authenticated: true, validUntil }),
        ),
      ],
    });
    await fillCustomer("100");
    await fingerprintStep();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    const dialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Fingerprint" })).toBeVisible();

    // Attempting customer capture while expired opens the re-auth dialog; authenticating returns to Fingerprint.
    fireEvent.click(button("Detect device"));
    fireEvent.click(await screen.findByRole("button", { name: "Capture" }));
    const reauth = await screen.findByRole("dialog", { name: "Authenticate for today" });
    fireEvent.click(within(reauth).getByRole("button", { name: "Detect device" }));
    fireEvent.click(await within(reauth).findByRole("button", { name: "Capture" }));
    await within(reauth).findByText(/Biometric captured|Fingerprint captured/i);
    fireEvent.click(within(reauth).getByRole("checkbox", { name: /my fingerprint/ }));
    fireEvent.click(within(reauth).getByRole("button", { name: "Authenticate" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Fingerprint" })).toBeVisible();
    await capture();
    await enterTpin();
    expect(await screen.findByRole("dialog", { name: "Cash withdrawal successful" })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

it("shows a failure reason without asking the agent to pay cash", async () => {
  await open({ scenario: "aeps-withdrawal-declined" });
  await fillCustomer("100");
  await pay();
  const result = await screen.findByRole("dialog", { name: "Cash withdrawal failed" });
  expect(result).toHaveTextContent("The partner bank or operator declined this request.");
  expect(result).toHaveTextContent("Ref 10000001");
  expect(
    within(screen.getByRole("main", { hidden: true })).queryByText(/bank declined/),
  ).toBeNull();
  expect(screen.queryByText(/cash to the customer/)).toBeNull();
  expect(screen.queryByRole("button", { name: "View receipt" })).toBeNull();
  expect(within(result).getByRole("link", { name: "Collect via UPI QR" })).toHaveAttribute(
    "href",
    "/upi?amount=10000",
  );
  fireEvent.click(within(result).getByRole("button", { name: "Close" }));
  expect(await screen.findByRole("heading", { name: "Fingerprint" })).toBeVisible();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("polls a pending withdrawal until the bank declines it", { timeout: 15_000 }, async () => {
  await open({ scenario: "aeps-withdrawal-pending-decline" });
  await fillCustomer("100");
  await pay();
  expect(await screen.findByRole("dialog", { name: "Cash withdrawal pending" })).toBeVisible();
  const result = await screen.findByRole(
    "dialog",
    { name: "Cash withdrawal failed" },
    { timeout: 4500 },
  );
  expect(result).toHaveTextContent("The partner bank or operator declined this request.");
  expect(result).toHaveTextContent("Ref 10000001");
});

it("checks the exact pending withdrawal after close and updates the cash instruction", async () => {
  const id = "00000000-0000-4000-8000-000000000102";
  const now = new Date().toISOString();
  const initial: TransactionView = {
    id,
    service: "aeps",
    amount: 10_000,
    state: "pending",
    reason: null,
    partnerRef: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    reversedAt: null,
  };
  const checked: string[] = [];
  let resolved = false;
  const router = await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, () =>
        HttpResponse.json(initial, { status: 201 }),
      ),
      http.get(`${apiUrl}/portal/transactions/v1/transactions/:id`, ({ params }) => {
        checked.push(String(params.id));
        return HttpResponse.json(
          resolved
            ? { ...initial, state: "success", completedAt: now, partnerRef: "RRN-102" }
            : initial,
        );
      }),
    ],
  });
  await fillCustomer("100");
  await pay();
  const pending = await screen.findByRole("dialog", { name: "Cash withdrawal pending" });
  expect(pending).toHaveTextContent(id);
  expect(pending).toHaveTextContent("Last checked");
  expect(pending).toHaveTextContent("Wait for confirmation before handing cash to the customer");
  const check = within(pending).getByRole("button", { name: "Check status" });
  await waitFor(() => expect(check).toBeEnabled());
  const before = checked.length;
  fireEvent.click(check);
  await waitFor(() => expect(checked.length).toBeGreaterThan(before));

  fireEvent.click(within(pending).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(pending).not.toBeVisible());
  resolved = true;
  fireEvent.click(await screen.findByRole("button", { name: "Check status" }));
  const success = await screen.findByRole("dialog", { name: "Cash withdrawal successful" });
  expect(success).toHaveTextContent("Pay ₹100.00 cash to the customer.");
  server.use(
    http.get(`${apiUrl}/portal/transactions/v1/transactions/:id`, ({ params }) => {
      checked.push(String(params.id));
      return HttpResponse.json({ ...initial, state: "reversed", reversedAt: now });
    }),
  );
  await act(() => router.navigate(`/aeps?tab=today&transactionId=${id}`));
  const reversed = await screen.findByRole("dialog", { name: "Transaction status" });
  expect(await within(reversed).findByText("Reversed")).toBeVisible();
  expect(reversed).toHaveTextContent(id);
  expect(checked.every((ref) => ref === id)).toBe(true);
});

it("shows the full mobile while omitting Aadhaar from the receipt and WhatsApp text", async () => {
  await open();
  await fillCustomer("100");
  await pay();
  fireEvent.click(await screen.findByRole("button", { name: "View receipt" }));
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  for (const text of ["Acorn Bank", mobile, "RRN", "RRN-", "₹100.00"])
    expect(receipt).toHaveTextContent(text);
  expect(receipt).not.toHaveTextContent(aadhaar);
  expect(receipt).not.toHaveTextContent("fake-pid-data");
  const openWindow = vi.spyOn(window, "open").mockImplementation(() => null);
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  fireEvent.click(button("Print"));
  expect(print).toHaveBeenCalledOnce();
  fireEvent.click(button("Share on WhatsApp"));
  const message = decodeURIComponent(String(openWindow.mock.calls[0]?.[0]).split("text=")[1] ?? "");
  expect(message).toContain(mobile);
  expect(message).not.toMatch(/Aadhaar|XXXX XXXX 0124/);
  expect(message).not.toContain(aadhaar);
  expect(message).not.toContain("Transaction ID");
}, 15_000);

it("updates a pending result in place from the transaction event stream", async () => {
  let initial: TransactionView;
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, () => {
        const now = new Date().toISOString();
        initial = {
          id: "00000000-0000-4000-8000-000000000101",
          service: "aeps",
          amount: 10_000,
          state: "pending",
          reason: null,
          partnerRef: null,
          createdAt: now,
          updatedAt: now,
          completedAt: null,
          reversedAt: null,
        };
        return HttpResponse.json(initial, { status: 201 });
      }),
      http.get(`${apiUrl}/portal/transactions/v1/transactions/:id`, () =>
        HttpResponse.json(initial),
      ),
    ],
  });
  await fillCustomer("100");
  await pay();
  const pending = await screen.findByRole("dialog", { name: "Cash withdrawal pending" });
  await waitFor(() => expect(FakeEventSource.current).toBeDefined());
  const now = new Date().toISOString();
  initial = {
    ...initial!,
    state: "success",
    updatedAt: now,
    completedAt: now,
    partnerRef: "RRN-101",
  };
  act(() => {
    FakeEventSource.current!.dispatchEvent(
      new MessageEvent("transaction", { data: JSON.stringify(initial) }),
    );
  });
  const success = await screen.findByRole("dialog", { name: "Cash withdrawal successful" });
  expect(success).toBe(pending);
  expect(success).toHaveTextContent("RRN-101");
});

it("shows a final submission error in the result dialog", async () => {
  const message = "The customer could not be verified.";
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, () =>
        HttpResponse.json({ code: "CUSTOMER_REJECTED", detail: message }, { status: 422 }),
      ),
    ],
  });
  await fillCustomer("100");
  await pay();
  expect(await screen.findByRole("dialog", { name: "Cash withdrawal failed" })).toHaveTextContent(
    message,
  );
  expect(within(screen.getByRole("main", { hidden: true })).queryByText(message)).toBeNull();
});

it("toasts a retryable submission error and reuses the transaction key", async () => {
  const keys: (string | null)[] = [];
  const message = "The service is unavailable.";
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        if (keys.length === 1) {
          return HttpResponse.json({ detail: message }, { status: 429 });
        }
      }),
    ],
  });
  await fillCustomer("100");
  await pay();
  const retry = await screen.findByRole("button", { name: "Retry with TPIN" });
  expect(await screen.findAllByText(message)).toHaveLength(2);
  expect(within(screen.getByRole("main")).queryByText(message)).toBeNull();
  fireEvent.click(retry);
  await enterTpin();
  expect(await screen.findByRole("dialog", { name: "Cash withdrawal successful" })).toBeVisible();
  expect(keys).toEqual([keys[0], keys[0]]);
}, 15_000);

it("keeps a timed-out submission in a pending result after the shared retries", async () => {
  let submissions = 0;
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, () => {
        submissions++;
        return HttpResponse.json(
          { code: "REQUEST_IN_PROGRESS" },
          { status: 409, headers: { "Retry-After": "1" } },
        );
      }),
    ],
  });
  await fillCustomer("100");
  await pay();
  for (let i = 0; i < 3; i++) {
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Confirm with TPIN" })).toBeNull();
    });
    await enterTpin();
  }
  const result = await screen.findByRole("dialog", { name: "Cash withdrawal status unknown" });
  expect(submissions).toBe(4);
  expect(result).toHaveTextContent("don't have a transaction ID yet");
  expect(result).toHaveTextContent("Wait for confirmation before handing cash to the customer");
  expect(within(result).getByRole("link", { name: "Check Today" })).toHaveAttribute(
    "href",
    "/aeps?tab=today",
  );
  expect(within(result).queryByRole("button", { name: "View receipt" })).toBeNull();
}, 20_000);

it("returns to the customer step for a field-bound API error", async () => {
  await open({
    overrides: [
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, () =>
        HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            fieldErrors: { "details.customerMobile": "Check the number." },
          },
          { status: 422 },
        ),
      ),
    ],
  });
  await fillCustomer("100");
  await pay();
  await screen.findByRole("heading", { name: "Customer" });
  expect(screen.getByLabelText("Customer mobile number")).toHaveAccessibleDescription(
    "Check the number.",
  );
  expect(screen.getByLabelText("Aadhaar number")).toHaveValue("");
});

it("shows a retry state for bank API failure and sends the error through the store bus", async () => {
  const message = "Bank catalogue backend failed.";
  const event = vi.fn();
  const unsubscribe = subscribeApiErrors(event);
  try {
    await open({
      overrides: [
        http.get(`${apiUrl}/portal/aeps/v1/banks`, () =>
          HttpResponse.json({ detail: message }, { status: 500 }),
        ),
      ],
    });
    expect(await screen.findByText("Banks unavailable")).toBeVisible();
    expect(within(screen.getByRole("main")).getByRole("button", { name: "Retry" })).toBeVisible();
    expect(within(screen.getByRole("main")).queryByText(message)).toBeNull();
    expect(event).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }), expect.anything());
  } finally {
    unsubscribe();
  }
});

it("redirects old history, requests today's IST report and opens an invoice", async () => {
  const queries: URLSearchParams[] = [];
  const router = await open({
    path: "/aeps/history",
    overrides: [
      http.get(`${apiUrl}/portal/reports/v1/reports`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
      }),
    ],
  });
  expect(await screen.findByRole("tab", { name: "Today", selected: true })).toBeVisible();
  expect(router.state.location.search).toBe("?tab=today");
  const row = (await screen.findAllByRole("row", { name: /9999004321/ }))[0]!;
  expect(row).toHaveTextContent("9999004321");
  expect(queries[0]?.get("service")).toBe("aeps");
  expect(queries[0]?.get("from")).toBe(istToday());
  expect(queries[0]?.get("to")).toBe(istToday());
  fireEvent.click(within(row).getByRole("button", { name: "Invoice" }));
  const invoice = await screen.findByRole("article", { name: "Payment receipt" });
  expect(invoice).toHaveTextContent("9999004321");
  fireEvent.click(button("Close"));
  fireEvent.click(await screen.findByRole("tab", { name: "Cash withdrawal" }));
  expect(router.state.location.search).toBe("");
  await act(() => router.navigate(-1));
  expect(await screen.findByRole("tab", { name: "Today", selected: true })).toBeVisible();
});

it("opens first authentication in a dialog and identifies the agent fingerprint", async () => {
  await open({ authenticated: false });
  const dialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  expect(
    within(dialog).getByText("Use your own fingerprint to activate AePS until midnight IST."),
  ).toBeVisible();
  expect(within(dialog).getByRole("group", { name: "Agent fingerprint" })).toBeVisible();
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.getByRole("dialog", { name: "Authenticate for today" })).toBeVisible();
});

it("shows the real server expiry timestamp in the Authenticated until badge", async () => {
  const customExpiry = new Date(Date.now() + 2 * 3600_000).toISOString();
  await open({
    authenticated: true,
    overrides: [
      http.get(`${apiUrl}/portal/aeps/v1/authentication`, () =>
        HttpResponse.json({ authenticated: true, validUntil: customExpiry }),
      ),
    ],
  });
  expect(
    await screen.findByText(`Authenticated until ${formatDateTime(customExpiry)}`),
  ).toBeVisible();
});

it("shows all required field errors on empty submit and focuses the first field", async () => {
  await open({ authenticated: true });
  const aadhaarInput = await screen.findByLabelText("Aadhaar number");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Enter the 12-digit Aadhaar number.")).toBeVisible();
  expect(screen.getByText("Enter the 10-digit customer mobile number.")).toBeVisible();
  expect(screen.getByText("Choose the customer's bank.")).toBeVisible();
  expect(screen.getByText("Consent is required to continue.")).toBeVisible();
  expect(document.activeElement).toBe(aadhaarInput);
});

it(
  "applies bank limits and finishes agent eKYC, customer OTP and separate transaction captures",
  { timeout: 25_000 },
  async () => {
    const order: string[] = [];
    await open({
      useDistinctCaptures: true,
      overrides: [
        http.post(`${apiUrl}/portal/aeps/v1/intents`, async ({ request }) => {
          const body = await request.clone().json();
          expect(body).toEqual({
            kind: "withdrawal",
            iin: "900004",
            customerMobile: mobile,
            amount: 15000,
          });
          order.push("intent");
        }),
        http.post(`${apiUrl}/portal/aeps/v1/intents/:id/proofs`, async ({ request }) => {
          const body = (await request.clone().json()) as ProveAepsIntentApiArg["body"];
          order.push(body.action);
          if (body.action === "ekyc") expect(body.pidData).toContain("capture-1");
        }),
        http.post(`${apiUrl}/portal/transactions/v1/transactions`, async ({ request }) => {
          const body = (await request.clone().json()) as {
            details: { agentCapture: { pidData: string }; pidData: string; intentId: string };
          };
          order.push("submit");
          expect(body.details.agentCapture.pidData).toContain("capture-2");
          expect(body.details.pidData).toContain("capture-3");
          expect(body.details.intentId).toMatch(/^[0-9a-f-]{36}$/);
        }),
      ],
    });
    await fillCustomer("150", aadhaar, "Bluebell Bank");
    fireEvent.click(screen.getByRole("checkbox", { name: /customer has consented/ }));
    fireEvent.click(button("Next"));
    expect(await screen.findByText(/in steps of ₹100.00\./)).toBeVisible();
    expect(document.activeElement).toBe(screen.getByLabelText("Amount (₹)"));
    expect(order).toEqual([]);
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Bank" }));
    fireEvent.click(await screen.findByRole("option", { name: "Dawn Bank" }));
    fireEvent.click(button("Next"));
    expect(await screen.findByText("Agent eKYC fingerprint")).toBeVisible();
    await capture();
    fireEvent.click(await screen.findByRole("button", { name: "Send customer OTP" }));
    await screen.findByLabelText("Customer SMS OTP");
    fill("Customer SMS OTP", "000000");
    fireEvent.click(button("Verify customer OTP"));
    expect(await screen.findByText("The OTP you entered is incorrect.")).toBeVisible();
    fill("Customer SMS OTP", "123456");
    fireEvent.click(button("Verify customer OTP"));
    expect(await screen.findByText("Agent fingerprint for this transaction")).toBeVisible();
    await capture();
    expect(await screen.findByText("Customer fingerprint")).toBeVisible();
    await capture();
    await enterTpin();
    expect(await screen.findByRole("dialog", { name: "Cash withdrawal successful" })).toBeVisible();
    expect(order).toEqual(["intent", "ekyc", "send_otp", "verify_otp", "verify_otp", "submit"]);
  },
);

it.each([
  ["en", "This service is not active on your account. Register to start using it.", "Register"],
  [
    "hi",
    "यह सेवा आपके खाते पर चालू नहीं है। इसका उपयोग शुरू करने के लिए पंजीकरण करें।",
    "पंजीकरण करें",
  ],
] as const)("offers Registration to an unregistered agent in %s", async (language, text, label) => {
  setLanguage(language);
  try {
    await open({
      overrides: [
        http.get(`${apiUrl}/portal/auth/v1/me`, () =>
          HttpResponse.json({
            id: "00000000-0000-4000-8000-000000000001",
            mobile: "9000000001",
            name: "Fictional Agent",
            role: "agent",
            entitlements: [],
            required: [],
            agentCode: "10000001",
            moneyBlockedUntil: null,
          }),
        ),
      ],
    });
    expect(await screen.findByText(text)).toBeVisible();
    const register = screen.getByTestId("aeps-access-unavailable-register");
    expect(register).toHaveTextContent(label);
    expect(register).toHaveAttribute("href", "/registration");
  } finally {
    act(() => setLanguage("en"));
  }
});

it("localizes AePS tabs and unavailable auth state in Hindi", async () => {
  act(() => setLanguage("hi"));
  try {
    await open({
      overrides: [
        http.get(`${apiUrl}/portal/aeps/v1/authentication`, () =>
          HttpResponse.json(
            { code: "SERVICE_UNAVAILABLE", detail: "Unavailable" },
            { status: 503 },
          ),
        ),
      ],
    });
    expect(await screen.findByText("AePS प्रमाणीकरण उपलब्ध नहीं है")).toBeVisible();
    expect(screen.getByRole("button", { name: "फिर कोशिश करें" })).toBeVisible();
    expect(screen.getByText("आधार-आधारित बैंकिंग सेवाएँ प्रदान करें।")).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});

it("explains daily agent authentication beside Next and preserves details across cancel and retry", async () => {
  let failAuth = true;
  let authed = false;
  await open({
    authenticated: false,
    overrides: [
      http.get(`${apiUrl}/portal/aeps/v1/authentication`, () =>
        HttpResponse.json(
          authed
            ? { authenticated: true, validUntil: new Date(Date.now() + 3600_000).toISOString() }
            : { authenticated: false },
        ),
      ),
      http.post(`${apiUrl}/portal/aeps/v1/authenticate`, () => {
        if (failAuth) {
          failAuth = false;
          return HttpResponse.json(
            {
              code: "AGENT_AUTH_FAILED",
              detail: "Fingerprint verification failed.",
            },
            { status: 422 },
          );
        }
        authed = true;
        return HttpResponse.json({
          authenticated: true,
          validUntil: new Date(Date.now() + 3600_000).toISOString(),
        });
      }),
    ],
  });
  const initialDialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  fireEvent.click(within(initialDialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await fillCustomer("1000");
  fireEvent.click(screen.getByRole("checkbox", { name: /customer has consented/ }));
  expect(button("Next")).toBeDisabled();

  const customerForm = screen.getByTestId("aeps-customer-form");
  const localAuth = within(customerForm).getByTestId("aeps-customer-auth-required");
  expect(localAuth).toBeVisible();
  expect(localAuth).toHaveTextContent(/agent fingerprint/i);
  expect(localAuth).toHaveTextContent(/customer fingerprint/i);
  const localAuthBtn = within(localAuth).getByTestId("aeps-customer-authenticate");
  expect(localAuthBtn).toHaveTextContent("Authenticate for today");

  // Start and cancel authentication: details remain intact and Next stays disabled.
  fireEvent.click(localAuthBtn);
  const cancelDialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  fireEvent.click(within(cancelDialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue(mobile);
  expect(screen.getByLabelText("Aadhaar number")).toHaveValue("2345 6789 0124");
  expect(screen.getByLabelText("Amount (₹)")).toHaveValue("1000");
  expect(screen.getByRole("checkbox", { name: /customer has consented/ })).toBeChecked();
  expect(button("Next")).toBeDisabled();

  // Start, fail once, and retry authentication: details remain intact.
  fireEvent.click(screen.getByTestId("aeps-customer-authenticate"));
  const authDialog = await screen.findByRole("dialog", { name: "Authenticate for today" });
  fireEvent.click(within(authDialog).getByTestId("aeps-auth-consent"));
  await capture({ agent: true });
  fireEvent.click(within(authDialog).getByTestId("aeps-auth-submit"));
  expect(await within(authDialog).findByText("Fingerprint verification failed.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Next", hidden: true })).toBeDisabled();

  await capture({ agent: true });
  fireEvent.click(within(authDialog).getByTestId("aeps-auth-submit"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(button("Next")).toBeEnabled());
  expect(screen.queryByTestId("aeps-customer-auth-required")).toBeNull();

  // Entered details are preserved and field validation still runs before advancing.
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue(mobile);
  expect(screen.getByLabelText("Aadhaar number")).toHaveValue("2345 6789 0124");
  expect(screen.getByLabelText("Amount (₹)")).toHaveValue("1000");
  expect(screen.getByRole("checkbox", { name: /customer has consented/ })).toBeChecked();

  fill("Customer mobile number", "123");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Enter the 10-digit customer mobile number.")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Fingerprint" })).toBeNull();

  fill("Customer mobile number", mobile);
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("heading", { name: "Fingerprint" })).toBeVisible();
});

it("shows a Transaction type heading, separates Today from services, and keeps the active service visible across steps", async () => {
  await open();
  expect(await screen.findByTestId("aeps-transaction-type-heading")).toHaveTextContent(
    "Transaction type",
  );
  const serviceTabs = screen.getByTestId("aeps-navigation");
  for (const label of [
    "Cash withdrawal",
    "Cash deposit",
    "Balance enquiry",
    "Mini statement",
    "Aadhaar Pay",
  ]) {
    expect(within(serviceTabs).getByRole("tab", { name: label })).toBeInTheDocument();
  }
  expect(within(serviceTabs).queryByRole("tab", { name: "Today" })).toBeNull();
  const historyTabs = screen.getByTestId("aeps-history-navigation");
  expect(within(historyTabs).getByRole("tab", { name: "Today" })).toBeInTheDocument();

  fireEvent.click(within(serviceTabs).getByRole("tab", { name: "Cash deposit" }));
  expect(within(serviceTabs).getByRole("tab", { name: "Cash deposit" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByTestId("aeps-active-service")).toHaveTextContent("Cash deposit");

  await fillCustomer("1000");
  await fingerprintStep();
  expect(screen.getByTestId("aeps-active-service")).toHaveTextContent("Cash deposit");
});
