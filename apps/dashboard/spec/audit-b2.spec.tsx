import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { apiUrl, open } from "./harness";
import { RecentTransactions } from "../src/RecentTransactions";
import { TransactionDetails } from "../src/TransactionDetails";
import { Component as Reports } from "../src/ReportsPage";
import { Component as Refunds } from "../src/RefundsPage";

const item = {
  id: "tx-one",
  service: "bc" as const,
  amount: 100,
  state: "success" as const,
  createdAt: new Date().toISOString(),
};
it("identifies a failed mobile lookup honestly, retries it and limits empty claims to recent activity", async () => {
  const view = await open(
    () => (
      <RecentTransactions
        compact
        items={Array.from({ length: 6 }, (_, i) => ({
          ...item,
          id: `tx-${i}`,
          state: i === 5 ? "pending" : "success",
        }))}
      />
    ),
    {
      handlers: [http.get(`${apiUrl}/v1/reports`, () => HttpResponse.json({}, { status: 500 }))],
    },
  );
  const list = await screen.findByRole("list", { name: "Recent transactions" });
  expect(await within(list).findAllByText(/Customer details unavailable/)).toHaveLength(5);
  expect(list).not.toHaveTextContent("•••• tx-");
  expect(
    await within(list).findAllByRole("button", { name: "Retry customer details" }),
  ).toHaveLength(5);
  expect(within(list).getAllByRole("link", { name: "Open transaction" })[0]).toHaveAttribute(
    "href",
    "/dmt?tab=today&transactionId=tx-0",
  );
  fireEvent.click(screen.getByRole("tab", { name: "Pending recent (0)" }));
  expect(screen.getByText("No pending recent transactions")).toBeVisible();
  expect(screen.getByRole("link", { name: "Review more transactions in Reports" })).toHaveAttribute(
    "href",
    "/reports",
  );
  view.unmount();
});
it.each(["bc", "aeps"] as const)(
  "offers reference-only %s help and a known refund return link",
  async (service) => {
    await open(() => <TransactionDetails id={item.id} refundId="refund-one" onClose={vi.fn()} />, {
      handlers: [
        http.get(`${apiUrl}/v1/transactions/:id`, () =>
          HttpResponse.json({
            ...item,
            service,
            updatedAt: item.createdAt,
          }),
        ),
      ],
    });
    const dialog = await screen.findByRole("dialog", { name: "Transaction details" });
    expect(
      await within(dialog).findByRole("link", { name: "Get help with this transaction" }),
    ).toHaveAttribute("href", `/support?reference=tx-one&service=${service}`);
    expect(
      within(dialog).getByRole("link", { name: "View related refund or reversal" }),
    ).toHaveAttribute("href", "/refunds?refundId=refund-one");
  },
);

it.each(["bc", "aeps"] as const)(
  "links today's %s report entries to the exact transaction",
  async (service) => {
    await open(Reports, {
      url: `/reports?service=${service}&period=today`,
      requireActive: true,
      handlers: [
        http.get(`${apiUrl}/v1/reports`, () =>
          HttpResponse.json({
            items: [{ ...item, service }],
            nextCursor: null,
            counts: { success: 1, pending: 0, failed: 0, reversed: 0 },
          }),
        ),
      ],
    });
    expect(await screen.findByRole("link", { name: "Open transaction" })).toHaveAttribute(
      "href",
      `/${service === "bc" ? "dmt" : "aeps"}?tab=today&transactionId=tx-one`,
    );
  },
);

it("recovers missing mobile customer details after retry", async () => {
  await open(() => <RecentTransactions compact items={[item]} />, {
    handlers: [
      http.get(`${apiUrl}/v1/reports`, () => HttpResponse.json({}, { status: 503 }), {
        once: true,
      }),
      http.get(`${apiUrl}/v1/reports`, () =>
        HttpResponse.json({
          items: [{ ...item, accountNumber: "1234567890" }],
          nextCursor: null,
        }),
      ),
    ],
  });
  fireEvent.click(await screen.findByRole("button", { name: "Retry customer details" }));
  expect(await screen.findByText(/•••• 7890/)).toBeVisible();
  expect(screen.queryByText(/Customer details unavailable/)).toBeNull();
});

it("follows a refund to its original transaction and back, including browser navigation", async () => {
  function Records() {
    return useLocation().pathname === "/refunds" ? <Refunds /> : <Reports />;
  }
  const { router } = await open(Records, {
    url: "/refunds?refundId=refund-one",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/v1/refunds/refund-one`, () =>
        HttpResponse.json({
          id: "refund-one",
          service: item.service,
          status: "released",
          amount: item.amount,
          requestedAt: item.createdAt,
          reason: "Hold released",
          refundReference: null,
          creditedAt: item.createdAt,
          originalTransaction: item,
        }),
      ),
      http.get(`${apiUrl}/v1/transactions/${item.id}`, () =>
        HttpResponse.json({
          ...item,
          updatedAt: item.createdAt,
        }),
      ),
    ],
  });
  expect(
    await screen.findByText("Held funds are available again; no refund was credited."),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "Open transaction" }));
  const details = await screen.findByRole("dialog", { name: "Transaction details" });
  const back = await within(details).findByRole("link", {
    name: "View related refund or reversal",
  });
  fireEvent.click(back);
  expect(await screen.findByRole("dialog", { name: "Refund details" })).toBeVisible();
  await act(async () => {
    await router.navigate(-1);
  });
  expect(await screen.findByRole("dialog", { name: "Transaction details" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(new URLSearchParams(router.state.location.search).has("transactionId")).toBe(false);
});

it.each(["bc", "aeps"] as const)(
  "links Home activity to the exact %s transaction",
  async (service) => {
    await open(() => <RecentTransactions compact items={[{ ...item, service }]} />);
    expect(await screen.findByRole("link", { name: "Open transaction" })).toHaveAttribute(
      "href",
      `/${service === "bc" ? "dmt" : "aeps"}?tab=today&transactionId=tx-one`,
    );
  },
);

it("shows relatedRefundReference as a link when present", async () => {
  await open(() => <TransactionDetails id={item.id} refundId="core-rev-99" onClose={vi.fn()} />, {
    handlers: [
      http.get(`${apiUrl}/v1/transactions/:id`, () =>
        HttpResponse.json({
          ...item,
          service: "recharge",
          state: "reversed",
          updatedAt: item.createdAt,
          relatedRefundId: "core-rev-99",
          relatedRefundReference: "SIM-RF-99",
        }),
      ),
    ],
  });
  const dialog = await screen.findByRole("dialog", { name: "Transaction details" });
  expect(await within(dialog).findByRole("link", { name: "SIM-RF-99" })).toHaveAttribute(
    "href",
    "/refunds?refundId=core-rev-99",
  );
  expect(
    within(dialog).queryByRole("link", { name: "View related refund or reversal" }),
  ).toBeNull();
  const refundLinks = within(dialog)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/refunds"));
  expect(refundLinks).toHaveLength(1);
});
