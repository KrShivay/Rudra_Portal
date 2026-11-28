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
import { ThemeProvider } from "@rd/ui";
import { routes } from "../src/routes";
import { istDay, type CreditRequest } from "../src/credit";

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
const url = apiUrl + "/v1/credit";
const config = { apiUrl, remotes: {}, flags: {} };
const server = setupServer();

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
  const login = await fetch(apiUrl + "/v1/login", { method: "POST" });
  expect(login.ok).toBe(true);
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [path],
    future: { v7_relativeSplatPath: true },
  });
  render(
    <ThemeProvider>
      <ConfigProvider config={config}>
        <ApiStoreProvider>
          {events && (
            <SessionProvider>
              <CreditEvents />
            </SessionProvider>
          )}
          <main>
            <RouterProvider
              router={router}
              fallbackElement={null}
              future={{ v7_startTransition: true }}
            />
          </main>
        </ApiStoreProvider>
      </ConfigProvider>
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
  utrLast4: utr.slice(-4),
  branch: null,
  remarks: null,
  hasSlip: false,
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
  click("Cheque");
  expect(main().getByRole("heading", { name: bank })).toBeVisible();
  expect(main().queryByRole("heading", { name: cooperative })).not.toBeInTheDocument();
  click("Cash deposit");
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
  expect(await dialog.findByText("Depositor: Fictional Agent")).toBeVisible();
  expect(dialog.getByText("Mobile: 9000000001")).toBeVisible();
  expect(dialog.getByText("Account number: 100000000002")).toBeVisible();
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
  fireEvent.click(main().getByRole("radio", { name: "NEFT" }));
  fill("Amount (₹)", "100.25");
  fill("Deposit date (IST)", istToday());
  fill("UTR / reference", utr.toLowerCase());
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
  fireEvent.click(main().getByRole("radio", { name: "NEFT" }));
  for (const label of ["Amount (₹)", "Deposit date (IST)", "UTR / reference"]) {
    expect(field(label)).toHaveValue("");
    expect(field(label)).toHaveAttribute("autocomplete", "off");
  }
  fill("Amount (₹)", "100.25");
  fill("Deposit date (IST)", istToday());
  fill("UTR / reference", utr.toLowerCase());
  expect(main().getAllByRole("radio")).toHaveLength(3);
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
  await chooseAccount(cooperative);
  expect(main().queryByRole("radio", { name: "RTGS" })).toBeNull();
  expect(main().getByRole("radio", { name: "NEFT" })).not.toBeChecked();
  fireEvent.click(main().getByRole("radio", { name: "Cash deposit" }));
  expect(field("Branch (optional)")).toHaveAttribute("maxlength", "60");
  expect(main().queryByLabelText(/UTR/)).toBeNull();
  fill("Amount (₹)", "100");
  fill("Deposit date (IST)", istToday());
  fill("Branch (optional)", "Central");
  await review();
  const deposit = within(main().getByRole("region", { name: "Deposit" }));
  expect(deposit.getByText("Branch Central")).toBeVisible();
  expect(deposit.getByRole("button", { name: "Change Deposit" })).toBeEnabled();
  expect(field("Remarks (optional)")).toHaveValue("");
  expect(field("Remarks (optional)")).toHaveAttribute("autocomplete", "off");
  expect(field("Remarks (optional)")).toHaveAttribute("maxlength", "140");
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

it("validates optional slip type and size and preserves the valid file on Back", async () => {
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
    click("Submit request");
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ status: 503 }), {
        endpointName: "createCreditRequest",
      }),
    );
    expect(main().queryByText("The wallet is unavailable.")).toBeNull();
    const submitButton = main().getByRole("button", { name: "Submit request" });
    expect(submitButton).toBeDisabled();
    await waitFor(() => expect(submitButton).toBeEnabled(), { timeout: 2500 });
    click("Submit request");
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
        },
      }),
    );
    expect(attempts[0].key).toBe(attempts[1].key);

    fireEvent.click(within(result).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(main().getByRole("heading", { name: "Slip & review" })).toBeVisible();
    click("Submit request");
    const reopened = await screen.findByRole("dialog", { name: "Request submitted" });
    fireEvent.click(within(reopened).getByRole("button", { name: "New request" }));
    await main().findByRole("heading", { name: "Company account" });
    expect(main().getByRole("radio", { name: bank })).not.toBeChecked();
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
  click("Submit request");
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
  click("Submit request");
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
  click("Submit request");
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
    http.get(apiUrl + "/v1/reports", ({ request: outgoing }) => {
      const search = new URL(outgoing.url).searchParams;
      expect(search.get("service")).toBe("credit");
      expect(search.get("from")).toBe(istToday());
      expect(search.get("to")).toBe(istToday());
      return HttpResponse.json({ service: "credit", items: [reportRow], nextCursor: null });
    }),
  ]);
  await fillTransfer();
  await review();
  click("Submit request");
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
      http.get(apiUrl + "/v1/reports", () =>
        HttpResponse.json({
          service: "credit",
          items: [{ ...reportRow, state }],
          nextCursor: null,
        }),
      ),
      http.post(url + `/requests/${requestId}/cancel`, () => {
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
  await fetch(apiUrl + "/v1/login", { method: "POST" });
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
  click("Submit request");

  expect(
    await main().findByText(/status is unknown.*Do not submit again.*Today or Reports/i),
  ).toBeVisible();
  click("Submit request");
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
  click("Submit request");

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
