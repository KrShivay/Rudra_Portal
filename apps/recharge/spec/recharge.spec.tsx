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
  server.use(
    ...handlers,
    http.get(apiUrl + "/portal/recharge/v1/suggestions", () => HttpResponse.json({ popular: [] })),
    ...createHandlers(apiUrl, scenario),
  );
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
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

async function mobileDraft(selectPlanAmount?: string) {
  await screen.findByRole("tabpanel");
  expect(field("Mobile number")).toHaveValue("");
  expect(field("Mobile number")).toHaveAttribute("autocomplete", "off");
  fill("Mobile number", "9876543210");
  await waitFor(() => expect(field("Operator")).toHaveValue("EXAMPLE"));
  next();
  await screen.findByRole("heading", { name: "Amount" });
  if (selectPlanAmount !== undefined) {
    fireEvent.click(button("Browse plans"));
    const dialog = await screen.findByRole("dialog", { name: "Browse prepaid plans" });
    fireEvent.click(
      await within(dialog).findByRole("button", { name: `Select ₹${selectPlanAmount} plan` }),
    );
  }
}

async function postpaidDraft(amount: string) {
  await screen.findByRole("tabpanel");
  tab("Postpaid");
  fill("Mobile number", "9876543210");
  await waitFor(() => expect(field("Operator")).toHaveValue("EXAMPLE"));
  next();
  await screen.findByRole("heading", { name: "Amount" });
  fill("Amount (₹)", amount);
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
    http.post(apiUrl + "/portal/recharge/v1/lookup", async ({ request }) => {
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
    http.post(apiUrl + "/portal/transactions/v1/transactions", async ({ request }) => {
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
  expect(plans.queryByText(/1 GB of data/)).toBeNull();
  expect(plans.getByRole("button", { name: "Select ₹59.00 plan" })).toBeVisible();
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Browse prepaid plans" }), {
    key: "Escape",
  });
  expect(screen.getByRole("dialog", { name: "Browse prepaid plans" })).toBeVisible();
  fireEvent.click(await plans.findByRole("option", { name: /₹59\.00.*3 GB/ }));
  expect(screen.queryByRole("dialog", { name: "Browse prepaid plans" })).toBeNull();
  expect(field("Amount (₹)")).toHaveValue("59.00");
  expect(screen.getByText(/Available to spend/)).toBeVisible();
  expect(screen.getByText("Fifty-nine rupees")).toBeVisible();
  expect(screen.queryByText("After this payment")).toBeNull();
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
  expect(screen.getByRole("tablist", { name: "Recharge type" })).toBeVisible();
  tab("Postpaid");
  await waitFor(() => expect(button("Next")).toBeEnabled());
  next();
  expect(await screen.findByText(/Enter a 10-digit mobile number/)).toBeVisible();
  expect(screen.queryByText("Choose a circle.")).toBeNull();
  tab("DTH");
  await waitFor(() => expect(button("Next")).toBeEnabled());
  fill("Subscriber ID", "AB1");
  next();
  expect(
    await screen.findByText(/Enter a subscriber ID with 6–16 letters or digits/),
  ).toBeVisible();
  expect(screen.queryByLabelText("Mobile number")).toBeNull();
  expect(screen.queryByLabelText("Circle")).toBeNull();
  tab("OTT");
  fireEvent.click(await screen.findByTestId("recharge-switch-confirm"));
  await waitFor(() => expect(button("Next")).toBeEnabled());
  next();
  expect(await screen.findByText(/Enter a 10-digit mobile number/)).toBeVisible();
  expect(screen.getByText("Enter an email address.")).toBeVisible();
  tab("Prepaid");
  await mobileDraft();
  expect(field("Amount (₹)")).toBeDisabled();
  expect(screen.queryByLabelText("Mobile number")).toBeNull();
  next();
  expect(await screen.findByText("Choose a plan.")).toBeVisible();
  fireEvent.keyDown(field("Amount (₹)"), { key: "Escape" });
  expect(await screen.findByLabelText("Mobile number", { exact: false })).toHaveValue("9876543210");
});

it("handles incorrect TPIN, shows success, and prints a receipt with the full number", async () => {
  await open();
  await mobileDraft("209.00");
  await showTpin("209.00");
  await enterTpin("000001");
  expect(await screen.findByText(/Incorrect TPIN.*2 attempts left/)).toBeVisible();
  await enterTpin("135790");
  expect(await screen.findByRole("dialog", { name: "Recharge successful" })).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "View receipt" }));
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  expect(await screen.findByRole("dialog", { name: "Payment receipt" })).toBeVisible();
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
    http.post(apiUrl + "/portal/transactions/v1/transactions", () =>
      HttpResponse.json(pending, { status: 201 }),
    ),
    http.get(apiUrl + `/portal/transactions/v1/transactions/${id}`, () => {
      load();
      return HttpResponse.json(pending);
    }),
  ]);
  await postpaidDraft("125.11");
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
  await postpaidDraft("125.13");
  await showTpin("125.13");
  await enterTpin("135790");
  const dialog = await screen.findByRole("dialog", { name: "Recharge failed" });
  expect(
    within(dialog).getByText("The partner bank or operator declined this request.", {
      exact: false,
    }),
  ).toBeVisible();
  expect(within(dialog).getByText(/^Ref 10000001/)).toBeVisible();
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
    http.get(apiUrl + "/portal/reports/v1/reports", ({ request }) => {
      requested(Object.fromEntries(new URL(request.url).searchParams));
      return HttpResponse.json({ items: [item], nextCursor: null });
    }),
    http.get(apiUrl + `/portal/transactions/v1/transactions/${id}`, () =>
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
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  expect(within(receipt).getByText(item.reference)).toBeVisible();
  const opened = vi.spyOn(window, "open").mockImplementation(() => null);
  const dialog = screen.getByRole("dialog", { name: "Payment receipt" });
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
      http.get(apiUrl + "/portal/recharge/v1/operators", () => {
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
    http.post(apiUrl + "/portal/transactions/v1/transactions", ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      return HttpResponse.json(
        keys.length === 1
          ? { detail: "Payment connection lost" }
          : { detail: "Payment limit reached" },
        { status: keys.length === 1 ? 429 : 409 },
      );
    }),
  ]);
  await mobileDraft("209.00");
  await showTpin("209.00");
  await enterTpin("135790");
  const main = within(await screen.findByRole("main"));
  expect(await main.findByRole("heading", { name: "Confirm" })).toBeVisible();
  expect(main.queryByText("Payment connection lost")).toBeNull();
  expect(
    await screen.findByText("Payment connection lost", {
      selector: ".MuiSnackbar-root .MuiAlert-message",
    }),
  ).toBeVisible();
  fireEvent.click(button("Pay ₹209.00"));
  await enterTpin("135790");
  const failed = within(await screen.findByRole("dialog", { name: "Recharge failed" }));
  expect(failed.getByText("Payment limit reached")).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
});

it("returns to the amount field for a server validation error", async () => {
  await open("/recharge", [
    http.post(apiUrl + "/portal/transactions/v1/transactions", () =>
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
  await mobileDraft("209.00");
  await showTpin("209.00");
  await enterTpin("135790");
  expect(await screen.findByRole("heading", { name: "Amount" })).toBeVisible();
  expect(field("Amount (₹)")).toHaveAccessibleDescription("Choose another amount.");
  expect(screen.queryByText("Recharge amount is unavailable")).toBeNull();
  expect(screen.queryByRole("dialog", { name: "Recharge failed" })).toBeNull();
});

it("shows pending after the shared retry limit when the transaction is still processing", async () => {
  const requested = vi.fn();
  await open("/recharge", [
    http.post(apiUrl + "/portal/transactions/v1/transactions", ({ request }) => {
      requested(request.headers.get("Idempotency-Key"));
      return HttpResponse.json(
        { code: "REQUEST_IN_PROGRESS" },
        { status: 409, headers: { "Retry-After": "0" } },
      );
    }),
  ]);
  await mobileDraft("209.00");
  await showTpin("209.00");
  for (let attempt = 0; attempt < 4; attempt++) {
    await waitFor(() =>
      expect(screen.getByLabelText("TPIN", { exact: true })).not.toHaveAttribute("readonly"),
    );
    await enterTpin("135790");
    await waitFor(() => expect(requested).toHaveBeenCalledTimes(attempt + 1));
  }
  const dialog = await screen.findByRole("dialog", { name: "Recharge pending" });
  expect(
    within(dialog).getByText("The payment may have gone through. Check Today before trying again."),
  ).toBeVisible();
  expect(within(dialog).queryByText("Collected from customer")).toBeNull();
  expect(within(dialog).queryByText("Collect from customer")).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "New transaction" })).toBeNull();
  fireEvent.keyDown(dialog, { key: "n" });
  expect(requested).toHaveBeenCalledTimes(4);
  expect(requested.mock.calls.map(([key]) => key)).toEqual(
    Array(4).fill(requested.mock.calls[0][0]),
  );
});

it("shows View reports beside the form heading with no empty service overview", async () => {
  await open("/recharge", [
    http.post(apiUrl + "/portal/recharge/v1/lookup", () =>
      HttpResponse.json({ operatorCode: "EXAMPLE", circleCode: "KA" }),
    ),
  ]);
  await screen.findByRole("tabpanel");
  expect(screen.queryByRole("region", { name: "Service overview" })).toBeNull();
  expect(screen.getByTestId("recharge-overview-reports")).toHaveAttribute(
    "href",
    "/reports?service=recharge",
  );
  fill("Mobile number", "9876543210");
  await waitFor(() => expect(field("Operator")).toHaveValue("EXAMPLE"));
  expect(field("Circle")).toHaveValue("KA");
});

it("shows unknown-status guidance on an unresolved network submission and clears it on retry", async () => {
  const keys: Array<string | null> = [];
  let attempt = 0;
  const date = new Date().toISOString();
  await open("/recharge", [
    http.post(apiUrl + "/portal/transactions/v1/transactions", ({ request }) => {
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
  await mobileDraft("209.00");
  await showTpin("209.00");
  await enterTpin("135790");

  const main = within(await screen.findByRole("main"));
  expect(
    await main.findByText(/status is unknown.*Do not pay again.*Today or Reports/i),
  ).toBeVisible();
  expect(document.querySelector(".MuiSnackbar-root .MuiAlert-message")).toBeNull();
  expect(main.queryByRole("button", { name: "New transaction" })).toBeNull();

  fireEvent.click(button("Pay ₹209.00"));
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
    http.post(apiUrl + "/portal/transactions/v1/transactions", () =>
      HttpResponse.json(pending, { status: 201 }),
    ),
    http.get(apiUrl + `/portal/transactions/v1/transactions/${id}`, () => {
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
  await postpaidDraft("125.11");
  await showTpin("125.11");
  await enterTpin("135790");

  const dialog = await screen.findByRole("dialog", { name: "Recharge pending" });
  expect(
    await within(dialog).findByText(
      "Couldn't get the latest status. The payment may have gone through — check Today before trying again.",
    ),
  ).toBeVisible();
  const checkButton = within(dialog).getByRole("button", { name: "Check status" });
  fireEvent.click(checkButton);
  await waitFor(() =>
    expect(
      within(dialog).queryByText(
        "Couldn't get the latest status. The payment may have gone through — check Today before trying again.",
      ),
    ).toBeNull(),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  expect(await screen.findByRole("dialog", { name: "Recharge successful" })).toBe(dialog);
  expect(within(dialog).getByText("OP-789")).toBeVisible();
});

it("shows suggestions, pre-selects the matching plan once, and keeps breakdown on Confirm only", async () => {
  await open("/recharge", [
    http.get(apiUrl + "/portal/recharge/v1/suggestions", () =>
      HttpResponse.json({
        last: {
          amount: 5900,
          operatorCode: "EXAMPLE",
          circleCode: "KA",
          at: "2026-12-10T10:00:00.000Z",
        },
        popular: [
          { amount: 20900, count: 3 },
          { amount: 5900, count: 2 },
        ],
      }),
    ),
  ]);
  await mobileDraft();
  // O2: duplicate right-pane "Recharge details" is removed.
  expect(screen.queryByText("Recharge details")).toBeNull();
  // O5: breakdown is not shown on Amount step.
  expect(screen.queryByText("Collect from customer")).toBeNull();
  // O3: last recharge text and popular chips are visible, and matching ₹59.00 plan is pre-selected.
  expect(await screen.findByText(/Last recharge ₹59\.00 on 10 Dec 2026/)).toBeVisible();
  await waitFor(() => expect(field("Amount (₹)")).toHaveValue("59.00"));
  expect(screen.getByText(/3 GB of data/)).toBeVisible();
  // User can override with a popular chip.
  fireEvent.click(button("₹209.00"));
  await waitFor(() => expect(field("Amount (₹)")).toHaveValue("209.00"));
  // Breakdown appears once on Confirm.
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("heading", { name: "Confirm" })).toBeVisible();
  expect(screen.getByText("Collect from customer")).toBeVisible();
});

it("shows all required field errors on empty submit, focuses first field, and maps server fieldErrors", async () => {
  await open("/recharge", [
    http.post(apiUrl + "/portal/transactions/v1/transactions", () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { "details.number": "Number is temporarily barred" },
        },
        { status: 422 },
      ),
    ),
  ]);
  const numberInput = await screen.findByLabelText(/Mobile number/);
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Enter a 10-digit mobile number.")).toBeVisible();
  expect(screen.getByText("Choose an operator.")).toBeVisible();
  expect(screen.getByText("Choose a circle.")).toBeVisible();
  expect(document.activeElement).toBe(numberInput);

  await mobileDraft("209.00");
  await showTpin("209.00");
  await enterTpin("135790");
  expect(await screen.findByText("Number is temporarily barred")).toBeVisible();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/Mobile number/)));
});

it("completes an OTT subscription recharge with plans and email", async () => {
  const submit = vi.fn();
  await open("/recharge", [
    http.post(apiUrl + "/portal/transactions/v1/transactions", async ({ request }) => {
      submit(await request.json());
      const now = new Date().toISOString();
      return HttpResponse.json(
        {
          id: crypto.randomUUID(),
          service: "recharge",
          amount: 14900,
          state: "success",
          reason: null,
          partnerRef: "OTT-123",
          createdAt: now,
          updatedAt: now,
          completedAt: now,
          reversedAt: null,
        },
        { status: 201 },
      );
    }),
  ]);
  await screen.findByRole("tabpanel");
  tab("OTT");
  fill("Mobile number", "9876543210");
  await waitFor(() => expect(field("Operator")).toBeEnabled());
  fill("Operator", "STREAM_PLUS");
  fill("Email", "viewer@example.com");
  next();
  await screen.findByRole("heading", { name: "Amount" });
  expect(field("Amount (₹)")).toBeDisabled();
  fireEvent.click(button("Browse plans"));
  const dialog = await screen.findByRole("dialog", { name: "Browse OTT plans" });
  fireEvent.click(await within(dialog).findByRole("button", { name: "Select ₹149.00 plan" }));
  await showTpin("149.00");
  await enterTpin("135790");
  expect(await screen.findByRole("dialog", { name: "Recharge successful" })).toBeVisible();
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({
      service: "recharge",
      amount: 14900,
      details: {
        kind: "ott",
        operatorCode: "STREAM_PLUS",
        number: "9876543210",
        email: "viewer@example.com",
        planId: "STREAM_PLUS_OTT_1",
      },
    }),
  );
});

it("fetches DTH subscriber info and enforces operator amount bounds", async () => {
  await open();
  await screen.findByRole("tabpanel");
  tab("DTH");
  fill("Subscriber ID", "VC123456");
  await waitFor(() => expect(field("Operator")).toBeEnabled());
  fill("Operator", "SAMPLE_TV");
  fireEvent.click(button("Check subscriber info"));
  expect(await screen.findByText("Asha Rao")).toBeVisible();
  expect(screen.getByText(/Family HD Pack/)).toBeVisible();
  next();
  await screen.findByRole("heading", { name: "Amount" });
  fill("Amount (₹)", "100.00");
  next();
  expect(await screen.findByText(/Enter an amount within the allowed range/)).toBeVisible();
});

it("keeps pending context across close/reopen, blocks N reset, and restores actions on final result", async () => {
  const id = crypto.randomUUID();
  const date = new Date().toISOString();
  const pending: TransactionView = {
    id,
    service: "recharge",
    amount: 20900,
    state: "pending",
    reason: null,
    partnerRef: null,
    createdAt: date,
    updatedAt: date,
    completedAt: null,
    reversedAt: null,
  };
  let statusCalls = 0;
  const submit = vi.fn();
  await open("/recharge", [
    http.post(apiUrl + "/portal/transactions/v1/transactions", () => {
      submit();
      return HttpResponse.json(pending, { status: 201 });
    }),
    http.get(apiUrl + `/portal/transactions/v1/transactions/${id}`, () => {
      statusCalls++;
      if (statusCalls === 1) return HttpResponse.json(pending);
      return HttpResponse.json({
        ...pending,
        state: "success",
        partnerRef: "OP-FINAL",
        completedAt: date,
      });
    }),
  ]);
  await mobileDraft("209.00");
  await showTpin("209.00");
  await enterTpin("135790");

  const dialog = await screen.findByRole("dialog", { name: "Recharge pending" });
  expect(dialog).toHaveTextContent("₹209.00");
  expect(within(dialog).queryByText("Collected from customer")).toBeNull();
  expect(within(dialog).queryByText("Collect from customer")).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "New transaction" })).toBeNull();
  const checkBtn = within(dialog).getByRole("button", { name: "Check status" });
  expect(checkBtn.className).toContain("MuiButton-contained");
  expect(within(dialog).getByRole("button", { name: "Print" })).toBeVisible();

  fireEvent.keyDown(dialog, { key: "n" });
  expect(screen.getByRole("dialog", { name: "Recharge pending" })).toBeVisible();
  expect(submit).toHaveBeenCalledTimes(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Recharge pending" })).toBeNull(),
  );
  expect(screen.queryByRole("button", { name: "New transaction" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "View result" }));
  const reopened = await screen.findByRole("dialog", { name: "Recharge pending" });
  expect(within(reopened).getByText(id)).toBeVisible();

  fireEvent.click(within(reopened).getByRole("button", { name: "Check status" }));
  const finalDialog = await screen.findByRole("dialog", { name: "Recharge successful" });
  expect(within(finalDialog).getByText("Collected from customer")).toBeVisible();
  expect(within(finalDialog).getByRole("button", { name: "New transaction" })).toBeVisible();
  expect(submit).toHaveBeenCalledTimes(1);

  fireEvent.keyDown(finalDialog, { key: "n" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Recharge successful" })).toBeNull(),
  );
  expect(await screen.findByRole("heading", { name: "Number" })).toBeVisible();
});

it("hides collection row on failed Recharge receipt while keeping amount and message", async () => {
  const date = new Date().toISOString();
  await open("/recharge", [
    http.post(apiUrl + "/portal/transactions/v1/transactions", () =>
      HttpResponse.json(
        {
          id: crypto.randomUUID(),
          service: "recharge",
          amount: 20900,
          state: "failed",
          reason: "OPERATOR_DOWN",
          message: "Operator temporarily unavailable.",
          partnerRef: null,
          createdAt: date,
          updatedAt: date,
          completedAt: date,
          reversedAt: null,
        },
        { status: 201 },
      ),
    ),
  ]);
  await mobileDraft("209.00");
  await showTpin("209.00");
  await enterTpin("135790");

  const dialog = await screen.findByRole("dialog", { name: "Recharge failed" });
  expect(dialog).toHaveTextContent("₹209.00");
  expect(within(dialog).getByText("Operator temporarily unavailable.")).toBeVisible();
  expect(within(dialog).queryByText("Collected from customer")).toBeNull();
  expect(within(dialog).queryByText("Collect from customer")).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "Print" })).toBeNull();
});

it("UX-4.38 confirms before discarding entered recharge details on type switch", async () => {
  await open();
  await screen.findByRole("tabpanel");
  fill("Mobile number", "9876543210");

  // Switch to Postpaid -> opens confirmation dialog
  tab("Postpaid");
  const dialog = await screen.findByTestId("recharge-switch-dialog");
  expect(dialog).toBeVisible();

  // Cancel preserves original type and draft
  fireEvent.click(screen.getByTestId("recharge-switch-cancel"));
  await waitFor(() => expect(screen.queryByTestId("recharge-switch-dialog")).toBeNull());
  expect(field("Mobile number")).toHaveValue("9876543210");

  // Confirm discards draft and switches type
  tab("Postpaid");
  await screen.findByTestId("recharge-switch-dialog");
  fireEvent.click(screen.getByTestId("recharge-switch-confirm"));
  await waitFor(() => expect(screen.queryByTestId("recharge-switch-dialog")).toBeNull());
  expect(field("Mobile number")).toHaveValue("");
});

it("UX-4.48 keeps field-matching gap below recharge-kind-tabs in normal state", async () => {
  await open();
  await screen.findByRole("tabpanel");
  const step = screen.getByTestId("recharge-step-number");
  expect(step).toHaveStyle({ display: "flex", flexDirection: "column", gap: "16px" });
});

it("UX-4.48 keeps field-matching gap below recharge-kind-tabs in error state", async () => {
  await open("/recharge", [
    http.get("http://localhost:3001/portal/recharge/v1/operators", () =>
      HttpResponse.json({ code: "SERVICE_UNAVAILABLE", message: "Down" }, { status: 503 }),
    ),
  ]);
  const errorStep = await screen.findByTestId("recharge-step-number");
  expect(await screen.findByTestId("recharge-catalogue-error")).toBeVisible();
  expect(errorStep).toHaveStyle({ display: "flex", flexDirection: "column", gap: "16px" });
});

it("UX-4.49 renders prominent wrapped recharge type tabs with icons and arrow-key navigation", async () => {
  await open();
  await screen.findByRole("tabpanel");
  const tablist = screen.getByTestId("recharge-kind-tabs");
  expect(tablist).toHaveClass("rd-segmented-tabs--prominent");
  for (const kind of ["prepaid", "postpaid", "dth", "ott"]) {
    expect(screen.getByTestId(`recharge-kind-tabs-tab-${kind}`)).toBeVisible();
  }
  const prepaidTab = screen.getByTestId("recharge-kind-tabs-tab-prepaid");
  prepaidTab.focus();
  fireEvent.keyDown(prepaidTab, { key: "ArrowRight" });
  expect(screen.getByTestId("recharge-kind-tabs-tab-postpaid")).toHaveFocus();
});
