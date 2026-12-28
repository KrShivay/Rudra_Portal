import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { apiUrl, open } from "./harness";
import { subscribeApiErrors, type GetMeApiResponse } from "@rd/api-client";
import { setLanguage } from "@rd/ui";
import { Component } from "../src/ReportsPage";

const select = (name: string) =>
  screen
    .getAllByRole("button", { name: new RegExp(`^${name}\\b`) })
    .find((element) => element.getAttribute("aria-haspopup") === "listbox")!;
const options = () => within(screen.getByRole("listbox"));

async function choose(name: string, option: string) {
  const control = await waitFor(() => {
    const found = select(name);
    expect(found).toBeDefined();
    return found;
  });
  fireEvent.mouseDown(control);
  fireEvent.click(options().getByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

const invoiceButtons = () => screen.findAllByRole("button", { name: "Invoice" });

it("restores URL filters and writes changes back through browser history", async () => {
  const { router } = await open(Component, {
    url: "/reports?service=recharge&period=yesterday&limit=10",
    requireActive: true,
  });
  expect(await screen.findByRole("tab", { name: "Yesterday" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(select("Service")).toHaveTextContent("Recharge");
  expect(screen.queryByRole("button", { name: /^Status\b/ })).toBeNull();
  const rowsSelect = () =>
    within(screen.getByRole("navigation", { name: "Report pagination" })).getByRole("button", {
      expanded: false,
    });
  expect(rowsSelect()).toHaveTextContent("10");

  fireEvent.click(screen.getByRole("tab", { name: "Last 7 days" }));
  fireEvent.mouseDown(rowsSelect());
  fireEvent.click(options().getByRole("option", { name: "50" }));
  expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
    service: "recharge",
    period: "last7",
    limit: "50",
  });
  await act(async () => {
    await router.navigate(-2);
  });
  expect(screen.getByRole("tab", { name: "Yesterday" })).toHaveAttribute("aria-selected", "true");
  expect(rowsSelect()).toHaveTextContent("10");
});

it("shows switched-off services and Load wallet while excluding services without entitlement rows", async () => {
  await open(Component, {
    url: "/reports?service=recharge",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/auth/v1/me`, () =>
        HttpResponse.json<GetMeApiResponse>({
          id: "00000000-0000-4000-8000-000000000001",
          name: "Fictional Agent",
          mobile: "9000000001",
          role: "agent",
          required: [],
          agentCode: "10000001",
          moneyBlockedUntil: null,
          termsAccepted: true,
          entitlements: [
            { serviceCode: "recharge", enabled: false },
            { serviceCode: "bc", enabled: true },
            { serviceCode: "cms", enabled: true },
            { serviceCode: "pg", enabled: false },
          ],
        }),
      ),
    ],
  });
  await waitFor(() => expect(select("Service")).toHaveTextContent("Recharge"));
  expect(screen.queryByRole("navigation", { name: "Service reports and history" })).toBeNull();
  fireEvent.mouseDown(select("Service"));
  expect(
    options()
      .getAllByRole("option")
      .map((option) => option.textContent),
  ).toEqual(["Recharge", "Money transfer", "Card payments", "Cash collection", "Load wallet"]);
});

it.each([
  ["bc", "Money transfer"],
  ["bbps", "Bill payments"],
] as const)("shows the %s scope on mobile before opening Filter", async (service, label) => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  const date = "2026-11-19";
  const record = {
    id: "13245678-0000-4000-8001-000000000036",
    service,
    state: "success",
    createdAt: date + "T10:00:00Z",
    amount: 12_500,
    beneficiaryName: "Fictional Beneficiary",
    customerName: "Fictional Customer",
  };
  try {
    await open(Component, {
      url: `/reports?service=${service}&period=custom&from=${date}&to=${date}`,
      requireActive: true,
      handlers: [
        http.get(`${apiUrl}/portal/reports/v1/reports`, ({ request }) => {
          expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
            service,
            from: date,
            to: date,
            limit: "25",
          });
          return HttpResponse.json({ service, items: [record], nextCursor: null });
        }),
      ],
    });
    expect(await screen.findByText(`${label} · 19 Nov 2026 (created date, IST)`)).toBeVisible();
    const filter = screen.getByRole("button", { name: "Filter" });
    expect(filter).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("combobox", { name: "Sort" })).toHaveValue("date/desc");
    expect(screen.queryByRole("tab", { name: "Custom" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Filter this page by status" })).toBeNull();
    await screen.findByRole("list", { name: "Report" });
    fireEvent.click(filter);
    expect(filter).toHaveAttribute("aria-expanded", "true");
    expect(select("Service")).toHaveTextContent(label);
    expect(screen.getByLabelText(/From date/)).toHaveValue(date);
    expect(screen.getByLabelText(/To date/)).toHaveValue(date);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("changes columns with the service and opens a full invoice", async () => {
  await open(Component, {
    url: "/reports?period=last7",
    requireActive: true,
  });
  expect(await screen.findByRole("columnheader", { name: "Operator" })).toBeVisible();
  await choose("Service", "Money transfer");
  expect(await screen.findByRole("columnheader", { name: "Beneficiary" })).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: "Operator" })).toBeNull();

  await choose("Service", "Load wallet");
  expect(await screen.findByRole("columnheader", { name: "Company account" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "UTR" })).toBeVisible();

  fireEvent.click((await invoiceButtons())[0]);
  const dialog = await screen.findByRole("dialog", { name: "Credit request slip" });
  expect(within(dialog).getByText("00000000-0000-4000-8000-000000000501")).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Print" })).toBeEnabled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("paginates the report and goes back to page one when the page size changes", async () => {
  await open(Component, { url: "/reports?period=last7&limit=10", requireActive: true });
  const pagination = within(await screen.findByRole("navigation", { name: "Report pagination" }));
  const expectRows = async (count: number) => {
    const table = await screen.findByRole("table", { name: "Report", busy: false });
    expect(table.querySelectorAll("tbody tr")).toHaveLength(count);
  };

  await expectRows(10);
  fireEvent.click(pagination.getByRole("button", { name: "Next page" }));
  expect(await pagination.findByText(/11–20/)).toBeVisible();
  await expectRows(10);
  fireEvent.mouseDown(pagination.getByRole("button", { expanded: false }));
  fireEvent.click(options().getByRole("option", { name: "25" }));
  expect(await pagination.findByText(/1–25/)).toBeVisible();
  await expectRows(25);
});

it("validates custom IST dates inline and applies an inclusive 31-day range", async () => {
  const { router } = await open(Component, { url: "/reports", requireActive: true });
  fireEvent.click(await screen.findByRole("tab", { name: "Custom" }));
  const originalSearch = router.state.location.search;
  const from = screen.getByLabelText("From date (IST)", { exact: false });
  const to = screen.getByLabelText("To date (IST)", { exact: false });
  const apply = screen.getByRole("button", { name: "Apply dates" });
  const dates = new URLSearchParams(originalSearch);
  for (const [input, name] of [
    [from, "from"],
    [to, "to"],
  ] as const) {
    expect(dates.get(name)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(input).toHaveValue(dates.get(name));
    expect(input).toHaveAttribute("autocomplete", "off");
  }

  fireEvent.change(from, { target: { value: "2026-01-01" } });
  fireEvent.change(to, { target: { value: "2026-02-01" } });
  fireEvent.click(apply);
  expect(to).toHaveAccessibleDescription("Choose a range of up to 31 days.");
  expect(router.state.location.search).toBe(originalSearch);

  fireEvent.change(to, { target: { value: "2025-12-31" } });
  fireEvent.click(apply);
  expect(to).toHaveAccessibleDescription("The end date must be on or after the start date.");
  expect(router.state.location.search).toBe(originalSearch);

  fireEvent.change(to, { target: { value: "2026-01-31" } });
  fireEvent.click(apply);
  expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toMatchObject({
    period: "custom",
    from: "2026-01-01",
    to: "2026-01-31",
  });
  expect(screen.getByLabelText(/From date/)).toHaveValue("2026-01-01");
  expect(screen.getByLabelText(/To date/)).toHaveValue("2026-01-31");
  expect(screen.queryByText("Choose a range of up to 31 days.")).toBeNull();
});

it("shows the compact Retry state and publishes the report failure to the toast bus", async () => {
  const error = vi.fn();
  const unsubscribe = subscribeApiErrors(error);
  try {
    await open(Component, {
      url: "/reports?period=last7",
      requireActive: true,
      handlers: [
        http.get(
          `${apiUrl}/portal/reports/v1/reports`,
          () => HttpResponse.json({ detail: "Private report error detail" }, { status: 500 }),
          { once: true },
        ),
      ],
    });
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(screen.getByText("Report unavailable")).toBeVisible();
    expect(screen.queryByText("Private report error detail")).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }), {
      endpointName: "listReport",
    });
    fireEvent.click(retry);
    expect((await invoiceButtons()).length).toBeGreaterThan(0);
  } finally {
    unsubscribe();
  }
});

it("shows Settlement in Reports and opens a payout invoice with the full account and UTR", async () => {
  const id = "00000000-0000-4000-8000-000000000071";
  const timestamp = new Date().toISOString();
  const account = {
    accountNumber: "700012340001",
    holderName: "Fictional Agent",
    bankName: "Fictional Bank",
    ifsc: "FICT0000001",
    utr: "EXAMPLE-BANK-UTR-00001",
    mode: "imps" as const,
  };
  await open(Component, {
    url: "/reports?service=settlement",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/reports/v1/reports`, ({ request }) => {
        expect(new URL(request.url).searchParams.get("service")).toBe("settlement");
        return HttpResponse.json({
          service: "settlement",
          items: [
            {
              ...account,
              id,
              service: "settlement",
              kind: "payout",
              amount: 20_000,
              fee: 600,
              gst: 108,
              total: 20_708,
              state: "success",
              reasonCode: null,
              reference: "BANK-71",
              createdAt: timestamp,
              completedAt: timestamp,
            },
          ],
          nextCursor: null,
        });
      }),
      http.get(`${apiUrl}/portal/transactions/v1/transactions/${id}`, () =>
        HttpResponse.json({
          id,
          service: "settlement",
          state: "success",
          settlementReceipt: {
            ...account,
            kind: "payout",
            amount: 20_000,
            fee: 600,
            gst: 108,
            total: 20_708,
            bankRef: "BANK-71",
            completedAt: timestamp,
          },
        }),
      ),
    ],
  });
  const row = within(await screen.findByRole("row", { name: /Payout/ }));
  expect(select("Service")).toHaveTextContent("Settlement");
  expect(row.getByText(account.accountNumber)).toBeVisible();
  expect(row.getByText(account.utr)).toBeVisible();
  fireEvent.click(row.getByRole("button", { name: "Invoice" }));
  const invoice = within(await screen.findByRole("article", { name: "Payment receipt" }));
  expect(invoice.getByText(account.accountNumber)).toBeVisible();
  expect(invoice.getByText(account.utr)).toBeVisible();
});

it("applies reference search and sorting across pages, exports the same filters, and keeps them while viewing an invoice", async () => {
  const requests: URLSearchParams[] = [];
  const exportQueries: URLSearchParams[] = [];
  const createUrl = vi.fn(() => "blob:report-test");
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = createUrl;
      static revokeObjectURL = vi.fn();
    },
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  try {
    const { router } = await open(Component, {
      url: "/reports?service=recharge&period=last7&limit=10",
      requireActive: true,
      handlers: [
        http.get(`${apiUrl}/portal/reports/v1/reports`, ({ request }) => {
          requests.push(new URL(request.url).searchParams);
        }),
        http.get(`${apiUrl}/portal/reports/v1/reports/export`, ({ request }) => {
          exportQueries.push(new URL(request.url).searchParams);
          return new HttpResponse("id,state\r\n1,success", {
            headers: { "Content-Type": "text/csv" },
          });
        }),
      ],
    });
    expect(
      await screen.findByRole("button", { name: "Export CSV (all 36 results)" }),
    ).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(requests.at(-1)?.has("cursor")).toBe(true));
    const amount = await screen.findByRole("columnheader", { name: "Amount" });
    fireEvent.click(within(amount).getByRole("button", { name: "Amount" }));
    expect(amount).toHaveAttribute("aria-sort", "ascending");
    await waitFor(() => expect(requests.at(-1)?.get("sort")).toBe("amount"));
    expect(requests.at(-1)?.has("cursor")).toBe(false);
    expect(await screen.findByText(/Page 1 · 1–10 of 36/)).toBeVisible();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search references" }), {
      target: { value: "DEMO-1-29" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    const exportButton = await screen.findByRole("button", { name: "Export CSV (all 1 result)" });
    fireEvent.click(exportButton);
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    const resultQuery = new URLSearchParams(requests.at(-1));
    resultQuery.delete("limit");
    const filters = Object.fromEntries(resultQuery);
    expect(Object.fromEntries(exportQueries[0]!)).toEqual(filters);
    expect(filters).toMatchObject({ search: "DEMO-1-29", sort: "amount", direction: "asc" });
    expect(createUrl).toHaveBeenCalledOnce();

    const active = router.state.location.search;
    fireEvent.click((await invoiceButtons())[0]!);
    await screen.findByRole("button", { name: "Print" });
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.search).toBe(active);

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(new URLSearchParams(router.state.location.search).has("search")).toBe(false);
    expect(new URLSearchParams(router.state.location.search).get("sort")).toBe("amount");
    expect(await screen.findByText(/^Page 1 ·/)).toBeVisible();
  } finally {
    vi.unstubAllGlobals();
    click.mockRestore();
  }
});

it.each([
  {
    service: "upi",
    column: "Customer mobile",
    cell: "9999002211",
    invoiceText: "UPI202611190001",
  },
  {
    service: "pg",
    column: "Net settlement",
    cell: "Visa debit",
    invoiceText: "PG-DEMO-1",
    filterLabel: "Card type",
    filterOption: "Credit card",
    filterParam: ["cardType", "credit"],
  },
  {
    service: "insurance",
    column: "Policy number",
    cell: "910000101",
    invoiceText: "LIC-DEMO-1",
  },
  {
    service: "cms",
    column: "Customer reference",
    cell: "LOAN100230",
    invoiceText: "CMS-DEMO-1",
  },
  {
    service: "network",
    column: "Direction",
    cell: "9000000010",
    invoiceText: "Stock top-up",
    filterLabel: "Direction",
    filterOption: "Received",
    filterParam: ["transferDirection", "received"],
  },
] as const)(
  "renders $service reports, support links, dynamic filters, and invoices",
  async ({ service, column, cell, invoiceText, filterLabel, filterOption, filterParam }) => {
    const { router } = await open(Component, {
      url: `/reports?service=${service}&period=last7`,
      requireActive: true,
    });
    expect(await screen.findByRole("columnheader", { name: column })).toBeVisible();
    expect(screen.getAllByText(cell).length).toBeGreaterThan(0);

    const supportLinks = screen.getAllByRole("link", { name: "Get help with this transaction" });
    expect(supportLinks[0]).toHaveAttribute("href", expect.stringContaining(`/support?reference=`));
    expect(supportLinks[0]).toHaveAttribute("href", expect.stringContaining(`service=${service}`));

    const buttons = await invoiceButtons();
    fireEvent.click(buttons[0]!);
    const receipt = await screen.findByTestId("payment-receipt");
    expect(receipt).toHaveAccessibleName("Payment receipt");
    const dialog = within(receipt);
    expect(dialog.getByText(invoiceText)).toBeVisible();
    expect(dialog.getByText(cell)).toBeVisible();
    fireEvent.click(dialog.getByTestId("payment-receipt-close"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    if (filterLabel && filterOption && filterParam) {
      await choose(filterLabel, filterOption);
      expect(new URLSearchParams(router.state.location.search).get(filterParam[0])).toBe(
        filterParam[1],
      );
      await choose("Service", "Recharge");
      expect(new URLSearchParams(router.state.location.search).has(filterParam[0])).toBe(false);
    }
  },
);

it("renders dynamic BFF filters for aeps, recharge, bbps, and credit and preserves them in the URL", async () => {
  const { router } = await open(Component, {
    url: "/reports?service=aeps&period=last7",
    requireActive: true,
  });
  await screen.findByRole("columnheader", { name: "Customer mobile" });
  const toolbar = screen.getByTestId("report-filters");
  expect(toolbar).toContainElement(select("Service"));
  // The service's own filters arrive one render after its rows.
  await waitFor(() => expect(toolbar).toContainElement(select("Type")));
  expect(toolbar).toContainElement(screen.getByRole("tablist", { name: "Date range" }));
  expect(select("Type")).toHaveTextContent("All");
  expect(document.getElementById("report-service-label")).toHaveAttribute("data-shrink", "true");
  expect(document.getElementById("report-filter-kind-label")).toHaveAttribute(
    "data-shrink",
    "true",
  );
  await choose("Type", "Aadhaar Pay");
  expect(new URLSearchParams(router.state.location.search).get("kind")).toBe("aadhaar_pay");
  expect(await screen.findByText(/Type: Aadhaar Pay/)).toBeVisible();

  await choose("Service", "Recharge");
  await choose("Type", "DTH");
  expect(new URLSearchParams(router.state.location.search).get("kind")).toBe("dth");

  await choose("Service", "Bill payments");
  expect(new URLSearchParams(router.state.location.search).has("kind")).toBe(false);
  await choose("Category", "Electricity");
  expect(new URLSearchParams(router.state.location.search).get("category")).toBe("electricity");

  await choose("Service", "Load wallet");
  await choose("Mode", "IMPS");
  expect(new URLSearchParams(router.state.location.search).get("mode")).toBe("imps");
}, 30_000);

it("uses distinct Transaction details label and localizes Reports UI in Hindi", async () => {
  act(() => setLanguage("hi"));
  try {
    await open(Component, {
      url: "/reports?service=bc",
      requireActive: true,
      handlers: [
        http.get(`${apiUrl}/portal/reports/v1/reports`, () =>
          HttpResponse.json({
            items: [
              {
                id: "13245678-0000-4000-8001-000000000036",
                service: "bc",
                kind: "transfer",
                createdAt: "2026-11-19T14:10:00.000Z",
                completedAt: "2026-11-19T14:10:05.000Z",
                amount: 12500,
                total: 12500,
                state: "success",
                reasonCode: null,
                reference: "UTR123",
                beneficiaryName: "Fictional Beneficiary",
                accountNumber: "1234567890",
                ifsc: "TEST0000001",
              },
            ],
            nextCursor: null,
          }),
        ),
      ],
    });
    expect(await screen.findByRole("heading", { name: "रिपोर्ट्स" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "आज" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "लेन-देन विवरण" })).toBeVisible();
    expect(screen.getByRole("link", { name: "लेन-देन खोलें" })).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});
