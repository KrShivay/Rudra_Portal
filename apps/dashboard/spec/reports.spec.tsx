import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { apiUrl, open } from "./harness";
import { subscribeApiErrors, type GetMeApiResponse } from "@rd/api-client";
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
    url: "/reports?service=recharge&period=yesterday&state=failed&limit=10",
    requireActive: true,
  });
  expect(await screen.findByRole("tab", { name: "Yesterday" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(select("Service")).toHaveTextContent("Recharge");
  expect(select("Status")).toHaveTextContent("Failed");
  expect(screen.getByRole("combobox", { name: "Rows per page" })).toHaveValue("10");

  fireEvent.click(screen.getByRole("tab", { name: "Last 7 days" }));
  await choose("Status", "Successful");
  fireEvent.change(screen.getByRole("combobox", { name: "Rows per page" }), {
    target: { value: "50" },
  });
  expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
    service: "recharge",
    period: "last7",
    state: "success",
    limit: "50",
  });
  await act(async () => {
    await router.navigate(-3);
  });
  expect(screen.getByRole("tab", { name: "Yesterday" })).toHaveAttribute("aria-selected", "true");
  expect(select("Status")).toHaveTextContent("Failed");
  expect(screen.getByRole("combobox", { name: "Rows per page" })).toHaveValue("10");
});

it("shows the entitled services plus Load wallet and falls back to the first enabled service", async () => {
  await open(Component, {
    url: "/reports?service=recharge",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/v1/me`, () =>
        HttpResponse.json<GetMeApiResponse>({
          id: "00000000-0000-4000-8000-000000000001",
          name: "Fictional Agent",
          mobile: "9000000001",
          role: "agent",
          required: [],
          moneyBlockedUntil: null,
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
  expect(await screen.findByRole("columnheader", { name: "Beneficiary" })).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Service reports and history" })).toBeNull();
  fireEvent.mouseDown(select("Service"));
  expect(
    options()
      .getAllByRole("option")
      .map((option) => option.textContent),
  ).toEqual(["Money transfer", "Cash collection", "Load wallet"]);
});

it.each([
  ["bc", "pending", "Money transfer", "Pending"],
  ["bbps", "failed", "Bill payments", "Failed"],
] as const)(
  "shows the %s %s review scope on mobile before opening Filter",
  async (service, state, label, status) => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    const date = "2026-11-19";
    const record = {
      id: "13245678-0000-4000-8001-000000000036",
      service,
      state,
      createdAt: date + "T10:00:00Z",
      amount: 12_500,
      beneficiaryName: "Fictional Beneficiary",
      customerName: "Fictional Customer",
    };
    try {
      const { router } = await open(Component, {
        url: `/reports?service=${service}&period=custom&from=${date}&to=${date}&state=${state}`,
        requireActive: true,
        handlers: [
          http.get(`${apiUrl}/v1/reports`, ({ request }) => {
            expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
              service,
              state,
              from: date,
              to: date,
              limit: "25",
            });
            return HttpResponse.json({ service, items: [record], nextCursor: null });
          }),
        ],
      });
      expect(
        await screen.findByText(`${label} · ${status} · ${date} (created date, IST)`),
      ).toBeVisible();
      const filter = screen.getByRole("button", { name: "Filter" });
      expect(filter).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByRole("combobox", { name: "Sort" })).toHaveValue("date/desc");
      expect(screen.queryByRole("tab", { name: "Custom" })).toBeNull();
      expect(screen.queryByRole("group", { name: "Filter this page by status" })).toBeNull();
      const list = within(await screen.findByRole("list", { name: "Report" }));
      expect(within(list.getByRole("listitem")).getByText(status)).toBeVisible();
      fireEvent.click(filter);
      expect(filter).toHaveAttribute("aria-expanded", "true");
      expect(select("Service")).toHaveTextContent(label);
      expect(select("Status")).toHaveTextContent(status);
      expect(screen.getByLabelText(/From date/)).toHaveValue(date);
      expect(screen.getByLabelText(/To date/)).toHaveValue(date);
      fireEvent.click(filter);
      expect(new URLSearchParams(router.state.location.search).get("state")).toBe(state);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it("changes columns with the service, clears Reversed for Load wallet and opens a full invoice", async () => {
  const { router } = await open(Component, {
    url: "/reports?period=last7&state=reversed",
    requireActive: true,
  });
  expect(await screen.findByRole("columnheader", { name: "Operator" })).toBeVisible();
  await choose("Service", "Money transfer");
  expect(await screen.findByRole("columnheader", { name: "Beneficiary" })).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: "Operator" })).toBeNull();

  await choose("Service", "Load wallet");
  expect(await screen.findByRole("columnheader", { name: "Company account" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "UTR" })).toBeVisible();
  expect(new URLSearchParams(router.state.location.search).has("state")).toBe(false);
  expect(select("Status")).toHaveTextContent("All");
  fireEvent.mouseDown(select("Status"));
  expect(
    options()
      .getAllByRole("option")
      .map((option) => option.textContent),
  ).toEqual(["All", "Successful", "Pending", "Failed"]);
  fireEvent.click(options().getByRole("option", { name: "All" }));

  fireEvent.click((await invoiceButtons())[0]);
  const dialog = await screen.findByRole("dialog", { name: "Credit request slip" });
  expect(within(dialog).getByText("EXAM261119006789")).toBeVisible();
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
  fireEvent.click(pagination.getByRole("button", { name: "Next" }));
  expect(pagination.getByText("Page 2")).toBeVisible();
  await expectRows(10);
  fireEvent.change(pagination.getByRole("combobox", { name: "Rows per page" }), {
    target: { value: "25" },
  });
  expect(pagination.getByText("Page 1")).toBeVisible();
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
          `${apiUrl}/v1/reports`,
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
      http.get(`${apiUrl}/v1/reports`, ({ request }) => {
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
      http.get(`${apiUrl}/v1/transactions/${id}`, () =>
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
  const invoice = within(await screen.findByRole("article", { name: "Settlement payout receipt" }));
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
        http.get(`${apiUrl}/v1/reports`, ({ request }) => {
          requests.push(new URL(request.url).searchParams);
        }),
        http.get(`${apiUrl}/v1/reports/export`, ({ request }) => {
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
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(requests.at(-1)?.has("cursor")).toBe(true));
    const amount = await screen.findByRole("columnheader", { name: "Amount" });
    fireEvent.click(within(amount).getByRole("button", { name: "Amount" }));
    expect(amount).toHaveAttribute("aria-sort", "ascending");
    await waitFor(() => expect(requests.at(-1)?.get("sort")).toBe("amount"));
    expect(requests.at(-1)?.has("cursor")).toBe(false);
    expect(screen.getByText("Page 1")).toBeVisible();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search references" }), {
      target: { value: "DEMO-1-29" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    const exportButton = await screen.findByRole("button", { name: "Export CSV (all 1 result)" });
    expect(screen.getByText(/Status counts for matching records.*Successful 1/)).toBeVisible();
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
    expect(screen.getByText("Page 1")).toBeVisible();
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
    dialogTitle: "UPI cash withdrawal",
    invoiceText: "UPI202611190001",
  },
  {
    service: "pg",
    column: "Net settlement",
    cell: "Visa debit",
    dialogTitle: "Card payments receipt",
    invoiceText: "PG-DEMO-1",
    filterLabel: "Card type",
    filterOption: "Credit card",
    filterParam: ["cardType", "credit"],
  },
  {
    service: "insurance",
    column: "Policy number",
    cell: "910000101",
    dialogTitle: "LIC premium receipt",
    invoiceText: "LIC-DEMO-1",
  },
  {
    service: "cms",
    column: "Customer reference",
    cell: "LOAN100230",
    dialogTitle: "Cash collection receipt",
    invoiceText: "CMS-DEMO-1",
  },
  {
    service: "network",
    column: "Direction",
    cell: "9000000010",
    dialogTitle: "Credit to network receipt",
    invoiceText: "Stock top-up",
    filterLabel: "Direction",
    filterOption: "Received",
    filterParam: ["transferDirection", "received"],
  },
] as const)(
  "renders $service reports, support links, dynamic filters, and invoices",
  async ({
    service,
    column,
    cell,
    dialogTitle,
    invoiceText,
    filterLabel,
    filterOption,
    filterParam,
  }) => {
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
    const dialog = await screen.findByRole("dialog", { name: dialogTitle });
    expect(within(dialog).getByText(invoiceText)).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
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
});
