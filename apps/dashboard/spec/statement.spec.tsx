import { expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { apiUrl, open } from "./harness";
import { Component as Statement } from "../src/StatementPage";

const path = `${apiUrl}/portal/wallet/v1/wallet/statement`;
const firstEntry = () => within(screen.getByRole("table")).getByText("Wallet top-up");
const changeDate = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });

it("defaults to seven IST days and keeps presets and custom dates in browser history", async () => {
  const requests: URLSearchParams[] = [];
  const { router } = await open(Statement, {
    url: "/statement",
    handlers: [
      http.get(path, ({ request }) => {
        requests.push(new URL(request.url).searchParams);
      }),
    ],
  });
  await screen.findByRole("table");
  const initial = router.state.location.search;
  const defaultDates = new URLSearchParams(initial);
  expect(Date.parse(defaultDates.get("to")!) - Date.parse(defaultDates.get("from")!)).toBe(
    6 * 86_400_000,
  );
  expect(requests[0].get("from")).toBe(
    new Date(defaultDates.get("from") + "T00:00:00+05:30").toISOString(),
  );
  expect(requests[0].get("to")).toBe(
    new Date(defaultDates.get("to") + "T23:59:59.999+05:30").toISOString(),
  );
  fireEvent.click(screen.getByRole("tab", { name: "Today" }));
  expect(router.state.location.search).toBe(
    `?from=${defaultDates.get("to")}&to=${defaultDates.get("to")}`,
  );
  fireEvent.click(screen.getByRole("tab", { name: "This month" }));
  expect(new URLSearchParams(router.state.location.search).get("from")).toBe(
    defaultDates.get("to")!.slice(0, 8) + "01",
  );
  const month = router.state.location.search;

  fireEvent.click(screen.getByRole("tab", { name: "Custom" }));
  const monthDates = new URLSearchParams(month);
  expect(screen.getByLabelText(/From date/)).toHaveValue(monthDates.get("from"));
  expect(screen.getByLabelText(/To date/)).toHaveValue(monthDates.get("to"));
  changeDate(/From date/, "2026-11-05");
  changeDate(/To date/, "2026-11-10");
  fireEvent.click(screen.getByRole("button", { name: "Apply dates" }));
  expect(router.state.location.search).toBe("?from=2026-11-05&to=2026-11-10");
  expect(screen.getByLabelText(/From date/)).toHaveValue("2026-11-05");
  await act(() => router.navigate(-1));
  expect(router.state.location.search).toBe(month);
  expect(screen.getByRole("tab", { name: "This month" })).toHaveAttribute("aria-selected", "true");
});

it("restores a custom date range from the URL and rejects invalid drafts", async () => {
  const custom = "?from=2026-10-01&to=2026-10-31";
  const { router } = await open(Statement, { url: "/statement" + custom });
  expect(screen.getByLabelText(/From date/)).toHaveValue("2026-10-01");
  expect(screen.getByLabelText(/To date/)).toHaveValue("2026-10-31");
  expect(screen.getByLabelText(/From date/)).toHaveAttribute("autocomplete", "off");
  expect(screen.getByLabelText(/To date/)).toHaveAttribute("autocomplete", "off");
  changeDate(/To date/, "2026-11-01");
  fireEvent.click(screen.getByRole("button", { name: "Apply dates" }));
  expect(screen.getByRole("alert")).toHaveTextContent("up to 31 days");
  changeDate(/To date/, "2026-09-30");
  fireEvent.click(screen.getByRole("button", { name: "Apply dates" }));
  expect(screen.getByRole("alert")).toHaveTextContent("on or after the start date");
  expect(router.state.location.search).toBe(custom);
  await screen.findByRole("table");
});

it("appends another page, disables loading and reports the end", async () => {
  const requests: URLSearchParams[] = [];
  await open(Statement, {
    handlers: [
      http.get(path, async ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);
        if (params.has("cursor")) await delay(100);
      }),
    ],
  });
  await screen.findByRole("table");
  expect(firstEntry()).toBeVisible();
  expect(screen.queryByRole("link", { name: "Open transaction" })).toBeNull();
  const table = within(screen.getByRole("table"));
  expect(table.getByText("+₹5,000.00")).toBeVisible();
  expect(table.getByText("−₹299.00")).toBeVisible();
  expect(table.getAllByText(/IST/)).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(screen.getByRole("button", { name: "Loading more…" })).toBeDisabled();
  expect(await table.findByText("Opening transfer")).toBeVisible();
  expect(firstEntry()).toBeVisible();
  expect(screen.getByText("End of statement")).toBeVisible();
  expect(requests.map((params) => params.get("limit"))).toEqual(["25", "25"]);
  expect(requests.map((params) => params.get("cursor"))).toEqual([null, "second-page"]);
});

it("shows a loading skeleton and the statement empty state", async () => {
  await open(Statement, { statement: "empty" });
  expect(screen.getByRole("status", { name: "Loading statement" })).toBeVisible();
  expect(await screen.findByText("No entries in this period")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
});

it("shows when Core is unavailable and retries", async () => {
  await open(Statement, { statement: "server-error" });
  expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(
    "The wallet service is temporarily unavailable",
  );
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("table");
  await waitFor(() => expect(firstEntry()).toBeVisible());
});

it("sorts by amount from the desktop column and resets the loaded pages", async () => {
  const requests: URLSearchParams[] = [];
  const { router } = await open(Statement, {
    url: "/statement?from=2026-10-14&to=2026-10-14",
    handlers: [
      http.get(path, ({ request }) => {
        requests.push(new URL(request.url).searchParams);
      }),
    ],
  });
  const header = await screen.findByRole("columnheader", { name: "Amount" });
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  await waitFor(() => expect(requests.at(-1)?.has("cursor")).toBe(true));
  fireEvent.click(within(header).getByRole("button", { name: "Amount" }));
  const sortedHeader = await screen.findByRole("columnheader", { name: "Amount" });
  expect(sortedHeader).toHaveAttribute("aria-sort", "ascending");
  expect(requests.at(-1)?.get("sort")).toBe("amount");
  expect(requests.at(-1)?.has("cursor")).toBe(false);
  const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
  expect(rows.map((row) => within(row).getAllByRole("cell")[1]?.textContent)).toEqual([
    "Mobile recharge",
    "Wallet top-up",
    "Opening transfer",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(new URLSearchParams(router.state.location.search).get("sort")).toBe("amount");
  expect(new URLSearchParams(router.state.location.search).get("from")).not.toBe("2026-10-14");
  await act(() => router.navigate(-1));
  expect(new URLSearchParams(router.state.location.search).get("from")).toBe("2026-10-14");
});

it("exposes the labelled mobile Sort and Filter controls", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  try {
    const { router } = await open(Statement, {
      url: "/statement?from=2026-10-14&to=2026-10-14",
    });
    const sort = screen.getByRole("combobox", { name: "Sort" });
    expect(sort).toHaveValue("date/desc");
    fireEvent.change(sort, { target: { value: "date/asc" } });
    expect(new URLSearchParams(router.state.location.search).get("direction")).toBe("asc");
    const filter = screen.getByRole("button", { name: "Filter" });
    expect(filter).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(filter);
    expect(filter).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText(/From date/)).toHaveValue("2026-10-14");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("shows an Open transaction link only for rows with a transactionReference", async () => {
  const txnId = "11111111-1111-4111-8111-111111111111";
  await open(Statement, {
    url: "/statement?from=2026-11-10&to=2026-11-10",
    handlers: [
      http.get(path, () =>
        HttpResponse.json({
          items: [
            {
              id: "entry-linked",
              at: "2026-11-10T10:00:00Z",
              narration: "Mobile recharge",
              direction: "debit",
              amount: 29900,
              balanceAfter: 70100,
              transactionReference: txnId,
              service: "recharge",
            },
            {
              id: "entry-unlinked",
              at: "2026-11-10T09:00:00Z",
              narration: "Wallet top-up",
              direction: "credit",
              amount: 50000,
              balanceAfter: 100000,
              transactionReference: null,
              service: null,
            },
          ],
          nextCursor: null,
        }),
      ),
    ],
  });
  const table = within(await screen.findByRole("table"));
  const links = table.getAllByRole("link", { name: "Open transaction" });
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveAttribute(
    "href",
    `/reports?service=recharge&period=custom&from=2026-11-10&to=2026-11-10&search=${txnId}&transactionId=${txnId}`,
  );
});

it("masks Balance after by default, reveals the column with one eye and re-masks on navigation", async () => {
  const { router } = await open(Statement, {
    url: "/statement?from=2026-11-10&to=2026-11-10",
    handlers: [
      http.get(path, () =>
        HttpResponse.json({
          items: [
            {
              id: "e1",
              at: "2026-11-10T10:00:00Z",
              narration: "Mobile recharge",
              direction: "debit",
              amount: 29900,
              balanceAfter: 70100,
              transactionReference: null,
              service: null,
            },
          ],
          nextCursor: null,
        }),
      ),
    ],
  });
  const table = within(await screen.findByRole("table"));
  expect(table.getByText("₹ ••••")).toBeInTheDocument();
  expect(screen.queryByText(/701/)).not.toBeInTheDocument();
  const eye = screen.getByTestId("statement-balance-after-table-toggle");
  expect(screen.getAllByRole("button", { name: /balance after column/i })).toHaveLength(2);
  fireEvent.click(eye);
  expect(table.getByText(/701\.00/)).toBeInTheDocument();
  expect(table.queryByText("₹ ••••")).not.toBeInTheDocument();
  await act(() => router.navigate("/statement?from=2026-11-09&to=2026-11-09"));
  await waitFor(() => expect(screen.queryByText(/701\.00/)).not.toBeInTheDocument());
});

it("re-masks Balance after when the screen unmounts", async () => {
  const entry = {
    id: "e1",
    at: "2026-11-10T10:00:00Z",
    narration: "Mobile recharge",
    direction: "debit",
    amount: 29900,
    balanceAfter: 70100,
    transactionReference: null,
    service: null,
  };
  const handlers = [http.get(path, () => HttpResponse.json({ items: [entry], nextCursor: null }))];
  const first = await open(Statement, {
    url: "/statement?from=2026-11-10&to=2026-11-10",
    handlers,
  });
  await screen.findByRole("table");
  fireEvent.click(screen.getByTestId("statement-balance-after-table-toggle"));
  expect(screen.getAllByText(/701\.00/).length).toBeGreaterThan(0);
  first.unmount();
  await open(Statement, { url: "/statement?from=2026-11-10&to=2026-11-10", handlers });
  const table = within(await screen.findByRole("table"));
  expect(table.getByText("₹ ••••")).toBeInTheDocument();
});
