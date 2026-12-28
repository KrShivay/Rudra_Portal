import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { apiUrl, open } from "./harness";
import type { GetMeApiResponse } from "@rd/api-client";
import { istRange } from "@rd/history";
import { formatInr } from "@rd/ui";
import { Component as CommissionPage } from "../src/CommissionPage";
import { Component as RefundsPage } from "../src/RefundsPage";

async function choose(label: string, option: string) {
  fireEvent.mouseDown(screen.getByRole("button", { name: new RegExp(`^${label}\\b`) }));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

it("filters refunds by service and status and opens the original transaction in a read-only drawer", async () => {
  const { router } = await open(RefundsPage, { requireActive: true });
  const table = await screen.findByRole("table", { name: "Refunds" });
  expect(within(table).getByText("Refund pending")).toBeVisible();
  await choose("Service", "Recharge");
  await choose("Status", "Reversed");
  const params = new URLSearchParams(router.state.location.search);
  expect(params.get("service")).toBe("recharge");
  expect(params.get("status")).toBe("reversed");
  fireEvent.click(await screen.findByRole("button", { name: /^Details for refund/ }));
  const dialog = await screen.findByRole("dialog", { name: "Refund details" });
  expect(await within(dialog).findByText("SIM-RF-201")).toBeVisible();
  expect(within(dialog).getByText("00000000-0000-4000-8000-000000000200")).toBeVisible();
  expect(within(dialog).getByText("The partner reversed the payment.")).toBeVisible();
  expect(within(dialog).getByText("Credited to wallet (IST)")).toBeVisible();
  const original = within(dialog).getByRole("link", { name: "Open transaction" });
  const originalParams = new URL(original.getAttribute("href")!, "http://localhost").searchParams;
  expect(originalParams.get("search")).toBe("00000000-0000-4000-8000-000000000200");
  expect(originalParams.get("refundId")).toBeTruthy();
  expect(
    within(dialog).getByRole("link", { name: "Get help with this transaction" }),
  ).toHaveAttribute(
    "href",
    `/support?reference=${originalParams.get("refundId")}&service=recharge`,
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await choose("Status", "Refunded");
  expect(await screen.findByText("No refunds in this date range")).toBeVisible();
});

it("includes switched-off services in refund lookup", async () => {
  const requests: (string | null)[] = [];
  const { router } = await open(RefundsPage, {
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
          entitlements: [{ serviceCode: "recharge", enabled: false }],
        }),
      ),
      http.get(`${apiUrl}/portal/transactions/v1/refunds`, ({ request }) => {
        requests.push(new URL(request.url).searchParams.get("service"));
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    ],
  });
  await screen.findByText("No refunds in this date range");
  await choose("Service", "Recharge");
  await waitFor(() => expect(requests).toContain("recharge"));
  expect(new URLSearchParams(router.state.location.search).get("service")).toBe("recharge");
  fireEvent.mouseDown(screen.getByRole("button", { name: /^Service\b/ }));
  expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(2);
});

it("retries a refund list error and follows a cursor", async () => {
  const item = {
    id: "rf-page-one",
    service: "recharge",
    status: "pending",
    amount: 100,
    requestedAt: new Date().toISOString(),
  };
  const requests: Array<string | null> = [];
  await open(RefundsPage, {
    requireActive: true,
    handlers: [
      http.get(
        `${apiUrl}/portal/transactions/v1/refunds`,
        () => HttpResponse.json({}, { status: 500 }),
        {
          once: true,
        },
      ),
      http.get(`${apiUrl}/portal/transactions/v1/refunds`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        requests.push(cursor);
        return HttpResponse.json(
          cursor
            ? { items: [{ ...item, id: "rf-page-two", status: "released" }], nextCursor: null }
            : { items: [item], nextCursor: "page-two" },
        );
      }),
    ],
  });
  expect(await screen.findByText("Refunds unavailable")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  fireEvent.click(await screen.findByRole("button", { name: "Next" }));
  expect(await screen.findByText("Hold released")).toBeVisible();
  expect(screen.getByText("Page 2")).toBeVisible();
  expect(requests).toEqual([null, "page-two"]);
});

it("shows commission and charge slabs and uses the selected IST earnings window", async () => {
  const requests: Array<ReturnType<typeof istRange>> = [];
  await open(CommissionPage, {
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/commission/v1/commission/earnings`, ({ request }) => {
        const filters = new URL(request.url).searchParams;
        const range = { from: filters.get("from")!, to: filters.get("to")! };
        requests.push(range);
        return HttpResponse.json({
          ...range,
          earned: 125,
          items: [{ service: "bbps", earned: 125, transactionCount: 1 }],
        });
      }),
    ],
  });
  expect(await screen.findByRole("table", { name: "Bill payments slabs" })).toBeVisible();
  expect(screen.getByText("0.3%")).toBeVisible();
  expect(screen.getAllByText("Gross amount before any applicable TDS.")).toHaveLength(2);
  expect(screen.getByText("GST at 18% is added to the charge.")).toBeVisible();
  expect(
    within(await screen.findByRole("table", { name: "Earnings by service" })).getByText(
      formatInr(1.25),
    ),
  ).toBeVisible();
  expect(requests[0]).toEqual(istRange("today"));
  fireEvent.click(screen.getByRole("tab", { name: "This month" }));
  await waitFor(() => expect(requests.at(-1)).toEqual(istRange("thisMonth")));
  fireEvent.click(screen.getByRole("tab", { name: "Custom" }));
  fireEvent.change(screen.getByLabelText("From date (IST)", { exact: false }), {
    target: { value: "2026-02-01" },
  });
  fireEvent.change(screen.getByLabelText("To date (IST)", { exact: false }), {
    target: { value: "2026-01-01" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply dates" }));
  expect(screen.getByText("The end date must be on or after the start date.")).toBeVisible();
  fireEvent.change(screen.getByLabelText("To date (IST)", { exact: false }), {
    target: { value: "2026-02-10" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply dates" }));
  await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-02-01", to: "2026-02-10" }));
});
