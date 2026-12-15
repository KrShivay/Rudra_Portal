import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { api, createApiStore } from "@rd/api-client";
import { ThemeProvider } from "@rd/ui";
import { istToday, PaymentReports, ServicePaymentResult, type ServicePaymentRecord } from "../src";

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

afterEach(() => {
  vi.restoreAllMocks();
});

type Row = { id: string; status: "pending" | "success" | "failed"; label: string };

it("queries today's IST date and paginates with cursors", () => {
  const refetch = vi.fn();
  const today = istToday();
  const calls: Array<{ from: string; to: string; cursor?: string }> = [];

  render(
    <MemoryRouter>
      <ThemeProvider>
        <PaymentReports<Row>
          title="Today’s payments"
          tableLabel="Sample reports"
          columns={[{ key: "label", label: "Item", render: (item) => item.label }]}
          useQuery={(arg) => {
            calls.push(arg);
            return {
              currentData: {
                items: [{ id: arg.cursor ? "row-2" : "row-1", status: "success", label: "Item A" }],
                nextCursor: arg.cursor ? null : "cur-2",
              },
              isError: false,
              isFetching: false,
              refetch,
            };
          }}
          renderAction={(item, open) => <button onClick={() => open(item)}>Invoice</button>}
          renderDetail={(item, { close }) => (
            <div role="dialog" aria-label="Detail">
              {item.id}
              <button onClick={close}>Close</button>
            </div>
          )}
        />
      </ThemeProvider>
    </MemoryRouter>,
  );

  expect(screen.getByRole("table", { name: "Sample reports" })).toBeVisible();
  expect(calls.at(-1)).toMatchObject({ from: today, to: today });
  expect(screen.queryByLabelText("From date (IST)")).toBeNull();
  expect(screen.queryByLabelText("Status")).toBeNull();

  const pagination = within(screen.getByRole("navigation", { name: "Report pagination" }));
  const next = pagination.getByRole("button", { name: "Next page" });
  const previous = pagination.getByRole("button", { name: "Previous page" });
  expect(pagination.getByText("Page 1 · 1–1")).toHaveAttribute("aria-live", "polite");
  expect(previous).toBeDisabled();
  fireEvent.click(next);
  expect(calls.at(-1)?.cursor).toBe("cur-2");
  expect(pagination.getByText(/^Page 2 · \d+–\d+ of \d+$/)).toBeVisible();
  expect(next).toBeDisabled();
  fireEvent.click(previous);
  expect(calls.at(-1)?.cursor).toBeUndefined();

  fireEvent.click(screen.getByRole("button", { name: "Invoice" }));
  expect(screen.getByRole("dialog", { name: "Detail" })).toHaveTextContent("row-1");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog", { name: "Detail" })).toBeNull();
});

it("polls a pending payment until settled, invalidates cache tags, and renders the receipt", async () => {
  const store = createApiStore({ apiUrl: "http://localhost:3001", onUnauthorized: vi.fn() });
  const dispatchSpy = vi.spyOn(store, "dispatch");
  const initial: ServicePaymentRecord = {
    id: "pay-1",
    status: "pending",
    amount: 10_000,
    fee: 200,
    total: 10_200,
    providerRef: null,
    reason: null,
    createdAt: "2026-11-20T10:00:00.000Z",
    completedAt: null,
  };
  let settled = false;

  const view = render(
    <Provider store={store}>
      <ThemeProvider>
        <ServicePaymentResult
          initial={initial}
          onClose={vi.fn()}
          tag="Cms"
          useGetQuery={() => ({
            currentData: settled
              ? {
                  ...initial,
                  status: "success",
                  providerRef: "REF-1",
                  completedAt: "2026-11-20T10:00:05.000Z",
                }
              : initial,
          })}
          paymentTitle="Cash collection payment"
          receiptTitle="Cash collection receipt"
          referenceLabel="Provider reference"
          declinedMessage="The biller declined this payment."
          receiptRows={() => [{ label: "Biller", value: "Example Finance" }]}
        />
      </ThemeProvider>
    </Provider>,
  );

  expect(screen.getByRole("dialog", { name: "Cash collection payment" })).toBeVisible();
  expect(screen.getByText(/Payment is processing/)).toBeVisible();

  settled = true;
  act(() => {
    view.rerender(
      <Provider store={store}>
        <ThemeProvider>
          <ServicePaymentResult
            initial={initial}
            onClose={vi.fn()}
            tag="Cms"
            useGetQuery={() => ({
              currentData: {
                ...initial,
                status: "success",
                providerRef: "REF-1",
                completedAt: "2026-11-20T10:00:05.000Z",
              },
            })}
            paymentTitle="Cash collection payment"
            receiptTitle="Cash collection receipt"
            referenceLabel="Provider reference"
            declinedMessage="The biller declined this payment."
            receiptRows={() => [{ label: "Biller", value: "Example Finance" }]}
          />
        </ThemeProvider>
      </Provider>,
    );
  });

  await waitFor(() =>
    expect(dispatchSpy).toHaveBeenCalledWith(
      api.util.invalidateTags(["Cms", { type: "Transaction", id: "LIST" }]),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Invoice" }));
  expect(screen.getByRole("dialog", { name: "Cash collection receipt" })).toBeVisible();
  expect(screen.getByText("Example Finance")).toBeVisible();
  expect(screen.getByText("REF-1")).toBeVisible();
});

it("shows a status check alert and Check status button when pending polling fails, clearing on recovery", async () => {
  const store = createApiStore({ apiUrl: "http://localhost:3001", onUnauthorized: vi.fn() });
  const initial: ServicePaymentRecord = {
    id: "pay-2",
    status: "pending",
    amount: 10_000,
    fee: 200,
    total: 10_200,
    providerRef: null,
    reason: null,
    createdAt: "2026-11-20T10:00:00.000Z",
    completedAt: null,
  };
  let isError = true;
  let currentData: ServicePaymentRecord = initial;
  const refetch = vi.fn(() => {
    isError = false;
    currentData = {
      ...initial,
      status: "success",
      providerRef: "REF-2",
      completedAt: "2026-11-20T10:00:05.000Z",
    };
    view.rerender(renderNode());
  });
  const renderNode = () => (
    <Provider store={store}>
      <ThemeProvider>
        <ServicePaymentResult
          initial={initial}
          onClose={vi.fn()}
          tag="Cms"
          useGetQuery={() => ({ currentData, isError, isFetching: false, refetch })}
          paymentTitle="Cash collection payment"
          receiptTitle="Cash collection receipt"
          referenceLabel="Provider reference"
          declinedMessage="The biller declined this payment."
          receiptRows={() => [{ label: "Biller", value: "Example Finance" }]}
        />
      </ThemeProvider>
    </Provider>
  );

  const view = render(renderNode());
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Couldn't get the latest status. Check again before retrying.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(refetch).toHaveBeenCalledOnce();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("button", { name: "Check status" })).toBeNull();
  expect(screen.getByRole("button", { name: "Invoice" })).toBeVisible();
});
