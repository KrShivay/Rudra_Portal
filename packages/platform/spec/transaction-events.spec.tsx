import { act, renderHook, waitFor } from "@testing-library/react";
import { api, createApiStore, setGeoFix, type TransactionView } from "@rd/api-client";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { PropsWithChildren } from "react";
import { Provider } from "react-redux";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { ConfigProvider, useTransactionEvents } from "../src/index";
import type { Session } from "../src/session";

let session: Session;
vi.mock("../src/session", () => ({ useSession: () => session }));

const apiUrl = "https://api.example.test";
const config = { apiUrl, remotes: {}, flags: {} };
const timestamp = "2026-11-18T00:00:00.000Z";
const view: TransactionView = {
  id: "00000000-0000-4000-8000-000000000001",
  service: "recharge",
  amount: 500,
  state: "pending",
  reason: null,
  partnerRef: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: null,
  reversedAt: null,
};
const active = (epoch: number): Session => ({
  status: "active",
  epoch,
  agent: {
    id: "agent",
    agentCode: "10000001",
    mobile: "9000000001",
    name: "Fictional",
    role: "agent",
    entitlements: [],
    required: [],
    moneyBlockedUntil: null,
    termsAccepted: true,
  },
  required: [],
  moneyBlockedUntil: null,
});
const detail = vi.fn(() => HttpResponse.json(view));
const list = vi.fn(() => HttpResponse.json({ items: [], nextCursor: null }));
const wallet = vi.fn(() => HttpResponse.json({ available: 5000 }));
const home = vi.fn(() => HttpResponse.json({ recentTransactions: [] }));
const server = setupServer(
  http.get(`${apiUrl}/portal/transactions/v1/transactions/${view.id}`, detail),
  http.get(`${apiUrl}/portal/wallet/v1/wallet/statement`, list),
  http.get(`${apiUrl}/portal/wallet/v1/wallet`, wallet),
  http.get(`${apiUrl}/portal/dashboard/v1/home`, home),
);

class FakeEventSource extends EventTarget {
  static instances: FakeEventSource[] = [];
  open() {
    this.onopen?.();
  }
  fail() {
    this.onerror?.();
  }
  frame(data: string, event = "transaction") {
    this.dispatchEvent(new MessageEvent(event, { data }));
  }
  onopen?: () => void;
  onerror?: () => void;
  close = vi.fn();
  constructor(
    readonly url: string,
    readonly options: EventSourceInit,
  ) {
    super();
    FakeEventSource.instances.push(this);
  }
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  FakeEventSource.instances = [];
  session = active(1);
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
afterAll(() => server.close());

function renderEvents(callback = vi.fn()) {
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const hook = renderHook(() => useTransactionEvents(callback), {
    wrapper: ({ children }: PropsWithChildren) => (
      <ConfigProvider config={config}>
        <Provider store={store}>{children}</Provider>
      </ConfigProvider>
    ),
  });
  return { ...hook, store, callback };
}
const streams = () => FakeEventSource.instances;

it("opens only when active, reconnects on epoch change and stops on logout or unmount", () => {
  vi.useFakeTimers();
  session = { status: "pending_2fa", methods: ["otp"] };
  const { result, rerender, unmount } = renderEvents();
  expect(streams()).toHaveLength(0);
  expect(result.current.status).toBe("closed");
  session = active(1);
  rerender();
  const [first] = streams();
  expect(first.url).toBe(apiUrl + "/portal/transactions/v1/transactions/events");
  expect(first.options).toEqual({ withCredentials: true });
  expect(result.current.status).toBe("connecting");
  act(() => first.open());
  expect(result.current.status).toBe("open");
  session = active(2);
  rerender();
  expect(first.close).toHaveBeenCalledOnce();
  expect(streams()).toHaveLength(2);
  const second = streams()[1];
  session = { status: "anonymous", notice: "logged_out" };
  rerender();
  expect(result.current.status).toBe("closed");
  expect(second.close).toHaveBeenCalledOnce();
  session = active(3);
  rerender();
  act(() => streams()[2].fail());
  unmount();
  act(() => vi.advanceTimersByTime(60_000));
  expect(streams()).toHaveLength(3);
});

it("never puts coordinates in the EventSource URL even when a geo fix is set", () => {
  setGeoFix({
    latitude: 12.9716,
    longitude: 77.5946,
    accuracyM: 20,
    fixAt: 1,
    precision: "precise",
  });
  try {
    session = active(1);
    renderEvents();
    expect(streams()[0].url).toBe(apiUrl + "/portal/transactions/v1/transactions/events");
  } finally {
    setGeoFix(null);
  }
});

it("backs off from 1s to 30s and resets the delay after a successful open", () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const { result } = renderEvents();
  for (const delay of [1000, 2000, 5000, 10_000, 30_000, 30_000]) {
    const before = streams().length;
    const stream = streams().at(-1)!;
    act(() => stream.fail());
    expect(stream.close).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(delay - 1));
    expect(streams()).toHaveLength(before);
    act(() => vi.advanceTimersByTime(1));
    expect(streams()).toHaveLength(before + 1);
  }
  const latest = streams().at(-1)!;
  act(() => latest.open());
  act(() => latest.fail());
  expect(result.current.status).toBe("connecting");
  act(() => vi.advanceTimersByTime(1000));
  expect(streams()).toHaveLength(8);
});

it("pauses after one minute hidden and reconnects when visible", () => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "visibilityState", "get");
  const { result } = renderEvents();
  const [stream] = streams();
  act(() => stream.open());
  visibility.mockReturnValue("hidden");
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  act(() => vi.advanceTimersByTime(59_999));
  expect(stream.close).not.toHaveBeenCalled();
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  act(() => vi.advanceTimersByTime(1));
  expect(stream.close).toHaveBeenCalledOnce();
  expect(result.current.status).toBe("closed");
  act(() => vi.advanceTimersByTime(60_000));
  expect(streams()).toHaveLength(1);
  visibility.mockReturnValue("visible");
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(streams()).toHaveLength(2);
});

it("refetches subscribed detail and statement queries after reconnect", async () => {
  detail.mockClear();
  list.mockClear();
  const { store, rerender } = renderEvents();
  const detailQuery = store.dispatch(api.endpoints.getTransaction.initiate({ id: view.id }));
  const listQuery = store.dispatch(
    api.endpoints.getWalletStatement.initiate({ from: "2026-11-18", to: "2026-11-19" }),
  );
  await Promise.all([detailQuery, listQuery]);
  act(() => streams()[0].open());
  await waitFor(() => {
    expect(detail).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledTimes(2);
  });
  session = active(2);
  rerender();
  act(() => streams()[1].open());
  await waitFor(() => {
    expect(detail).toHaveBeenCalledTimes(3);
    expect(list).toHaveBeenCalledTimes(3);
  });
  detailQuery.unsubscribe();
  listQuery.unsubscribe();
  store.dispatch(api.util.resetApiState());
});

it("ignores malformed frames and upserts valid transaction details", async () => {
  const { callback, store } = renderEvents();
  const [stream] = streams();
  act(() => {
    stream.open();
    stream.frame("{");
    stream.frame(JSON.stringify({ ...view, amount: "500" }));
  });
  const select = api.endpoints.getTransaction.select({ id: view.id });
  expect(callback).not.toHaveBeenCalled();
  expect(select(store.getState()).isUninitialized).toBe(true);
  await act(async () => stream.frame(JSON.stringify(view)));
  expect(callback).toHaveBeenCalledExactlyOnceWith(view);
  expect(select(store.getState()).data).toEqual(view);
  await act(async () =>
    stream.frame(JSON.stringify({ ...view, state: "success", updatedAt: "2026-11-18T00:01:00Z" })),
  );
  await act(async () => stream.frame(JSON.stringify(view)));
  expect(select(store.getState()).data?.state).toBe("success");
  store.dispatch(api.util.resetApiState());
});

it("accepts zero-amount AePS events, rejects negative amounts and preserves the receipt", async () => {
  const { callback, store } = renderEvents();
  const event: TransactionView = {
    ...view,
    service: "aeps",
    amount: 0,
    state: "success",
    completedAt: timestamp,
  };
  const [stream] = streams();
  const select = api.endpoints.getTransaction.select({ id: event.id });

  await act(async () => stream.frame(JSON.stringify({ ...event, amount: -1 })));
  expect(callback).not.toHaveBeenCalled();
  expect(select(store.getState()).isUninitialized).toBe(true);

  await act(async () => stream.frame(JSON.stringify(event)));
  expect(callback).toHaveBeenCalledExactlyOnceWith(event);
  expect(select(store.getState()).data).toEqual(event);

  const detail: TransactionView = {
    ...event,
    aepsReceipt: {
      kind: "balance",
      amount: 0,
      bankName: "Acorn Bank",
      customerMobile: "9999000001",
      aadhaarMasked: "XXXXXXXX0124",
      rrn: "RRN-001",
      balance: 12345,
      completedAt: timestamp,
    },
  };
  await act(async () => {
    await store.dispatch(api.util.upsertQueryData("getTransaction", { id: event.id }, detail));
  });
  await act(async () => stream.frame(JSON.stringify(event)));
  expect(select(store.getState()).data).toEqual(detail);
  store.dispatch(api.util.resetApiState());
});

it("refetches active wallet and home queries on open and after transaction and credit updates", async () => {
  wallet.mockClear();
  home.mockClear();
  const { store } = renderEvents();
  const balanceQuery = store.dispatch(api.endpoints.getWallet.initiate());
  const homeQuery = store.dispatch(api.endpoints.getHome.initiate());
  try {
    await Promise.all([balanceQuery, homeQuery]);
    act(() => streams()[0].open());
    await waitFor(() => {
      expect(wallet).toHaveBeenCalledTimes(2);
      expect(home).toHaveBeenCalledTimes(2);
    });
    act(() => streams()[0].frame(JSON.stringify(view)));
    await waitFor(() => {
      expect(wallet).toHaveBeenCalledTimes(3);
      expect(home).toHaveBeenCalledTimes(3);
    });
    act(() => streams()[0].frame(JSON.stringify({ id: view.id, state: "success" }), "credit"));
    await waitFor(() => expect(wallet).toHaveBeenCalledTimes(4));
  } finally {
    balanceQuery.unsubscribe();
    homeQuery.unsubscribe();
    store.dispatch(api.util.resetApiState());
  }
});

it("refreshes credit history pages and the open request after reconnect and on credit events", async () => {
  const creditList = vi.fn(() => HttpResponse.json({ items: [], nextCursor: null }));
  const creditDetail = vi.fn(() => HttpResponse.json({ id: view.id }));
  server.use(
    http.get(`${apiUrl}/portal/credit/v1/requests`, creditList),
    http.get(`${apiUrl}/portal/credit/v1/requests/${view.id}`, creditDetail),
  );
  const { store } = renderEvents();
  const range = { from: "2026-11-12", to: "2026-11-18" };
  const subscriptions = [
    store.dispatch(api.endpoints.listCreditRequests.initiate(range)),
    store.dispatch(api.endpoints.listCreditRequests.initiate({ ...range, cursor: "next" })),
    store.dispatch(api.endpoints.getCreditRequest.initiate({ id: view.id })),
  ];
  try {
    await Promise.all(subscriptions);
    act(() => streams()[0].open());
    await waitFor(() => {
      expect(creditList).toHaveBeenCalledTimes(4);
      expect(creditDetail).toHaveBeenCalledTimes(2);
    });
    act(() => streams()[0].frame(JSON.stringify({ id: view.id }), "credit"));
    await waitFor(() => {
      expect(creditList).toHaveBeenCalledTimes(6);
      expect(creditDetail).toHaveBeenCalledTimes(3);
    });
  } finally {
    for (const subscription of subscriptions) subscription.unsubscribe();
    store.dispatch(api.util.resetApiState());
  }
});
