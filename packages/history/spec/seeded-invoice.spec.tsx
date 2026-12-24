import type { ListReportApiResponse } from "@rd/api-client";
import { screen, within } from "@testing-library/react";
import { apiUrl, server, show, signIn } from "./harness";
import { expect, it, vi } from "vitest";
import { InvoiceDialog } from "../src";

it.each([
  ["recharge", "Payment receipt", "number"],
  ["bbps", "Payment receipt", "account"],
  ["bc", "Payment receipt", "accountNumber"],
  ["aeps", "Payment receipt", "customerMobile"],
] as const)(
  "renders the receipt for a seeded %s report row",
  async (service, title, numberField) => {
    const now = Date.now();
    const day = (offset: number) =>
      new Date(now + 330 * 60_000 + offset).toISOString().slice(0, 10);
    await signIn();
    const query = new URLSearchParams({
      service,
      state: "success",
      from: day(-86_400_000),
      to: day(86_400_000),
    });
    const response = await fetch(`${apiUrl}/portal/reports/v1/reports?${query}`);
    expect(response.status).toBe(200);
    const { items } = (await response.json()) as ListReportApiResponse;
    expect(items[0]).toMatchObject({ service, state: "success" });
    const row = items[0]!;

    show(<InvoiceDialog service={service} id={row.id} onClose={vi.fn()} />);
    const receipt = within(await screen.findByRole("article", { name: title }));
    expect(receipt.getByText(row[numberField]!)).toBeVisible();
    expect(receipt.getByText(row.reference!)).toBeVisible();
  },
);

it.each([
  ["dynamic_qr", "dynamic-qr", "Payment receipt"],
  [undefined, "collections", "Payment receipt"],
] as const)("routes a seeded UPI report row with kind %s to %s", async (kind, route, title) => {
  const originalUrl = window.location.href;
  window.history.replaceState(null, "", "?apiMockScenario=dynamic-qr-reports");
  try {
    await signIn();
  } finally {
    window.history.replaceState(null, "", originalUrl);
  }
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const query = new URLSearchParams({ service: "upi", from: today, to: today });
  const response = await fetch(`${apiUrl}/portal/reports/v1/reports?${query}`);
  expect(response.ok).toBe(true);
  const { items } = (await response.json()) as ListReportApiResponse;
  const row = items.find((item) => item.kind === kind)!;
  expect(row).toMatchObject({ service: "upi", state: "success" });

  const requests: string[] = [];
  const record = ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/portal/upi/v1/")) requests.push(pathname);
  };
  server.events.on("request:start", record);
  try {
    show(<InvoiceDialog service="upi" row={row} onClose={vi.fn()} />);
    const dialog = within(await screen.findByRole("dialog", { name: title }));
    expect(dialog.getByText(row.utr!)).toBeVisible();
    if (row.customerMobile) expect(dialog.getByText(row.customerMobile)).toBeVisible();
    else expect(dialog.queryByText("Customer mobile")).toBeNull();
    expect(requests).toEqual([`/portal/upi/v1/${route}/${row.id}`]);
  } finally {
    server.events.removeListener("request:start", record);
  }
});
