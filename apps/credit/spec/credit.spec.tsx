import { File } from "node:buffer";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse, type HttpHandler } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { subscribeApiErrors } from "@rd/api-client";
import { createHandlers, type AuthMockScenario } from "@rd/api-client/mocks";
import {
  ApiStoreProvider,
  ConfigProvider,
  SessionProvider,
  useTransactionEvents,
} from "@rd/platform";
import { istToday, type ReportRow } from "@rd/history";
import { ThemeProvider, ToastProvider } from "@rd/ui";
import { routes } from "../src/routes";
import { istDay, submitFeedback, type CreditRequest } from "../src/credit";

const { saveChallan } = vi.hoisted(() => ({ saveChallan: vi.fn() }));
vi.mock("../src/save-challan", () => ({ saveChallan }));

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
const url = apiUrl + "/portal/credit/v1";
const config = { apiUrl, remotes: {}, flags: {} };
const server = setupServer();

it("uses a field path for server validation feedback when the detail changes", () => {
  const message = "Choose a deposit date from the last 30 days through today (IST).";
  expect(
    submitFeedback({
      status: 422,
      data: {
        code: "VALIDATION_ERROR",
        detail: "Check the information you submitted and try again.",
        fieldErrors: { depositDate: message },
      },
    }),
  ).toEqual({ depositDate: message });
});

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function CreditEvents() {
  useTransactionEvents();
  return null;
}

async function open(
  path = "/credit",
  scenario?: AuthMockScenario,
  handlers: HttpHandler[] = [],
  events = false,
) {
  server.use(...handlers, ...createHandlers(apiUrl, scenario));
  const login = await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  expect(login.ok).toBe(true);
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
              {events && <CreditEvents />}
              <main>
                <RouterProvider
                  router={router}
                  fallbackElement={null}
                  future={{ v7_startTransition: true }}
                />
              </main>
            </SessionProvider>
          </ApiStoreProvider>
        </ConfigProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return router;
}

const main = () => within(screen.getByRole("main"));
const click = (name: string) => fireEvent.click(main().getByRole("button", { name }));
const field = (label: string) => main().getByLabelText(label, { exact: false });
const fill = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const bank = "Fictional Bank";
const cooperative = "Fictional Cooperative Bank";
const utr = "ABC123DEF";
const requestId = "00000000-0000-4000-8000-000000000999";
const request: CreditRequest = {
  id: requestId,
  account: { bankName: bank, accountLast4: "0001" },
  mode: "neft",
  amount: 10025,
  depositDate: istToday(),
  utr,
  utrLast4: utr.slice(-4),
  branch: "Main Branch",
  branchName: "Main Branch",
  branchCode: "MAIN1",
  remarks: "Deposit for wallet",
  slipId: requestId,
  hasSlip: true,
  state: "pending",
  reason: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  decidedAt: null,
};

it("finds deposit accounts by mode and searches the paginated cash branch directory", async () => {
  await open();
  fireEvent.click(await main().findByRole("link", { name: "Where to deposit" }));
  await main().findByRole("heading", { name: "Where to deposit" });
  await main().findByText("100000000001");
  await main().findByText("100000000002");
  fireEvent.click(main().getByRole("tab", { name: "Cheque" }));
  expect(main().getByRole("heading", { name: bank })).toBeVisible();
  expect(main().queryByRole("heading", { name: cooperative })).not.toBeInTheDocument();
  fireEvent.click(main().getByRole("tab", { name: "Cash deposit" }));
  expect(main().queryByRole("heading", { name: bank })).not.toBeInTheDocument();
  click("Find cash branches");
  const dialog = within(
    await screen.findByRole("dialog", { name: `${cooperative} cash branches` }),
  );
  expect(await dialog.findByText("10 Sample Road")).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Next page" }));
  expect(await dialog.findByText("Fictional branch 25")).toBeVisible();
  fireEvent.change(dialog.getByRole("textbox", { name: "Search branches" }), {
    target: { value: "411001" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Search" }));
  expect(await dialog.findByText("10 Sample Road")).toBeVisible();
  expect(dialog.queryByText("Fictional branch 25")).not.toBeInTheDocument();
});

it("prefills the cash challan with the active agent and downloads it as a bank-specific PDF", async () => {
  await open("/credit/deposit-banks");
  fireEvent.click(await main().findByRole("button", { name: "View cash challan" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Punjab National Bank deposit challan" }),
  );
  expect(await dialog.findByText("Fictional Agent")).toBeVisible();
  expect(dialog.getByText("Depositor")).toBeVisible();
  expect(dialog.getByText("9000000001")).toBeVisible();
  expect(dialog.getByText("100000000002")).toBeVisible();
  expect(dialog.getByText("Cash denominations")).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Download PDF" }));
  await waitFor(() =>
    expect(saveChallan).toHaveBeenCalledWith(expect.any(HTMLElement), "pnb-cash-challan.pdf"),
  );
});

async function chooseAccount(name = bank) {
  fireEvent.click(await main().findByRole("radio", { name }));
  click("Next");
  await main().findByRole("heading", { name: "Deposit" });
}

async function fillTransfer() {
  await chooseAccount();
  fireEvent.click(main().getByRole("tab", { name: "NEFT" }));
  fill("Amount (₹)", "100.25");
  expect(main().getByText("One hundred rupees and twenty-five paise")).toBeVisible();
  fill("Deposit date (IST)", istToday());
  fill("UTR / reference", utr.toLowerCase());
  fillBranch();
}

function fillBranch() {
  fill("Branch name", "Main Branch");
  fill("Branch code", "MAIN1");
}

async function confirmTpin(tpin = "135790") {
  const dialog = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
  fireEvent.change(dialog.getByLabelText("TPIN", { exact: true }), { target: { value: tpin } });
  fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
}

async function submitRequest() {
  click("Submit request");
  await confirmTpin();
}

async function review() {
  click("Next");
  await main().findByRole("heading", { name: "Slip & review" });
}

function slip(file = new File(["%PDF-"], "deposit.pdf", { type: "application/pdf" })) {
  fireEvent.change(field("Deposit slip"), { target: { files: [file] } });
}

it("validates each step, preserves deposit inputs on Back and restricts modes by account", async () => {
  await open();
  const bankRadio = await main().findByRole("radio", { name: bank });
  click("Next");
  expect(await main().findByText("Choose a company account.")).toBeVisible();
  expect(bankRadio).toHaveFocus();
  await chooseAccount();
  fireEvent.click(main().getByRole("tab", { name: "NEFT" }));
  for (const label of ["Amount (₹)", "Deposit date (IST)", "UTR / reference"]) {
    expect(field(label)).toHaveValue("");
    expect(field(label)).toHaveAttribute("autocomplete", "off");
  }
  fill("Amount (₹)", "100.25");
  expect(main().getByText("One hundred rupees and twenty-five paise")).toBeVisible();
  fill("Deposit date (IST)", istToday());
  fill("UTR / reference", utr.toLowerCase());
  expect(
    within(main().getByRole("tablist", { name: "Payment mode" })).getAllByRole("tab"),
  ).toHaveLength(3);
  expect(field("UTR / reference")).toHaveValue(utr);
  expect(field("Deposit date (IST)")).toHaveAttribute("max", istToday());
  expect(field("Deposit date (IST)")).toHaveAttribute("min", istDay(30));

  fill("Amount (₹)", "1.005");
  fill("Deposit date (IST)", istDay(-1));
  fill("UTR / reference", "abc");
  click("Next");
  expect(await main().findByText(/up to two decimal places/)).toBeVisible();
  expect(main().getByText(/through today \(IST\)/)).toBeVisible();
  expect(main().getByText("Enter 6–22 letters or digits for the UTR or reference.")).toBeVisible();
  fill("Amount (₹)", "99.99");
  click("Next");
  expect(await main().findByText(/Enter an amount from/)).toBeVisible();

  click("Back");
  await main().findByRole("heading", { name: "Company account" });
  expect(main().queryByLabelText("Amount (₹)")).toBeNull();
  click("Next");
  expect(await main().findByLabelText("Amount (₹)", { exact: false })).toHaveValue("99.99");

  click("Back");
  fireEvent.click(await main().findByRole("radio", { name: cooperative }));
  fireEvent.click(await screen.findByTestId("credit-switch-confirm"));
  await waitFor(() => expect(screen.queryByTestId("credit-switch-dialog")).toBeNull());
  click("Next");
  await main().findByRole("heading", { name: "Deposit" });
  expect(main().queryByRole("tab", { name: "RTGS" })).toBeNull();
  expect(main().getByRole("tab", { name: "NEFT" })).toHaveAttribute("aria-selected", "false");
  fireEvent.click(main().getByRole("tab", { name: "Cash deposit" }));
  expect(field("Branch name")).toHaveAttribute("maxlength", "55");
  expect(field("UTR / reference")).not.toBeRequired();
  fill("Amount (₹)", "100");
  fill("Deposit date (IST)", istToday());
  fill("Branch name", "Central");
  fill("Branch code", "PUNE1");
  await review();
  const deposit = within(main().getByRole("region", { name: "Deposit" }));
  expect(deposit.getByText("Central · PUNE1")).toBeVisible();
  expect(deposit.getByRole("button", { name: "Change Deposit" })).toBeEnabled();
  expect(field("Remarks")).toHaveValue("");
  expect(field("Remarks")).toHaveAttribute("autocomplete", "off");
  expect(field("Remarks")).toHaveAttribute("maxlength", "140");
});

it("copies the available account digits and IFSC without selecting the account", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    await open();
    const radio = await main().findByRole("radio", { name: bank });
    click("Copy account ending for Fictional Bank");
    click("Copy IFSC for Fictional Bank");
    expect(writeText.mock.calls).toEqual([["0001"], ["FICT0000001"]]);
    expect(radio).not.toBeChecked();
  } finally {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

it("validates required slip type and size and preserves the valid file on Back", async () => {
  await open();
  await fillTransfer();
  await review();
  slip(new File(["abc"], "text.txt", { type: "text/plain" }));
  expect(main().getByText("Choose a PNG, JPEG or PDF file.")).toBeVisible();
  click("Submit request");
  await waitFor(() => expect(field("Deposit slip")).toHaveFocus());
  slip(new File([new Uint8Array(1_048_577)], "large.png", { type: "image/png" }));
  expect(main().getByText("Choose a slip no larger than 1 MB.")).toBeVisible();
  slip();
  expect(main().getByText("deposit.pdf")).toBeVisible();
  click("Back");
  await review();
  expect(main().getByText("deposit.pdf")).toBeVisible();
  click("Remove slip");
  expect(main().queryByText("deposit.pdf")).toBeNull();
});

it("sends a 503 to the toast bus and retries with the same key and uploaded slip", async () => {
  const upload = vi.fn(async ({ request: outgoing }: { request: Request }) => {
    expect(outgoing.headers.get("Content-Type")).toBe("application/pdf");
    expect(await outgoing.text()).toBe("%PDF-");
    return HttpResponse.json({ slipId: requestId }, { status: 201 });
  });
  const attempts: { key: string | null; body: unknown }[] = [];
  const notify = vi.fn();
  const unsubscribe = subscribeApiErrors(notify);
  try {
    await open("/credit", undefined, [
      http.post(url + "/slips", upload),
      http.post(url + "/requests", async ({ request: outgoing }) => {
        attempts.push({
          key: outgoing.headers.get("Idempotency-Key"),
          body: await outgoing.json(),
        });
        if (attempts.length === 1)
          return HttpResponse.json(
            { code: "SERVICE_UNAVAILABLE", detail: "The wallet is unavailable." },
            { status: 503, headers: { "Retry-After": "1" } },
          );
        return HttpResponse.json(request, { status: 201 });
      }),
      http.get(url + "/requests/" + requestId, () => HttpResponse.json(request)),
    ]);
    await fillTransfer();
    await review();
    slip();
    fill("Remarks", "Deposit for wallet");
    await submitRequest();
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ status: 503 }), {
        endpointName: "createCreditRequest",
      }),
    );
    await screen.findByRole("main");
    expect(main().queryByText("The wallet is unavailable.")).toBeNull();
    const submitButton = main().getByRole("button", { name: "Submit request" });
    expect(submitButton).toBeDisabled();
    await waitFor(() => expect(submitButton).toBeEnabled(), { timeout: 2500 });
    await submitRequest();
    const result = await screen.findByRole("dialog", { name: "Request submitted" });
    expect(within(result).getByText("Request ID")).toBeVisible();
    expect(within(result).getByText(requestId)).toBeVisible();
    expect(within(result).getByRole("status")).toHaveTextContent("Pending");
    expect(upload).toHaveBeenCalledOnce();
    expect(attempts).toEqual(
      Array(2).fill({
        key: expect.stringMatching(/^[a-f0-9-]{36}$/),
        body: {
          accountId: "00000000-0000-4000-8000-000000000101",
          amount: 10025,
          depositDate: istToday(),
          mode: "neft",
          utr,
          slipId: requestId,
          tpin: "135790",
          branchName: "Main Branch",
          branchCode: "MAIN1",
          remarks: "Deposit for wallet",
        },
      }),
    );
    expect(attempts[0].key).toBe(attempts[1].key);

    fireEvent.click(within(result).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(main().getByRole("heading", { name: "Slip & review" })).toBeVisible();
    await submitRequest();
    const reopened = await screen.findByRole("dialog", { name: "Request submitted" });
    fireEvent.click(within(reopened).getByRole("button", { name: "New request" }));
    const resetPage = within(await screen.findByRole("main"));
    expect(await resetPage.findByRole("heading", { name: "Company account" })).toBeVisible();
    expect(resetPage.getByRole("radio", { name: bank })).not.toBeChecked();
    await chooseAccount();
    expect(field("Amount (₹)")).toHaveValue("");
  } finally {
    unsubscribe();
  }
});

it("returns to the Deposit step and focuses a duplicate UTR", async () => {
  await open("/credit", "duplicate-utr");
  await fillTransfer();
  await review();
  fill("Remarks", "Deposit for wallet");
  slip();
  await submitRequest();
  await screen.findByRole("main");
  expect(
    await main().findByText("This UTR or reference has already been used for this account."),
  ).toBeVisible();
  expect(field("UTR / reference")).toHaveFocus();
  expect(field("UTR / reference")).toHaveAttribute("aria-invalid", "true");
});

it.each([
  ["UNSUPPORTED_FILE", "Choose a PNG, JPEG or PDF file."],
  ["FILE_TOO_LARGE", "Choose a slip no larger than 1 MB."],
  ["INVALID_SLIP", "Remove the slip and select it again before retrying."],
])("focuses the slip input for %s", async (code, message) => {
  await open("/credit", undefined, [
    http.post(url + "/slips", () => HttpResponse.json({ code }, { status: 422 })),
  ]);
  await fillTransfer();
  await review();
  slip();
  fill("Remarks", "Deposit for wallet");
  await submitRequest();
  await screen.findByRole("main");
  expect(await main().findByText(message)).toBeVisible();
  expect(field("Deposit slip")).toHaveFocus();
});

it.each([
  ["success", "Request approved", "Success"],
  ["failed", "Request rejected", "Failed"],
] as const)("updates the pending dialog to %s on a credit event", async (state, title, status) => {
  const stream = new EventTarget();
  const EventSource = vi.fn(function () {
    return Object.assign(stream, { close: vi.fn() });
  });
  vi.stubGlobal("EventSource", EventSource);
  let current = request;
  const details = vi.fn(() => HttpResponse.json(current));
  await open(
    "/credit",
    undefined,
    [
      http.post(url + "/requests", () => HttpResponse.json(request, { status: 201 })),
      http.get(url + "/requests/" + requestId, details),
    ],
    true,
  );
  await fillTransfer();
  await review();
  fill("Remarks", "Deposit for wallet");
  slip();
  await submitRequest();
  const pending = await screen.findByRole("dialog", { name: "Request submitted" });
  await waitFor(() => expect(details).toHaveBeenCalledOnce());
  await waitFor(() => expect(EventSource).toHaveBeenCalledOnce());
  current = { ...request, state, reason: state === "failed" ? { code: "UTR_NOT_FOUND" } : null };
  act(() => stream.dispatchEvent(new MessageEvent("credit", { data: JSON.stringify(current) })));
  const dialog = await screen.findByRole("dialog", { name: title });
  expect(dialog).toBe(pending);
  expect(within(dialog).getByRole("status")).toHaveTextContent(status);
  if (state === "failed") expect(within(dialog).getByText("UTR not found")).toBeVisible();
});

const reportRow: ReportRow = {
  id: requestId,
  service: "credit",
  state: "pending",
  createdAt: request.createdAt,
  amount: request.amount,
  companyAccount: "Fictional Bank ••0001",
  mode: "neft",
  utr,
  depositDate: istToday(),
  total: request.amount,
  completedAt: null,
  reference: null,
  reasonCode: null,
};

it("opens Today from the result, keeps the tab in the URL and shows the full UTR in the invoice", async () => {
  const router = await open("/credit", undefined, [
    http.post(url + "/requests", () => HttpResponse.json(request, { status: 201 })),
    http.get(url + "/requests/" + requestId, () => HttpResponse.json(request)),
    http.get(apiUrl + "/portal/reports/v1/reports", ({ request: outgoing }) => {
      const search = new URL(outgoing.url).searchParams;
      expect(search.get("service")).toBe("credit");
      expect(search.get("from")).toBe(istToday());
      expect(search.get("to")).toBe(istToday());
      return HttpResponse.json({ service: "credit", items: [reportRow], nextCursor: null });
    }),
  ]);
  await fillTransfer();
  await review();
  fill("Remarks", "Deposit for wallet");
  slip();
  await submitRequest();
  const result = await screen.findByRole("dialog", { name: "Request submitted" });
  expect(within(result).getByRole("link", { name: "Get help with this request" })).toHaveAttribute(
    "href",
    `/support?reference=${requestId}&service=credit`,
  );
  fireEvent.click(within(result).getByRole("button", { name: "Track this request" }));
  await waitFor(() => expect(router.state.location.search).toContain("?tab=today&requestId="));
  const content = within(await screen.findByRole("main"));
  expect(await content.findByText("Last update")).toBeVisible();
  expect(content.getByRole("link", { name: "Get help with this request" })).toHaveAttribute(
    "href",
    `/support?reference=${requestId}&service=credit`,
  );
  fireEvent.click(await content.findByRole("button", { name: "Invoice" }));
  const invoice = await screen.findByRole("dialog", { name: "Credit request slip" });
  expect(within(invoice).getByText(utr)).toBeVisible();
  fireEvent.click(within(invoice).getByRole("button", { name: "Close" }));
  await act(() => router.navigate(-1));
  const returned = within(await screen.findByRole("main"));
  expect(await returned.findByRole("tab", { name: "New request" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(await returned.findByRole("heading", { name: "Slip & review" })).toBeVisible();
});

it("redirects the old route and only cancels on confirmation, with failures on the toast bus", async () => {
  let state: ReportRow["state"] = "pending";
  let attempts = 0;
  const notify = vi.fn();
  const unsubscribe = subscribeApiErrors(notify);
  try {
    const router = await open("/credit/requests", undefined, [
      http.get(apiUrl + "/portal/reports/v1/reports", () =>
        HttpResponse.json({
          service: "credit",
          items: [{ ...reportRow, state }],
          nextCursor: null,
        }),
      ),
      http.post(url + `/requests/${requestId}/cancel`, async ({ request: outgoing }) => {
        expect(await outgoing.json()).toEqual({ remarks: "Duplicate deposit request" });
        if (++attempts === 1)
          return HttpResponse.json({ detail: "Cancellation unavailable." }, { status: 503 });
        state = "failed";
        return HttpResponse.json({ ...request, state, reason: { code: "CANCELLED" } });
      }),
    ]);
    fireEvent.click(await main().findByRole("button", { name: "Cancel" }));
    expect(router.state.location).toMatchObject({ pathname: "/credit", search: "?tab=today" });
    const confirm = () => screen.findByRole("dialog", { name: "Cancel this request?" });
    fireEvent.click(within(await confirm()).getByRole("button", { name: "Keep request" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(attempts).toBe(0);
    click("Cancel");
    const dialog = within(await confirm());
    const confirmButton = dialog.getByRole("button", { name: "Confirm cancellation" });
    fireEvent.click(confirmButton);
    expect(await dialog.findByText("Enter the reason for cancelling.")).toBeVisible();
    expect(dialog.getByRole("textbox", { name: /Remarks/ })).toHaveFocus();
    expect(attempts).toBe(0);
    fireEvent.change(dialog.getByRole("textbox", { name: /Remarks/ }), {
      target: { value: "Duplicate deposit request" },
    });
    fireEvent.click(confirmButton);
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ status: 503 }), {
        endpointName: "cancelCreditRequest",
      }),
    );
    expect(dialog.queryByText("Cancellation unavailable.")).toBeNull();
    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(main().queryByRole("button", { name: "Cancel" })).toBeNull());
  } finally {
    unsubscribe();
  }
});

it("shows a retry state if the company accounts cannot load", async () => {
  const failure = http.get(url + "/accounts", () =>
    HttpResponse.json({ detail: "Accounts API failed." }, { status: 500 }),
  );
  await open("/credit", undefined, [failure]);
  expect(await main().findByText("Company accounts unavailable")).toBeVisible();
  expect(main().queryByText("Accounts API failed.")).toBeNull();
  server.resetHandlers(...createHandlers(apiUrl));
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  click("Retry");
  expect(await main().findByText(bank)).toBeVisible();
});

it("shows deposit limits and allowed modes without a repeated wallet balance", async () => {
  await open();
  await main().findByRole("radio", { name: bank });
  const panel = within(await main().findByRole("region", { name: "Service overview" }));
  for (const label of ["Minimum amount", "Maximum amount", "Allowed modes"])
    expect(panel.getByText(label)).toBeVisible();
  expect(panel.queryByText("Available balance")).toBeNull();
  expect(panel.getByRole("link", { name: "View all" })).toHaveAttribute(
    "href",
    "/reports?service=credit",
  );
});

it("shows unknown-status guidance on an unresolved credit submission and retries with the same key", async () => {
  const keys: Array<string | null> = [];
  let attempt = 0;
  await open("/credit", undefined, [
    http.post(url + "/requests", ({ request: outgoing }) => {
      keys.push(outgoing.headers.get("Idempotency-Key"));
      attempt++;
      if (attempt === 1) return HttpResponse.error();
      return HttpResponse.json(request, { status: 201 });
    }),
    http.get(url + "/requests/" + requestId, () => HttpResponse.json(request)),
  ]);
  await fillTransfer();
  await review();
  fill("Remarks", "Deposit for wallet");
  slip();
  await submitRequest();
  await screen.findByRole("main");

  expect(
    await main().findByText(/status is unknown.*Do not submit again.*Today or Reports/i),
  ).toBeVisible();
  await submitRequest();
  await screen.findByRole("dialog", { name: "Request submitted" });
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
  expect(screen.queryByText(/status is unknown/i)).toBeNull();
});

it("surfaces a status check alert when credit request status lookup fails and clears via Check status", async () => {
  let statusCalls = 0;
  await open("/credit", undefined, [
    http.post(url + "/requests", () => HttpResponse.json(request, { status: 201 })),
    http.get(url + "/requests/" + requestId, () => {
      statusCalls++;
      if (statusCalls === 1) return HttpResponse.error();
      if (statusCalls === 2) return HttpResponse.json(request);
      return HttpResponse.json({
        ...request,
        state: "success",
        decidedAt: new Date().toISOString(),
      });
    }),
  ]);
  await fillTransfer();
  await review();
  fill("Remarks", "Deposit for wallet");
  slip();
  await submitRequest();

  const dialog = await screen.findByRole("dialog", { name: "Request submitted" });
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
  expect(await screen.findByRole("dialog", { name: "Request approved" })).toBe(dialog);
});

it("pairs each company account copy icon inline with its value", async () => {
  await open();
  await main().findByRole("radio", { name: bank });
  const copyAccount = main().getByRole("button", { name: `Copy account ending for ${bank}` });
  const copyIfsc = main().getByRole("button", { name: `Copy IFSC for ${bank}` });
  expect(copyAccount.parentElement).toHaveTextContent(/Account ending\s*0001/);
  expect(copyIfsc.parentElement).toHaveTextContent(/IFSC\s*FICT0000001/);
  expect(copyAccount.closest("label")).toBeNull();
  expect(copyIfsc.closest("label")).toBeNull();
});

it("keeps Back and Next side by side in the stepper footer and uses SegmentedTabs for deposit mode", async () => {
  await open();
  await chooseAccount();
  const back = main().getByRole("button", { name: "Back" });
  const next = main().getByRole("button", { name: "Next" });
  expect(back.parentElement).toBe(next.parentElement);
  expect(getComputedStyle(back.parentElement!).flexDirection).toBe("row");
  expect(main().getByRole("tablist", { name: "Payment mode" })).toBeVisible();
});

it("shows all required step 1 field errors on empty submit, focuses first field, and maps server fieldErrors", async () => {
  await open("/credit", undefined, [
    http.post(url + "/requests", () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { utr: "UTR already used" },
        },
        { status: 422 },
      ),
    ),
  ]);
  await chooseAccount();
  click("Next");
  expect(await main().findByText("Choose a payment mode.")).toBeVisible();
  expect(main().getByText(/Enter an amount in rupees/)).toBeVisible();
  expect(main().getByText("Enter the deposit date.")).toBeVisible();
  expect(main().getByText(/Enter the branch name/)).toBeVisible();
  expect(main().getByText(/Enter the branch code/)).toBeVisible();
  expect(document.activeElement).toBe(main().getByRole("tab", { name: "NEFT" }));

  fireEvent.click(main().getByRole("tab", { name: "NEFT" }));
  fill("Amount (₹)", "2500");
  fill("Deposit date (IST)", new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));
  fill("UTR / reference", "IMPS123456");
  fillBranch();
  fireEvent.click(await main().findByRole("button", { name: "Next" }));
  await main().findByRole("heading", { name: "Slip & review" });
  click("Submit request");
  expect(await main().findByText("Upload the deposit slip.")).toBeVisible();
  expect(main().getByText(/Enter up to 140 English letters/)).toBeVisible();
  fill("Remarks", "Deposit for wallet");
  slip();
  await submitRequest();
  await screen.findByRole("main");
  expect(await main().findByText("UTR already used")).toBeVisible();
  expect(document.activeElement).toBe(main().getByLabelText(/UTR/));
});

it("requires fresh TPIN before submitting a cash request and uses the configured date window", async () => {
  const id = "00000000-0000-4000-8000-000000000102";
  const sent = vi.fn(async ({ request: outgoing }: { request: Request }) => {
    expect(await outgoing.json()).toMatchObject({
      mode: "cash",
      tpin: "135790",
      slipId: expect.any(String),
    });
    return HttpResponse.json(
      { ...request, mode: "cash", utr: null, utrLast4: null },
      { status: 201 },
    );
  });
  await open("/credit", undefined, [
    http.get(url + "/accounts", () =>
      HttpResponse.json({
        accounts: [
          { id, bankName: cooperative, accountLast4: "0002", ifsc: "FICT0000002", modes: ["cash"] },
        ],
        limits: { minAmount: 10000, maxAmount: 500000, depositDateWindowDays: 3 },
      }),
    ),
    http.post(url + "/requests", sent),
    http.get(url + "/requests/" + requestId, () => HttpResponse.json(request)),
  ]);
  await chooseAccount(cooperative);
  fireEvent.click(main().getByRole("tab", { name: "Cash deposit" }));
  expect(field("Deposit date (IST)")).toHaveAttribute("min", istDay(3));
  fill("Amount (₹)", "200");
  fill("Deposit date (IST)", istDay(4));
  fillBranch();
  click("Next");
  expect(await main().findByText(/last 3 days/)).toBeVisible();
  fill("Deposit date (IST)", istDay(3));
  await review();
  fill("Remarks", "Cash at branch");
  slip();
  click("Submit request");
  const prompt = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
  expect(prompt.getByRole("button", { name: "Confirm" })).toBeDisabled();
  expect(sent).not.toHaveBeenCalled();
  await confirmTpin();
  expect(await screen.findByRole("dialog", { name: "Request submitted" })).toBeVisible();
  expect(sent).toHaveBeenCalledOnce();
});

it("prefills a pending edit, locks money fields, and retries the same patch with TPIN", async () => {
  const attempts: { key: string | null; body: unknown }[] = [];
  let detail = request;
  await open("/credit?tab=today", undefined, [
    http.get(apiUrl + "/portal/reports/v1/reports", () =>
      HttpResponse.json({
        service: "credit",
        items: [{ ...reportRow, state: "pending" }],
        nextCursor: null,
      }),
    ),
    http.get(url + "/requests/" + requestId, () => HttpResponse.json(detail)),
    http.patch(url + "/requests/" + requestId, async ({ request: outgoing }) => {
      attempts.push({ key: outgoing.headers.get("Idempotency-Key"), body: await outgoing.json() });
      if (attempts.length === 1)
        return HttpResponse.json({ code: "TPIN_INVALID", attemptsLeft: 2 }, { status: 422 });
      if (attempts.length === 2)
        return HttpResponse.json({ detail: "Try again." }, { status: 503 });
      detail = { ...detail, branchCode: "MAIN2" };
      return HttpResponse.json(detail);
    }),
  ]);
  fireEvent.click(await main().findByRole("button", { name: "Edit" }));
  const dialog = () => screen.findByRole("dialog", { name: "Edit pending request" });
  expect(await screen.findByLabelText(/Branch name/)).toHaveValue("Main Branch");
  let form = within(await dialog());
  expect(form.getByLabelText(/UTR/)).toHaveValue(utr);
  expect(form.getByText(/A deposit slip is attached/)).toBeVisible();
  expect(form.getByText("₹100.25")).toBeVisible();
  expect(form.getByText("NEFT")).toBeVisible();
  expect(form.queryByRole("spinbutton")).toBeNull();
  fireEvent.change(form.getByLabelText(/Branch code/), { target: { value: "MAIN2" } });
  fireEvent.click(form.getByRole("button", { name: "Continue to TPIN" }));
  expect(attempts).toHaveLength(0);
  await confirmTpin("654321");
  expect(await screen.findByText(/Incorrect TPIN/)).toHaveTextContent("2 attempts left.");
  await confirmTpin();
  form = within(await dialog());
  const retry = form.getByRole("button", { name: "Continue to TPIN" });
  await waitFor(() => expect(retry).toBeEnabled(), { timeout: 2500 });
  fireEvent.click(retry);
  await confirmTpin();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(attempts).toEqual([
    { key: expect.any(String), body: { branchCode: "MAIN2", tpin: "654321" } },
    { key: attempts[0].key, body: { branchCode: "MAIN2", tpin: "135790" } },
    { key: attempts[0].key, body: { branchCode: "MAIN2", tpin: "135790" } },
  ]);
});

it("shows every deposit mode including Cash deposit and Cheque in a wrapped tablist", async () => {
  await open("/credit/deposit-banks");
  const tablist = await main().findByRole("tablist", { name: "Deposit mode" });
  expect(getComputedStyle(tablist).flexWrap).toBe("wrap");
  within(tablist).getByRole("tab", { name: "All modes" }).focus();
  fireEvent.keyDown(tablist, { key: "ArrowRight" });
  expect(within(tablist).getByRole("tab", { name: "NEFT" })).toHaveFocus();
  const tabs = within(tablist).getAllByRole("tab");
  expect(tabs.map((tab) => tab.textContent)).toEqual([
    "All modes",
    "NEFT",
    "RTGS",
    "IMPS",
    "Cash deposit",
    "Cheque",
  ]);
  expect(within(tablist).getByRole("tab", { name: "All modes" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const cashTab = within(tablist).getByRole("tab", { name: "Cash deposit" });
  fireEvent.click(cashTab);
  expect(cashTab).toHaveAttribute("aria-selected", "true");
  expect(within(tablist).getByRole("tab", { name: "All modes" })).toHaveAttribute(
    "aria-selected",
    "false",
  );
  expect(main().getByRole("button", { name: "Find cash branches" })).toBeVisible();
});

it("UX-4.39 confirms before clearing UTR when changing deposit mode and clears it on confirm", async () => {
  await open();
  await chooseAccount();
  fill("UTR / reference", "UTR123456");

  // Click another mode -> confirm dialog appears
  fireEvent.click(main().getByRole("tab", { name: "IMPS" }));
  const dialog = await screen.findByTestId("credit-switch-dialog");
  expect(dialog).toHaveTextContent(/UTR/);

  // Cancel restores original mode and preserves UTR
  fireEvent.click(screen.getByTestId("credit-switch-cancel"));
  await waitFor(() => expect(screen.queryByTestId("credit-switch-dialog")).toBeNull());
  expect(field("UTR / reference")).toHaveValue("UTR123456");

  // Confirm switches mode and clears UTR
  fireEvent.click(main().getByRole("tab", { name: "IMPS" }));
  await screen.findByTestId("credit-switch-dialog");
  fireEvent.click(screen.getByTestId("credit-switch-confirm"));
  await waitFor(() => expect(screen.queryByTestId("credit-switch-dialog")).toBeNull());
  expect(field("UTR / reference")).toHaveValue("");
});

it("keeps the request key when a mode is changed and changed back after an unknown status", async () => {
  const keys: Array<string | null> = [];
  await open("/credit", undefined, [
    http.post(url + "/requests", ({ request: outgoing }) => {
      keys.push(outgoing.headers.get("Idempotency-Key"));
      return keys.length === 1 ? HttpResponse.error() : HttpResponse.json(request, { status: 201 });
    }),
    http.get(url + "/requests/" + requestId, () => HttpResponse.json(request)),
  ]);
  await fillTransfer();
  await review();
  fill("Remarks", "Deposit for wallet");
  slip();
  await submitRequest();
  await screen.findByRole("main");
  await main().findByText(/status is unknown/i);

  fireEvent.click(main().getByRole("button", { name: "Back" }));
  fireEvent.click(await main().findByRole("tab", { name: "IMPS" }));
  fireEvent.click(await screen.findByTestId("credit-switch-confirm"));
  await waitFor(() => expect(screen.queryByTestId("credit-switch-dialog")).toBeNull());
  await screen.findByRole("main");
  fireEvent.click(main().getByRole("tab", { name: "NEFT" }));
  fill("UTR / reference", utr.toLowerCase());
  await review();
  await submitRequest();
  await screen.findByRole("dialog", { name: "Request submitted" });
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
});
