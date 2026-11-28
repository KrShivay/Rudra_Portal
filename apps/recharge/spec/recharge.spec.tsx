import { useEffect } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse, type HttpHandler } from "msw";
import { setupServer } from "msw/node";
import { subscribeApiErrors, type TransactionView } from "@rd/api-client";
import { istToday } from "@rd/history";
import { createHandlers, type AuthMockScenario } from "@rd/api-client/mocks";
import {
  ApiStoreProvider,
  ConfigProvider,
  describeApiError,
  isInlineApiError,
  SessionProvider,
  useTransactionEvents,
} from "@rd/platform";
import { ThemeProvider, ToastProvider, useToast } from "@rd/ui";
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
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

function Feedback() {
  useTransactionEvents();
  const { notify } = useToast();
  useEffect(
    () =>
      subscribeApiErrors((error) => {
        if (!isInlineApiError(error)) notify({ message: describeApiError(error).message });
      }),
    [notify],
  );
  return null;
}

async function open(path = "/recharge", handlers: HttpHandler[] = [], scenario?: AuthMockScenario) {
  server.use(...handlers, ...createHandlers(apiUrl, scenario));
  await fetch(apiUrl + "/v1/login", { method: "POST" });
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [path],
    future: { v7_relativeSplatPath: true },
  });
  const view = render(
    <ThemeProvider>
      <ConfigProvider config={config}>
        <ApiStoreProvider>
          <SessionProvider>
            <ToastProvider>
              <Feedback />
              <main>
                <RouterProvider router={router} future={{ v7_startTransition: true }} />
              </main>
            </ToastProvider>
          </SessionProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeProvider>,
  );
  return { ...view, router };
}

const button = (name: string) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByLabelText(name, { exact: false });
const fill = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const next = () => fireEvent.click(button("Next"));

async function mobileDraft(amount?: string) {
  await screen.findByRole("tabpanel");
  expect(field("Mobile number")).toHaveValue("");
  expect(field("Mobile number")).toHaveAttribute("autocomplete", "off");
  fill("Mobile number", "9876543210");
  await waitFor(() => expect(field("Operator")).toHaveValue("EXAMPLE"));
  next();
  await screen.findByRole("heading", { name: "Amount" });
  if (amount !== undefined) fill("Amount (₹)", amount);
}

async function enterTpin(value: string) {
  const dialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  fireEvent.change(within(dialog).getByLabelText("TPIN", { exact: true }), { target: { value } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
}

async function showTpin(amount: string) {
  fireEvent.keyDown(field("Amount (₹)"), { key: "Enter" });
  expect(await screen.findByRole("heading", { name: "Confirm" })).toBeVisible();
  expect(screen.getByText("•••• 3210")).toBeVisible();
  fireEvent.click(button(`Pay ₹${amount}`));
  await screen.findByRole("dialog", { name: "Confirm with TPIN" });
}

it("debounces mobile lookup and keeps an edited operator and circle", async () => {
  const requested = vi.fn();
  await open("/recharge", [
    http.post(apiUrl + "/v1/recharge/lookup", async ({ request }) => {
      expect(new URL(request.url).search).toBe("");
      requested(await request.json());
      return HttpResponse.json({ operatorCode: "EXAMPLE", circleCode: "KA" });
    }),
  ]);
  await screen.findByRole("tabpanel");
  fill("Mobile number", "987654321");
  expect(requested).not.toHaveBeenCalled();
  fill("Mobile number", "9876543210");
  expect(requested).not.toHaveBeenCalled();
  await waitFor(() => expect(field("Operator")).toHaveValue("EXAMPLE"));
  expect(requested).toHaveBeenCalledExactlyOnceWith({ number: "9876543210" });
  expect(field("Circle")).toHaveValue("KA");
  fill("Operator", "FICTIONAL");
  fill("Circle", "DL");
  expect(field("Operator")).toHaveValue("FICTIONAL");
  expect(field("Circle")).toHaveValue("DL");
});

it("filters plans by category and text, then submits the selected ID and amount", async () => {
  const create = vi.fn();
  const date = new Date().toISOString();
  await open("/recharge", [
    http.post(apiUrl + "/v1/transactions", async ({ request }) => {
      create(await request.json(), request.headers.get("Idempotency-Key"));
      return HttpResponse.json(
        {
          id: crypto.randomUUID(),
          service: "recharge",
          amount: 5900,
          state: "failed",
          reason: { code: "PARTNER_DECLINED" },
          partnerRef: null,
          createdAt: date,
          updatedAt: date,
          completedAt: date,
          reversedAt: null,
        },
        { status: 201 },
      );
    }),
  ]);
  await mobileDraft();
  fireEvent.click(button("Browse plans"));
  const plans = within(await screen.findByRole("dialog", { name: "Browse prepaid plans" }));
  const search = plans.getByRole("combobox", { name: "Search plans" });
  expect(search).toHaveValue("");
  expect(search).toHaveAttribute("autocomplete", "off");
  fireEvent.click(await plans.findByRole("tab", { name: "Data" }));
  expect(plans.getByRole("button", { name: "Select ₹59.00 plan" })).toBeVisible();
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: "3 GB" } });
  expect(plans.queryByRole("option", { name: /1 GB of data/ })).toBeNull();
  fireEvent.click(await plans.findByRole("option", { name: /₹59\.00.*3 GB/ }));
  expect(screen.queryByRole("dialog", { name: "Browse prepaid plans" })).toBeNull();
  expect(field("Amount (₹)")).toHaveValue("59.00");
  expect(screen.getByText(/Available to spend/)).toBeVisible();
  expect(screen.getByText("Fifty-nine rupees")).toBeVisible();
  expect(screen.getByText("After this payment")).toBeVisible();
  expect(field("Amount (₹)")).toHaveAttribute("autocomplete", "off");
  await showTpin("59.00");
  expect(create).not.toHaveBeenCalled();
  await enterTpin("135790");
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith(
      {
        service: "recharge",
        amount: 5900,
        details: {
          kind: "prepaid",
          number: "9876543210",
          operatorCode: "EXAMPLE",
          circleCode: "KA",
          planId: "EXAMPLE_KA_5",
        },
        tpin: "135790",
      },
      expect.stringMatching(/^[\da-f-]{36}$/),
    ),
  );
});

it("validates the active step and each recharge kind", async () => {
  await open();
  await screen.findByRole("tabpanel");
  await waitFor(() => expect(button("Next")).toBeEnabled());
  next();
  expect(await screen.findByText("Choose a circle.")).toBeVisible();
  expect(screen.getByText("Choose an operator.")).toBeVisible();
  expect(screen.queryByText(/Enter an amount/)).toBeNull();
  expect(screen.getByText(/Enter a 10-digit mobile number/)).toBeVisible();
  fireEvent.click(button("Postpaid"));
  await waitFor(() => expect(button("Next")).toBeEnabled());
  next();
  expect(await screen.findByText(/Enter a 10-digit mobile number/)).toBeVisible();
  expect(screen.queryByText("Choose a circle.")).toBeNull();
  fireEvent.click(button("DTH"));
  await waitFor(() => expect(button("Next")).toBeEnabled());
  fill("Subscriber ID", "AB1");
  next();
  expect(
    await screen.findByText(/Enter a subscriber ID with 6–16 letters or digits/),
  ).toBeVisible();
  expect(screen.queryByLabelText("Mobile number")).toBeNull();
  expect(screen.queryByLabelText("Circle")).toBeNull();
  fireEvent.click(button("Prepaid"));
  await mobileDraft();
  expect(screen.queryByLabelText("Mobile number")).toBeNull();
  next();
  expect(await screen.findByText(/Enter an amount/)).toBeVisible();
  fireEvent.keyDown(field("Amount (₹)"), { key: "Escape" });
  expect(await screen.findByLabelText("Mobile number", { exact: false })).toHaveValue("9876543210");
});

it("handles incorrect TPIN, shows success, and prints a receipt with the full number", async () => {
  await open();
  await mobileDraft("125.00");
  await showTpin("125.00");
  await enterTpin("000001");
  expect(await screen.findByText(/Incorrect TPIN.*2 attempts left/)).toBeVisible();
  await enterTpin("135790");
  expect(await screen.findByRole("dialog", { name: "Recharge successful" })).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "View receipt" }));
  const receipt = await screen.findByRole("article", { name: "Recharge receipt" });
  expect(await screen.findByRole("dialog", { name: "Receipt" })).toBeVisible();
  expect(within(receipt).getByText("9876543210")).toBeVisible();
  expect(within(receipt).getByText("Example Wireless")).toBeVisible();
  expect(within(receipt).getByText("Karnataka")).toBeVisible();
  expect(within(receipt).getByText(/IST$/)).toBeVisible();
  expect(within(receipt).getByText(/^DEMO-/)).toBeVisible();
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  fireEvent.click(button("Print"));
  expect(print).toHaveBeenCalledOnce();
});

it("updates the open pending dialog from a transaction event", async () => {
  const stream = new EventTarget();
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener = stream.addEventListener.bind(stream);
      close() {}
    },
  );
  const id = crypto.randomUUID();
  const date = new Date().toISOString();
  const pending: TransactionView = {
    id,
    service: "recharge",
    amount: 12511,
    state: "pending",
    reason: null,
    partnerRef: null,
    createdAt: date,
    updatedAt: date,
    completedAt: null,
    reversedAt: null,
  };
  const load = vi.fn();
  await open("/recharge", [
    http.post(apiUrl + "/v1/transactions", () => HttpResponse.json(pending, { status: 201 })),
    http.get(apiUrl + `/v1/transactions/${id}`, () => {
      load();
      return HttpResponse.json(pending);
    }),
  ]);
  await mobileDraft("125.11");
  await showTpin("125.11");
  await enterTpin("135790");
  const dialog = await screen.findByRole("dialog", { name: "Recharge pending" });
  expect(within(dialog).queryByRole("button", { name: "View receipt" })).toBeNull();
  await waitFor(() => expect(load).toHaveBeenCalledOnce());
  await act(() => {
    stream.dispatchEvent(
      new MessageEvent("transaction", {
        data: JSON.stringify({
          ...pending,
          state: "success",
          partnerRef: "OP-123",
          completedAt: date,
        }),
      }),
    );
  });
  expect(await screen.findByRole("dialog", { name: "Recharge successful" })).toBe(dialog);
  expect(within(dialog).getByText("OP-123")).toBeVisible();
});

it("shows an operator decline and can close it or start a new transaction", async () => {
  await open();
  await mobileDraft("125.13");
  await showTpin("125.13");
  await enterTpin("135790");
  const dialog = await screen.findByRole("dialog", { name: "Recharge failed" });
  expect(within(dialog).getByText("The operator declined the recharge.")).toBeVisible();
  expect(within(dialog).queryByRole("button", { name: "View receipt" })).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(await screen.findByRole("heading", { name: "Confirm" })).toBeVisible();
  expect(within(screen.getByRole("main")).queryByText("Recharge failed")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "New transaction" }));
  expect(field("Mobile number")).toHaveValue("");
});

it("blocks direct navigation for an agent without the recharge entitlement", async () => {
  await open("/recharge", [], "recharge-not-enabled");
  expect(await screen.findByText("Recharge is unavailable for this account.")).toBeVisible();
  expect(screen.queryByRole("tabpanel")).toBeNull();
});

it("redirects history, requests today's IST report and opens an invoice", async () => {
  const id = "41c442ec-2edf-410b-ac16-2f9b56f1af12";
  const createdAt = new Date().toISOString();
  const item = {
    id,
    service: "recharge",
    amount: 12500,
    state: "success",
    kind: "prepaid",
    operator: "Example Wireless",
    number: "9876543210",
    reference: "OP-9",
    createdAt,
  };
  const requested = vi.fn();
  const { router } = await open("/recharge/history", [
    http.get(apiUrl + "/v1/reports", ({ request }) => {
      requested(Object.fromEntries(new URL(request.url).searchParams));
      return HttpResponse.json({ items: [item], nextCursor: null });
    }),
    http.get(apiUrl + `/v1/transactions/${id}`, () =>
      HttpResponse.json({
        ...item,
        receipt: {
          kind: "prepaid",
          operatorName: "Example Wireless",
          circleName: "Karnataka",
          number: item.number,
          amount: item.amount,
          operatorRef: item.reference,
          completedAt: createdAt,
        },
      }),
    ),
  ]);
  const invoice = await screen.findByRole("button", { name: "Invoice" });
  expect(router.state.location).toMatchObject({ pathname: "/recharge", search: "?tab=today" });
  expect(requested).toHaveBeenCalledWith(
    expect.objectContaining({
      from: istToday(),
      to: istToday(),
      service: "recharge",
    }),
  );
  const row = screen.getByRole("row", { name: /Example Wireless/ });
  expect(within(row).getByText(item.number)).toBeVisible();
  fireEvent.click(invoice);
  const receipt = await screen.findByRole("article", { name: "Recharge receipt" });
  expect(within(receipt).getByText(item.reference)).toBeVisible();
  const opened = vi.spyOn(window, "open").mockImplementation(() => null);
  const dialog = screen.getByRole("dialog", { name: "Receipt" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Share on WhatsApp" }));
  const text = decodeURIComponent(String(opened.mock.calls[0][0]).split("?text=")[1]);
  expect(text).toContain(item.number);
  expect(text).toContain(item.reference);
  expect(text).not.toContain(id);

  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await screen.findByRole("tab", { name: "Recharge" });
  tab("Recharge");
  await waitFor(() => expect(router.state.location.search).toBe(""));
  await act(async () => {
    await router.navigate(-1);
  });
  expect(await screen.findByRole("tab", { name: "Today", selected: true })).toBeVisible();
});

it("uses the store error bus for a failed catalogue and retries without an inline API error", async () => {
  const errors = vi.fn();
  const unsubscribe = subscribeApiErrors(errors);
  let attempts = 0;
  try {
    await open("/recharge", [
      http.get(apiUrl + "/v1/recharge/operators", () => {
        if (++attempts === 1)
          return HttpResponse.json({ detail: "Catalogue connection lost" }, { status: 500 });
        return HttpResponse.json({ items: [{ code: "EXAMPLE", name: "Example Wireless" }] });
      }),
    ]);
    const main = within(screen.getByRole("main"));
    expect(await main.findByText("Recharge options unavailable")).toBeVisible();
    expect(main.queryByText("Catalogue connection lost")).toBeNull();
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }), {
      endpointName: "listRechargeOperators",
    });
    expect(
      screen
        .getAllByText("Catalogue connection lost")
        .some((node) => node.closest(".MuiSnackbar-root")),
    ).toBe(true);
    fireEvent.click(main.getByRole("button", { name: "Retry" }));
    expect(await main.findByRole("option", { name: "Example Wireless" })).toBeVisible();
  } finally {
    unsubscribe();
  }
});

it("toasts a retryable payment error once and retries with the same key", async () => {
  const keys: Array<string | null> = [];
  await open("/recharge", [
    http.post(apiUrl + "/v1/transactions", ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      return HttpResponse.json(
        keys.length === 1
          ? { detail: "Payment connection lost" }
          : { detail: "Payment limit reached" },
        { status: keys.length === 1 ? 500 : 409 },
      );
    }),
  ]);
  await mobileDraft("125.00");
  await showTpin("125.00");
  await enterTpin("135790");
  const main = within(await screen.findByRole("main"));
  expect(await main.findByRole("heading", { name: "Confirm" })).toBeVisible();
  expect(main.queryByText("Payment connection lost")).toBeNull();
  expect(
    await screen.findByText("Payment connection lost", {
      selector: ".MuiSnackbar-root .MuiAlert-message",
    }),
  ).toBeVisible();
  fireEvent.click(button("Pay ₹125.00"));
  await enterTpin("135790");
  const failed = within(await screen.findByRole("dialog", { name: "Recharge failed" }));
  expect(failed.getByText("Payment limit reached")).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
});

it("returns to the amount field for a server validation error", async () => {
  await open("/recharge", [
    http.post(apiUrl + "/v1/transactions", () =>
      HttpResponse.json(
        {
          code: "AMOUNT_NOT_ALLOWED",
          detail: "Recharge amount is unavailable",
          fieldErrors: { amount: "Choose another amount." },
        },
        { status: 422 },
      ),
    ),
  ]);
  await mobileDraft("125.00");
  await showTpin("125.00");
  await enterTpin("135790");
  expect(await screen.findByRole("heading", { name: "Amount" })).toBeVisible();
  expect(field("Amount (₹)")).toHaveAccessibleDescription("Choose another amount.");
  expect(screen.queryByText("Recharge amount is unavailable")).toBeNull();
  expect(screen.queryByRole("dialog", { name: "Recharge failed" })).toBeNull();
});

it("shows pending after the shared retry limit when the transaction is still processing", async () => {
  const requested = vi.fn();
  await open("/recharge", [
    http.post(apiUrl + "/v1/transactions", ({ request }) => {
      requested(request.headers.get("Idempotency-Key"));
      return HttpResponse.json(
        { code: "REQUEST_IN_PROGRESS" },
        { status: 409, headers: { "Retry-After": "0" } },
      );
    }),
  ]);
  await mobileDraft("125.00");
  await showTpin("125.00");
  for (let attempt = 0; attempt < 4; attempt++) {
    await waitFor(() =>
      expect(screen.getByLabelText("TPIN", { exact: true })).not.toHaveAttribute("readonly"),
    );
    await enterTpin("135790");
    await waitFor(() => expect(requested).toHaveBeenCalledTimes(attempt + 1));
  }
  const dialog = await screen.findByRole("dialog", { name: "Recharge pending" });
  expect(within(dialog).getByText("The payment status is still unknown.")).toBeVisible();
  expect(requested.mock.calls.map(([key]) => key)).toEqual(
    Array(4).fill(requested.mock.calls[0][0]),
  );
});

it("shows the detected operator and circle in the service overview", async () => {
  await open("/recharge", [
    http.post(apiUrl + "/v1/recharge/lookup", () =>
      HttpResponse.json({ operatorCode: "EXAMPLE", circleCode: "KA" }),
    ),
  ]);
  await screen.findByRole("tabpanel");
  const panel = within(await screen.findByRole("region", { name: "Service overview" }));
  expect(panel.queryByText("Operator")).toBeNull();
  fill("Mobile number", "9876543210");
  expect(await panel.findByText("Operator")).toBeVisible();
  expect(panel.getByText("Circle")).toBeVisible();
  expect(panel.queryByText("Wallet balance")).toBeNull();
});

it("shows unknown-status guidance on an unresolved network submission and clears it on retry", async () => {
  const keys: Array<string | null> = [];
  let attempt = 0;
  const date = new Date().toISOString();
  await open("/recharge", [
    http.post(apiUrl + "/v1/transactions", ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      attempt++;
      if (attempt === 1) return HttpResponse.error();
      return HttpResponse.json(
        {
          id: crypto.randomUUID(),
          service: "recharge",
          amount: 12500,
          state: "success",
          reason: null,
          partnerRef: "OP-456",
          createdAt: date,
          updatedAt: date,
          completedAt: date,
          reversedAt: null,
        },
        { status: 201 },
      );
    }),
  ]);
  await mobileDraft("125.00");
  await showTpin("125.00");
  await enterTpin("135790");

  const main = within(await screen.findByRole("main"));
  expect(
    await main.findByText(/status is unknown.*Do not pay again.*Today or Reports/i),
  ).toBeVisible();
  expect(main.queryByRole("button", { name: "New transaction" })).toBeNull();

  fireEvent.click(button("Pay ₹125.00"));
  await enterTpin("135790");
  expect(await screen.findByRole("dialog", { name: "Recharge successful" })).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
  expect(main.queryByText(/status is unknown/i)).toBeNull();
});

it("surfaces a polling failure notice in Recharge pending and recovers via Check status", async () => {
  const id = crypto.randomUUID();
  const date = new Date().toISOString();
  const pending: TransactionView = {
    id,
    service: "recharge",
    amount: 12511,
    state: "pending",
    reason: null,
    partnerRef: null,
    createdAt: date,
    updatedAt: date,
    completedAt: null,
    reversedAt: null,
  };
  let statusCalls = 0;
  await open("/recharge", [
    http.post(apiUrl + "/v1/transactions", () => HttpResponse.json(pending, { status: 201 })),
    http.get(apiUrl + `/v1/transactions/${id}`, () => {
      statusCalls++;
      if (statusCalls === 1) return HttpResponse.error();
      if (statusCalls === 2) return HttpResponse.json(pending);
      return HttpResponse.json({
        ...pending,
        state: "success",
        partnerRef: "OP-789",
        completedAt: date,
      });
    }),
  ]);
  await mobileDraft("125.11");
  await showTpin("125.11");
  await enterTpin("135790");

  const dialog = await screen.findByRole("dialog", { name: "Recharge pending" });
  expect(
    await within(dialog).findByText("Couldn't get the latest status. Check again before retrying."),
  ).toBeVisible();
  const checkButton = within(dialog).getByRole("button", { name: "Check status" });
  fireEvent.click(checkButton);
  await waitFor(() =>
    expect(
      within(dialog).queryByText("Couldn't get the latest status. Check again before retrying."),
    ).toBeNull(),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  expect(await screen.findByRole("dialog", { name: "Recharge successful" })).toBe(dialog);
  expect(within(dialog).getByText("OP-789")).toBeVisible();
});
