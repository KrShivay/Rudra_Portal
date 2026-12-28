import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { apiUrl, server, show, signIn } from "./harness";
import { api, createApiStore, type ListReportApiResponse } from "@rd/api-client";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { istToday, ReportTable, TodayHistory, useReport, type ReportRow } from "../src";

const reportUrl = apiUrl + "/portal/reports/v1/reports";
const requests: URLSearchParams[] = [];
server.events.on("request:start", ({ request }) => {
  const url = new URL(request.url);
  if (url.pathname === "/portal/reports/v1/reports") requests.push(url.searchParams);
});
beforeEach(() => {
  requests.length = 0;
});

const id = "13245678-0000-4000-8001-000000000036";
const row: ReportRow = {
  id,
  service: "recharge",
  createdAt: "2026-11-19T14:10:00.000Z",
  completedAt: null,
  amount: 12500,
  total: 12500,
  state: "pending",
  reasonCode: null,
  reference: null,
  operator: "Example Wireless",
  kind: "prepaid",
  number: "9876543210",
};

const button = (name: string) => screen.getByRole("button", { name });
const pagination = {
  page: 1,
  hasNext: false,
  limit: 25 as const,
  onNext: vi.fn(),
  onPrevious: vi.fn(),
  onLimitChange: vi.fn(),
};

it("shows full numbers and copies the full ID, with extra actions beside Invoice", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const onInvoice = vi.fn();
  show(
    <ReportTable
      testId="recharge-today"
      service="recharge"
      rows={[row]}
      loading={false}
      pagination={pagination}
      onInvoice={onInvoice}
      renderActions={() => <button>Cancel</button>}
    />,
  );
  const table = screen.getByRole("table", { name: "Report" });
  const entry = within(table).getByTestId(`recharge-today-row-${id}`);
  expect(entry).toHaveAttribute("data-status", "pending");
  const invoiceCell = within(table).getByRole("cell", { name: /Invoice/ });
  expect(invoiceCell).toHaveStyle({ position: "sticky", right: "0px" });
  expect(within(table).getByRole("columnheader", { name: "Invoice" })).toHaveStyle({
    position: "sticky",
    top: "0px",
    right: "0px",
  });
  expect(within(table).getAllByRole("columnheader")[0]).toHaveTextContent("Date & time (IST)");
  expect(within(table).getByRole("cell", { name: "₹125.00" })).not.toHaveStyle({
    position: "sticky",
  });
  expect(within(table).getByText("Example Wireless")).toBeVisible();
  expect(within(table).getByText("9876543210")).toBeVisible();
  expect(within(table).getByText("13245678…000036")).toHaveAttribute("title", id);
  expect(within(table).getByText(/IST$/)).toBeVisible();
  expect(within(table).getByText("₹125.00")).toBeVisible();
  expect(within(table).getByRole("button", { name: "Cancel" })).toBeVisible();
  fireEvent.click(within(entry).getByTestId(`recharge-today-invoice-${id}`));
  expect(onInvoice).toHaveBeenCalledWith(row);
  await act(async () => fireEvent.click(button("Copy transaction id")));
  expect(writeText).toHaveBeenCalledWith(id);
  Reflect.deleteProperty(navigator, "clipboard");
});

it("bounds long desktop cells and exposes the full reference ahead of Invoice", () => {
  const operator = "Very long operator name ".repeat(10).trim();
  const reference = "FULL-OPERATOR-REFERENCE-12345678901234567890";
  show(
    <ReportTable
      service="recharge"
      rows={[{ ...row, operator, reference }]}
      loading={false}
      onInvoice={vi.fn()}
    />,
  );
  const table = screen.getByRole("table", { name: "Report" });
  expect(within(table).getByText(operator)).toHaveStyle({
    maxWidth: "14rem",
    overflowWrap: "anywhere",
  });
  expect(within(table).getByText(reference).parentElement).toHaveAttribute("title", reference);
  expect(
    within(table)
      .getAllByRole("columnheader")
      .slice(-3)
      .map((header) => header.textContent),
  ).toEqual(["Transaction ID", "Operator ref.", "Invoice"]);
});

it("leads with amount, status, beneficiary and IST time, with full details one action away", async () => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("max-width"),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  );
  const onInvoice = vi.fn();
  const transfer: ReportRow = {
    ...row,
    service: "bc",
    kind: "transfer",
    beneficiaryName: "Fictional Beneficiary With a Long Name",
    accountNumber: "00001234567890000000000000",
    ifsc: "TEST0000001",
    reference: "FULL-BANK-REFERENCE-000000000000001",
  };
  show(
    <ReportTable
      testId="dmt-today"
      service="bc"
      rows={[transfer]}
      loading={false}
      pagination={pagination}
      onInvoice={onInvoice}
    />,
  );
  expect(screen.queryByRole("table")).toBeNull();
  const entry = within(screen.getByRole("list", { name: "Report" })).getByRole("listitem");
  expect(entry).toHaveAttribute("data-testid", `dmt-today-row-${id}`);
  const card = within(entry);
  expect(card.getByText("₹125.00")).toBeVisible();
  expect(card.getByText(transfer.beneficiaryName!, { selector: "p" })).toBeVisible();
  expect(card.getByText(/IST$/)).toBeVisible();
  expect(card.getByRole("button", { name: "Invoice" })).toBeVisible();
  expect(entry.parentElement).toHaveStyle({ overflowY: "auto" });
  const details = card.getByTestId(`dmt-today-details-${id}`);
  expect(details).toHaveTextContent("Show fields");
  expect(details.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(details);
  await waitFor(() => expect(details).toHaveTextContent("Hide fields"));
  expect(details.closest("details")).toHaveAttribute("open");
  for (const value of [id, transfer.accountNumber!, transfer.ifsc!, transfer.reference!])
    expect(card.getByText(value)).toBeVisible();
  fireEvent.click(card.getByRole("button", { name: "Invoice" }));
  expect(onInvoice).toHaveBeenCalledWith(transfer);
});

it("paginates by cursor and resets on changing the limit", async () => {
  await signIn();
  show(<TodayHistory service="recharge" />);
  expect(await screen.findAllByText("Example Mobile")).toHaveLength(25);
  expect(button("Previous page")).toBeDisabled();

  fireEvent.click(button("Next page"));
  await screen.findByText(/^Page 2 /);
  expect(await screen.findAllByText("Example Mobile")).toHaveLength(7);
  expect(requests[1]?.get("cursor")).toBeTruthy();
  expect(button("Next page")).toBeDisabled();

  fireEvent.click(button("Previous page"));
  expect(await screen.findAllByText("Example Mobile")).toHaveLength(25);
  await waitFor(() => expect(requests[2]?.has("cursor")).toBe(false));

  fireEvent.click(button("Next page"));
  await screen.findByText(/^Page 2 /);
  fireEvent.mouseDown(screen.getByRole("button", { name: /^Rows per page/ }));
  fireEvent.click(screen.getByRole("option", { name: "10" }));
  expect(await screen.findAllByText("Example Mobile")).toHaveLength(10);
  expect(screen.getByText(/^Page 1 /)).toBeVisible();
  expect(requests.at(-1)?.get("limit")).toBe("10");
  expect(requests.at(-1)?.has("cursor")).toBe(false);
  expect(
    requests.every((query) => query.get("from") === istToday() && query.get("to") === istToday()),
  ).toBe(true);
});

it("shows a Retry action after a blocking report load failure and recovers", async () => {
  await signIn();
  let broken = true;
  server.use(
    http.get(reportUrl, () =>
      broken
        ? HttpResponse.json({ code: "INTERNAL_ERROR", detail: "Service details" }, { status: 500 })
        : undefined,
    ),
  );
  show(<TodayHistory service="recharge" />);
  expect(screen.getByRole("table", { name: "Report" })).toHaveAttribute("aria-busy", "true");
  expect(await screen.findByText("Report unavailable")).toBeVisible();
  expect(screen.queryByText("Service details")).toBeNull();
  broken = false;
  fireEvent.click(button("Retry"));
  expect(await screen.findAllByText("Example Mobile")).toHaveLength(25);
  expect(screen.queryByText("Report unavailable")).toBeNull();
});

it("refreshes Today after the Transaction LIST invalidation sent by SSE", async () => {
  let operator = "Initial Wireless";
  server.use(
    http.get(reportUrl, () =>
      HttpResponse.json({
        service: "recharge",
        items: [{ ...row, state: "success", operator }],
        nextCursor: null,
        counts: { success: 1 },
      } satisfies ListReportApiResponse),
    ),
  );
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  show(<TodayHistory service="recharge" />, store);
  const table = await screen.findByRole("table", { name: "Report" });
  expect(await within(table).findByText("Initial Wireless")).toBeVisible();
  operator = "Updated Wireless";
  act(() => {
    store.dispatch(api.util.invalidateTags([{ type: "Transaction", id: "LIST" }]));
  });
  expect(await within(table).findByText("Updated Wireless")).toBeVisible();
  expect(within(table).getByRole("link", { name: "Open transaction" })).toHaveAttribute(
    "href",
    `/reports?service=recharge&period=today&search=${row.id}&transactionId=${row.id}`,
  );
  expect(requests).toHaveLength(2);
});

it("navigates to Reports client-side by default and honors a custom transactionHref", async () => {
  await signIn();
  function PathProbe() {
    const location = useLocation();
    return <div data-testid="location">{location.pathname + location.search}</div>;
  }
  const view = show(
    <>
      <PathProbe />
      <TodayHistory service="recharge" />
    </>,
    undefined,
    ["/recharge?tab=today"],
  );
  const link = (await screen.findAllByRole("link", { name: "Open transaction" }))[0]!;
  const target = link.getAttribute("href")!;
  expect(target).toMatch(/^\/reports\?service=recharge&period=today&/);
  fireEvent.click(link);
  expect(screen.getByTestId("location")).toHaveTextContent(target);
  view.unmount();

  show(
    <>
      <PathProbe />
      <TodayHistory
        service="aeps"
        transactionHref={({ id: txId }) => `/aeps?tab=today&transactionId=${txId}`}
      />
    </>,
    undefined,
    ["/aeps?tab=today"],
  );
  const inPlace = (await screen.findAllByRole("link", { name: "Open transaction" }))[0]!;
  const inPlaceTarget = inPlace.getAttribute("href")!;
  expect(inPlaceTarget).toMatch(/^\/aeps\?tab=today&transactionId=/);
  fireEvent.click(inPlace);
  expect(screen.getByTestId("location")).toHaveTextContent(inPlaceTarget);
});

it("searches row data even when the reference column is hidden", async () => {
  const operator = "Example Wireless";
  const rows: ReportRow[] = [
    { ...row, state: "success" },
    { ...row, id: "other", state: "success", operator, number: "9000000001" },
    { ...row, id: "third", state: "success", operator: "Another Provider" },
  ];
  rows[1] = { ...rows[1]!, reference: "FULL-OPERATOR-REFERENCE-1829" };
  show(
    <ReportTable
      service="recharge"
      rows={rows}
      loading={false}
      onInvoice={vi.fn()}
      pagination={pagination}
    />,
  );
  const search = screen.getByRole("searchbox", { name: "Search this page" });
  const table = within(screen.getByRole("table", { name: "Report" }));

  fireEvent.change(search, { target: { value: "  WIRELESS " } });
  expect(table.getAllByRole("row")).toHaveLength(3);
  expect(table.queryByText("Another Provider")).toBeNull();

  fireEvent.click(button("Compact rows"));
  expect(button("Compact rows")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button("Columns"));
  const column = screen.getByRole("menuitemcheckbox", { name: "Operator ref." });
  expect(column).toHaveAttribute("aria-checked", "true");
  fireEvent.click(column);
  expect(column).toHaveAttribute("aria-checked", "false");
  fireEvent.keyDown(column, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  fireEvent.change(search, { target: { value: "operator-reference-1829" } });
  expect(table.getByText("9000000001")).toBeVisible();

  fireEvent.change(search, { target: { value: "9876543210" } });
  expect(
    within(screen.getByRole("table", { name: "Report" })).queryByRole("columnheader", {
      name: "Operator ref.",
    }),
  ).toBeNull();
  fireEvent.change(search, { target: { value: id } });
  expect(within(screen.getByRole("table", { name: "Report" })).getAllByRole("row")).toHaveLength(2);
});

it("exports filtered rows with full IDs, account numbers, UTRs and escaped CSV values", async () => {
  const createObjectURL = vi.fn((_blob: Blob) => "blob:report");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = revokeObjectURL;
    },
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.download).toBe("settlement-report.csv");
  });
  const payout: ReportRow = {
    ...row,
    service: "settlement",
    kind: "payout",
    holderName: 'Example, "Agent"',
    accountNumber: "00001234567890",
    utr: "FULL-UTR-0000000000001",
    reference: "=1+1",
  };
  show(
    <ReportTable
      service="settlement"
      rows={[
        payout,
        ...Array.from({ length: 19 }, (_, index) => ({ ...payout, id: "page-one-" + index })),
        { ...payout, id: "page-two", utr: "EXCLUDE-NEXT-PAGE-UTR" },
      ]}
      loading={false}
      onInvoice={vi.fn()}
    />,
  );
  const timeout = vi.spyOn(globalThis, "setTimeout");
  fireEvent.click(button("Export this page"));

  expect(click).toHaveBeenCalledOnce();
  const blob = createObjectURL.mock.calls[0]?.[0];
  expect(blob?.type).toBe("text/csv;charset=utf-8");
  const csv = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob!);
  });
  const headers = within(screen.getByRole("table", { name: "Report" })).getAllByRole(
    "columnheader",
  );
  expect(csv.split("\r\n")[0]).toBe(
    headers
      .slice(0, -1)
      .map((header) => '"' + header.textContent + '"')
      .join(","),
  );
  for (const value of [
    id,
    "Date & time (IST)",
    "2026-11-19T19:40:00.000+05:30",
    payout.accountNumber,
    payout.utr,
    "125.00",
  ])
    expect(csv).toContain('"' + value + '"');
  expect(csv).toContain('"Example, ""Agent"""');
  expect(csv).toContain('"\'=1+1"');
  expect(csv).not.toContain("EXCLUDE-NEXT-PAGE-UTR");
  expect(csv).not.toContain('"Invoice"');
  // The blob URL is released later so the browser keeps the download name.
  const revoke = timeout.mock.calls.find(([, delay]) => delay === 30_000)?.[0] as () => void;
  timeout.mockRestore();
  expect(revokeObjectURL).not.toHaveBeenCalled();
  revoke();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
});

it("paginates a complete result set with an exact range and 10, 20 or 50 rows per page", () => {
  const rows = Array.from({ length: 134 }, (_, index) => ({ ...row, id: "id-" + index }));
  show(<ReportTable service="recharge" rows={rows} loading={false} onInvoice={vi.fn()} />);
  const nav = within(screen.getByRole("navigation", { name: "Report pagination" }));
  const pageSize = nav.getByRole("button", { name: /^Rows per page/ });
  fireEvent.mouseDown(pageSize);
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "10",
    "20",
    "50",
  ]);
  fireEvent.click(screen.getByRole("option", { name: "20" }));
  expect(nav.getByText("1–20 of 134")).toBeVisible();
  expect(nav.getByRole("button", { name: "Previous page" })).toBeDisabled();
  fireEvent.click(nav.getByRole("button", { name: "Next page" }));
  expect(nav.getByText("21–40 of 134")).toBeVisible();
  fireEvent.mouseDown(pageSize);
  fireEvent.click(screen.getByRole("option", { name: "50" }));
  expect(nav.getByText("1–50 of 134")).toBeVisible();
  fireEvent.click(nav.getByRole("button", { name: "Next page" }));
  fireEvent.click(nav.getByRole("button", { name: "Next page" }));
  expect(nav.getByText("101–134 of 134")).toBeVisible();
  expect(nav.getByRole("button", { name: "Next page" })).toBeDisabled();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "id-134" } });
  expect(screen.getByText("No matching records")).toBeVisible();
  expect(button("Export this page")).toBeDisabled();
});

it("uses range totals and delegates reference search, sorting and export", () => {
  const onSearch = vi.fn();
  const onSort = vi.fn();
  const onExport = vi.fn();
  show(
    <ReportTable
      service="recharge"
      rows={[row]}
      loading={false}
      pagination={{ ...pagination, total: 37 }}
      onInvoice={vi.fn()}
      range={{
        search: "bank",
        counts: { success: 37 },
        onSearch,
        sort: "amount",
        direction: "desc",
        onSort,
        exporting: false,
        onExport,
      }}
    />,
  );
  const search = screen.getByRole("searchbox", { name: "Search references" });
  expect(search).toHaveValue("bank");
  fireEvent.change(search, { target: { value: "  BANK-REF  " } });
  fireEvent.click(button("Search"));
  expect(onSearch).toHaveBeenCalledWith("BANK-REF");
  const amount = screen.getByRole("columnheader", { name: "Amount" });
  expect(amount).toHaveAttribute("aria-sort", "descending");
  fireEvent.click(within(amount).getByRole("button", { name: "Amount" }));
  expect(onSort).toHaveBeenCalledWith("amount", "asc");
  expect(button("Search")).toHaveClass("MuiButton-contained");
  expect(button("Columns")).toHaveClass("MuiButton-outlined");
  expect(button("Compact rows")).toHaveClass("MuiButton-outlined");
  const exportButton = button("Export CSV (all 37 results)");
  expect(exportButton).toHaveClass("MuiButton-outlined");
  expect(exportButton.parentElement).toBe(button("Columns").parentElement);
  expect(exportButton.parentElement).toBe(button("Compact rows").parentElement);
  fireEvent.click(button("Export CSV (all 37 results)"));
  expect(onExport).toHaveBeenCalledOnce();
});

it("keeps Today rows visible and puts progress on the refresh control", async () => {
  let refreshing = false;
  server.use(
    http.get(reportUrl, async () => {
      if (refreshing) await delay(120);
      return HttpResponse.json({
        service: "recharge",
        items: [{ ...row, operator: refreshing ? "Updated operator" : "Original operator" }],
        nextCursor: null,
      });
    }),
  );
  show(<TodayHistory service="recharge" />);
  expect(await screen.findByText("Original operator")).toBeVisible();
  refreshing = true;
  fireEvent.click(button("Refresh"));
  expect(await screen.findByRole("button", { name: "Refreshing…" })).toHaveAttribute(
    "aria-busy",
    "true",
  );
  expect(screen.getByText("Original operator")).toBeVisible();
  expect(await screen.findByText("Updated operator")).toBeVisible();
  expect(button("Refresh")).toBeEnabled();
});

it("uses a changed date range without reusing rows from the old query", async () => {
  server.use(
    http.get(reportUrl, async ({ request }) => {
      const from = new URL(request.url).searchParams.get("from");
      if (from === "2026-12-11") await delay(120);
      return HttpResponse.json({
        service: "recharge",
        items: [{ ...row, operator: from }],
        nextCursor: null,
      });
    }),
  );
  function Results() {
    const [from, setFrom] = useState("2026-12-10");
    const report = useReport({ service: "recharge", from, to: from });
    return (
      <>
        <button onClick={() => setFrom("2026-12-11")}>Change dates</button>
        <div>{report.loading ? "Loading" : report.rows[0]?.operator}</div>
      </>
    );
  }

  show(<Results />);
  expect(await screen.findByText("2026-12-10")).toBeVisible();
  fireEvent.click(button("Change dates"));
  expect(screen.getByText("Loading")).toBeVisible();
  expect(screen.queryByText("2026-12-10")).toBeNull();
  expect(await screen.findByText("2026-12-11")).toBeVisible();
  expect(requests.at(-1)?.get("to")).toBe("2026-12-11");
});

it("toggles aria-pressed state on the compact rows button", () => {
  show(
    <ReportTable
      testId="recharge-density-check"
      service="recharge"
      rows={[row]}
      loading={false}
      pagination={pagination}
      onInvoice={vi.fn()}
    />,
  );
  const toggle = screen.getByTestId("report-density");
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-pressed", "true");
});
