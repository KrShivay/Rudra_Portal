import type { ListReportApiResponse, ListReportApiArg } from "@rd/api-client";
import { fireEvent, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { apiUrl, server, show } from "./harness";
import { istToday, ServiceContextPanel, type ReportRow } from "../src";

const reports = apiUrl + "/portal/reports/v1/reports";
const row: ReportRow = {
  id: "99000000-0000-4000-8000-000000000001",
  service: "bc",
  kind: "transfer",
  amount: 12500,
  total: 12500,
  state: "success",
  reasonCode: null,
  reference: null,
  createdAt: "2026-11-19T07:10:00.000Z",
  completedAt: null,
};

it("omits repeated balances and shows rules and service totals with the most recent transactions", async () => {
  const query = vi.fn<(query: URLSearchParams) => void>();
  server.use(
    http.get(reports, ({ request }) => {
      query(new URL(request.url).searchParams);
      return HttpResponse.json<ListReportApiResponse>({
        service: "bc",
        items: [
          row,
          { ...row, id: "second", state: "pending", amount: 1000 },
          { ...row, id: "third", state: "failed" },
        ],
        nextCursor: null,
        counts: { success: 3 },
      });
    }),
  );
  show(
    <ServiceContextPanel
      service="bc"
      balance={{ available: 256000, held: 12000 }}
      rules={[["Daily remaining", "₹1,000.00"]]}
      todayTotals={{ volume: 85000, count: 3 }}
      recentLimit={2}
    />,
  );
  const panel = within(screen.getByRole("region", { name: "Service overview" }));
  expect(panel.getByRole("status", { name: "Loading recent transactions" })).toBeVisible();
  for (const value of ["Daily remaining", "₹1,000.00", "₹850.00", "3"])
    expect(panel.getByText(value)).toBeVisible();
  expect(panel.queryByText("Available balance")).toBeNull();
  expect(panel.queryByText("Held ₹120.00")).toBeNull();
  expect(panel.getByRole("link", { name: "View all" })).toHaveAttribute(
    "href",
    "/reports?service=bc",
  );
  const items = within(await panel.findByRole("list")).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(within(items[0]!).getByText("Success")).toBeVisible();
  expect(within(items[0]!).getByText("₹125.00")).toBeVisible();
  expect(within(items[1]!).getByText("Pending")).toBeVisible();
  expect(panel.queryByText("Failed")).toBeNull();
  const params = query.mock.lastCall?.[0];
  expect(Object.fromEntries(params!)).toMatchObject({
    service: "bc",
    to: istToday(),
    limit: "10",
  } satisfies Partial<Record<keyof ListReportApiArg, string>>);
  expect(Date.parse(params!.get("to")!) - Date.parse(params!.get("from")!)).toBe(30 * 86_400_000);
});

it("shows an empty recent state and keeps the Reports link available", async () => {
  server.use(
    http.get(reports, () =>
      HttpResponse.json<ListReportApiResponse>({
        service: "credit",
        items: [],
        nextCursor: null,
        counts: { success: 0 },
      }),
    ),
  );
  show(<ServiceContextPanel service="credit" />);
  expect(await screen.findByText("No recent transactions")).toBeVisible();
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute(
    "href",
    "/reports?service=credit",
  );
});

it("collapses the panel body under a native disclosure on mobile", async () => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("max-width"),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  );
  show(
    <ServiceContextPanel service="bbps" recentLimit={0} rules={[["Minimum amount", "₹1.00"]]} />,
  );
  const summary = screen.getByText("Service details");
  const details = summary.closest("details");
  expect(details).toBeTruthy();
  expect(details).not.toHaveAttribute("open");
  summary.click();
  expect(details).toHaveAttribute("open");
  expect(screen.getByText("Minimum amount")).toBeVisible();
});

it("masks the projected balance until the agent reveals it", async () => {
  server.use(
    http.get(apiUrl + "/portal/wallet/v1", () =>
      HttpResponse.json({ available: 256000, held: 12000, balance: 268000 }),
    ),
  );
  show(
    <ServiceContextPanel
      balance={{ available: 256000, held: 12000 }}
      payment={{ preview: { label: "After this payment", delta: -10000 } }}
      recentLimit={0}
    />,
  );
  const preview = screen.getByText(/After this payment/);
  expect(preview).not.toHaveTextContent("2,460");
  fireEvent.click(within(preview).getByRole("button", { name: "Show balance" }));
  expect(preview).toHaveTextContent("₹2,460.00");
  expect(screen.queryByText("Available balance")).toBeNull();
});

it("opens the activity in the page when asked and leaves new-tab clicks to the link", () => {
  const onViewAll = vi.fn();
  show(
    <ServiceContextPanel
      activity={{ href: "/upi?tab=history", items: [], failed: false, retry: vi.fn(), onViewAll }}
      rules={[
        ["Daily remaining", "₹1,000.00", "highlight"],
        ["QR valid for", "2 min", "other"],
      ]}
    />,
  );
  const link = screen.getByRole("link", { name: "View all" });
  expect(link).toHaveAttribute("href", "/upi?tab=history");
  expect(fireEvent.click(link)).toBe(false);
  expect(onViewAll).toHaveBeenCalledTimes(1);
  fireEvent.click(link, { metaKey: true });
  expect(onViewAll).toHaveBeenCalledTimes(1);
  expect(screen.getByText("QR valid for").closest("dl")).not.toBe(
    screen.getByText("Daily remaining").closest("dl"),
  );
});
