import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createMemoryRouter, RouterProvider } from "react-router";
import { api, setGeoFix, useGetHealthzQuery, useLoginMutation } from "@rd/api-client";
import { useStore } from "react-redux";
import {
  ApiStoreProvider,
  ConfigProvider,
  describeApiError,
  RequireActive,
  RequireAnonymous,
  RequirePending,
  SessionProvider,
  useSession,
  useSessionActions,
  useSupportIdentity,
} from "../src/index";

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
const url = "https://api.example.test";
const config = { apiUrl: url, remotes: {}, flags: {} };
const agent = {
  id: "fictional",
  agentCode: "10000001",
  mobile: "9000000001",
  name: "Fictional",
  role: "agent",
  entitlements: [],
  required: [],
  moneyBlockedUntil: null,
};
const problem = (status: number, code: string) =>
  HttpResponse.json({ code, title: code, detail: "Please try again" }, { status });
const server = setupServer(
  http.get(`${url}/portal/auth/v1/me`, () => HttpResponse.json(agent)),
  http.get(`${url}/healthz`, () => HttpResponse.json({ status: "ok" })),
  http.post(`${url}/portal/auth/v1/logout`, () => HttpResponse.json({ status: "ok" })),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  sessionStorage.clear();
});
afterAll(() => server.close());
function Wrap({ children }: { children: React.ReactNode }) {
  return (
    <ConfigProvider config={config}>
      <ApiStoreProvider>
        <SessionProvider>{children}</SessionProvider>
      </ApiStoreProvider>
    </ConfigProvider>
  );
}
function SupportIdentity() {
  return <output>{JSON.stringify(useSupportIdentity())}</output>;
}
it("uses the numeric agent code and masked mobile for support", async () => {
  render(
    <Wrap>
      <SupportIdentity />
    </Wrap>,
  );
  expect(
    await screen.findByText(
      JSON.stringify({
        agentCode: agent.agentCode,
        maskedMobile: "••••0001",
        mobile: agent.mobile,
      }),
    ),
  ).toBeVisible();
});

function Display() {
  const session = useSession();
  const { refresh, logout } = useSessionActions();
  return (
    <>
      <p data-testid="session">
        {session.status}
        {session.status === "pending_2fa"
          ? `:${session.methods.join("+")}`
          : session.status === "anonymous" && session.notice
            ? `:${session.notice}`
            : ""}
      </p>
      {session.status === "active" && <p data-testid="epoch">{session.epoch}</p>}
      <button onClick={() => void refresh()}>refresh</button>
      <button onClick={() => void logout()}>logout</button>
    </>
  );
}
it("increments the epoch each time a refresh lands in active", async () => {
  const me = vi.fn(() => HttpResponse.json(agent));
  server.use(http.get(`${url}/portal/auth/v1/me`, me));
  render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("active")).toBeVisible();
  expect(screen.getByTestId("epoch")).toHaveTextContent("1");
  for (const epoch of [2, 3]) {
    fireEvent.click(screen.getByText("refresh"));
    await waitFor(() => expect(screen.getByTestId("epoch")).toHaveTextContent(String(epoch)));
    expect(me).toHaveBeenCalledTimes(epoch);
  }
});
it.each([[["otp"]], [["otp", "pin"]]] as const)(
  "bootstraps pending factors %j",
  async (methods) => {
    server.use(
      http.get(`${url}/portal/auth/v1/me`, () => problem(403, "TWO_FACTOR_REQUIRED")),
      http.get(`${url}/portal/auth/v1/2fa`, () => HttpResponse.json({ methods })),
    );
    render(
      <Wrap>
        <Display />
      </Wrap>,
    );
    expect(await screen.findByText(`pending_2fa:${methods.join("+")}`)).toBeVisible();
  },
);
it("exposes pending setup and the money cooldown from /me", async () => {
  const until = "2026-11-18T10:00:00.000Z";
  server.use(
    http.get(`${url}/portal/auth/v1/me`, () =>
      HttpResponse.json({
        ...agent,
        required: ["pin_setup", "tpin_setup"],
        moneyBlockedUntil: until,
      }),
    ),
  );
  function Setup() {
    const session = useSession();
    return session.status === "active" ? (
      <p>{`${session.required.join("+")}|${session.moneyBlockedUntil}`}</p>
    ) : null;
  }
  render(
    <Wrap>
      <Setup />
    </Wrap>,
  );
  expect(await screen.findByText(`pin_setup+tpin_setup|${until}`)).toBeVisible();
});
it("bootstraps anonymous without an expiry notice or a request loop", async () => {
  const me = vi.fn(() => problem(401, "SESSION_EXPIRED"));
  server.use(http.get(`${url}/portal/auth/v1/me`, me));
  render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("anonymous")).toBeVisible();
  expect(me).toHaveBeenCalledTimes(1);
});
function CacheProbe() {
  const { status } = useSession();
  const store = useStore() as ReturnType<typeof import("@rd/api-client").createApiStore>;
  const health = useGetHealthzQuery(undefined, { skip: status !== "active" });
  return (
    <>
      <Display />
      <p>{health.data?.status}</p>
      <button
        onClick={() =>
          void store.dispatch(api.endpoints.getReadyz.initiate(undefined, { subscribe: false }))
        }
      >
        expire
      </button>
      <button
        onClick={() => {
          const count = Object.keys(store.getState().bffApi.queries).length;
          document.body.dataset.cache = String(count);
        }}
      >
        check cache
      </button>
    </>
  );
}
it("clears cached data on expiry without refetching in a loop", async () => {
  const expired = vi.fn(() => problem(401, "SESSION_EXPIRED"));
  server.use(http.get(`${url}/readyz`, expired));
  render(
    <Wrap>
      <CacheProbe />
    </Wrap>,
  );
  expect(await screen.findByText("ok")).toBeVisible();
  fireEvent.click(screen.getByText("expire"));
  expect(await screen.findByText("anonymous:expired")).toBeVisible();
  fireEvent.click(screen.getByText("check cache"));
  expect(document.body.dataset.cache).toBe("0");
  expect(expired).toHaveBeenCalledTimes(1);
});
it("posts logout and clears cached data", async () => {
  const logout = vi.fn(() => HttpResponse.json({ status: "ok" }));
  server.use(http.post(`${url}/portal/auth/v1/logout`, logout));
  render(
    <Wrap>
      <CacheProbe />
    </Wrap>,
  );
  expect(await screen.findByText("ok")).toBeVisible();
  fireEvent.click(screen.getByText("logout"));
  expect(await screen.findByText("anonymous:logged_out")).toBeVisible();
  fireEvent.click(screen.getByText("check cache"));
  expect(document.body.dataset.cache).toBe("0");
  expect(logout).toHaveBeenCalledTimes(1);
});
const cases = [
  ["anonymous", "active", "/login"],
  ["anonymous", "pending", "/login"],
  ["pending", "anonymous", "/2fa"],
  ["pending", "active", "/2fa"],
  ["active", "anonymous", "/"],
  ["active", "pending", "/"],
] as const;
it.each(cases)("redirects %s sessions from %s guard to %s", async (state, guard, destination) => {
  if (state === "anonymous")
    server.use(http.get(`${url}/portal/auth/v1/me`, () => problem(401, "SESSION_EXPIRED")));
  if (state === "pending")
    server.use(
      http.get(`${url}/portal/auth/v1/me`, () => problem(403, "TWO_FACTOR_REQUIRED")),
      http.get(`${url}/portal/auth/v1/2fa`, () => HttpResponse.json({ methods: ["otp", "pin"] })),
    );
  const guards = { anonymous: RequireAnonymous, pending: RequirePending, active: RequireActive };
  const Selected = guards[guard];
  const router = createMemoryRouter(
    [
      { path: "/test", element: <Selected>allowed</Selected> },
      { path: "/login", element: <p>login destination</p> },
      { path: "/2fa", element: <p>factor destination</p> },
      { path: "/", element: <p>home destination</p> },
    ],
    { initialEntries: ["/test"] },
  );
  render(
    <Wrap>
      <RouterProvider router={router} />
    </Wrap>,
  );
  await waitFor(() => expect(router.state.location.pathname).toBe(destination));
});
it("exposes problem detail, retry-after and request ID from a mutation error", async () => {
  server.use(
    http.post(`${url}/portal/auth/v1/login`, () =>
      HttpResponse.json(
        { title: "Limited", detail: "Wait before retrying" },
        { status: 429, headers: { "Retry-After": "37", "X-Request-ID": "request-123" } },
      ),
    ),
  );
  function ErrorProbe() {
    const [login, result] = useLoginMutation();
    const description = result.error ? describeApiError(result.error) : undefined;
    return (
      <>
        <button
          onClick={() =>
            void login({
              body: {
                mobile: "9000000001",
                password: "fictional",
                captcha: { id: "id", answer: "1" },
              },
            })
          }
        >
          login
        </button>
        <p>{description && JSON.stringify(description)}</p>
      </>
    );
  }
  render(
    <Wrap>
      <ErrorProbe />
    </Wrap>,
  );
  fireEvent.click(screen.getByText("login"));
  await waitFor(() =>
    expect(screen.getByText(/Wait before retrying/)).toHaveTextContent('"retryAfter":37'),
  );
  expect(screen.getByText(/Wait before retrying/)).toHaveTextContent('"requestId":"request-123"');
});

it("shows invalid credential errors while remaining anonymous", async () => {
  server.use(
    http.get(`${url}/portal/auth/v1/me`, () => problem(401, "SESSION_EXPIRED")),
    http.post(`${url}/portal/auth/v1/login`, () => problem(401, "INVALID_CREDENTIALS")),
  );
  function LoginProbe() {
    const [login, result] = useLoginMutation();
    return (
      <>
        <Display />
        <button
          onClick={() =>
            void login({
              body: {
                mobile: "9000000001",
                password: "fictional",
                captcha: { id: "id", answer: "1" },
              },
            })
          }
        >
          submit login
        </button>
        {result.error && <p>credentials error</p>}
      </>
    );
  }
  render(
    <Wrap>
      <LoginProbe />
    </Wrap>,
  );
  await screen.findByText("anonymous");
  fireEvent.click(screen.getByText("submit login"));
  expect(await screen.findByText("credentials error")).toBeVisible();
});

it("shows an expiry notice once after a reload when the tab had an active session", async () => {
  const first = render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("active")).toBeVisible();
  first.unmount();

  server.use(http.get(`${url}/portal/auth/v1/me`, () => problem(401, "SESSION_EXPIRED")));
  const reloaded = render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("anonymous:expired")).toBeVisible();
  reloaded.unmount();

  render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("anonymous")).toBeVisible();
});

it("does not show an expiry notice after explicit logout and reload", async () => {
  const first = render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("active")).toBeVisible();
  fireEvent.click(screen.getByText("logout"));
  expect(await screen.findByText("anonymous:logged_out")).toBeVisible();
  first.unmount();

  server.use(http.get(`${url}/portal/auth/v1/me`, () => problem(401, "SESSION_EXPIRED")));
  render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("anonymous")).toBeVisible();
});

it("does not show an expiry notice after logging out everywhere from this tab and reloading", async () => {
  function RevokeProbe() {
    const session = useSession();
    const { refresh } = useSessionActions();
    return (
      <>
        <p>
          {session.status}
          {session.status === "anonymous" && session.notice ? `:${session.notice}` : ""}
        </p>
        <button onClick={() => void refresh("logged_out")}>revoke all</button>
      </>
    );
  }
  const first = render(
    <Wrap>
      <RevokeProbe />
    </Wrap>,
  );
  expect(await screen.findByText("active")).toBeVisible();
  server.use(http.get(`${url}/portal/auth/v1/me`, () => problem(401, "SESSION_EXPIRED")));
  fireEvent.click(screen.getByText("revoke all"));
  expect(await screen.findByText("anonymous:logged_out")).toBeVisible();
  first.unmount();

  render(
    <Wrap>
      <Display />
    </Wrap>,
  );
  expect(await screen.findByText("anonymous")).toBeVisible();
});
function WaitingSession({ children }: { children?: React.ReactNode }) {
  return (
    <ConfigProvider config={config}>
      <ApiStoreProvider>
        <SessionProvider waitForLocation>{children}</SessionProvider>
      </ApiStoreProvider>
    </ConfigProvider>
  );
}
function SessionStatus() {
  const session = useSession();
  return (
    <output data-testid="status">
      {session.status}:{session.status === "active" ? (session.agent.redirect?.target ?? "") : ""}
    </output>
  );
}
const fix = {
  latitude: 12.9,
  longitude: 77.5,
  accuracyM: 20,
  fixAt: Date.now(),
  precision: "precise" as const,
};
it("checks the session only after the first location fix and keeps the redirect", async () => {
  let requests = 0;
  server.use(
    http.get(`${url}/portal/auth/v1/me`, ({ request }) => {
      requests++;
      return request.headers.get("X-Geo")
        ? HttpResponse.json({ ...agent, redirect: { target: "/registration/x", reason: "r" } })
        : problem(428, "LOCATION_REQUIRED");
    }),
  );
  setGeoFix(null);
  render(
    <WaitingSession>
      <SessionStatus />
    </WaitingSession>,
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByTestId("status").textContent).toBe("loading:");
  expect(requests).toBe(0);
  act(() => setGeoFix(fix));
  await waitFor(() =>
    expect(screen.getByTestId("status").textContent).toBe("active:/registration/x"),
  );
  setGeoFix(null);
});
it("never turns a session anonymous on a 428 and retries on the next fix", async () => {
  let requests = 0;
  server.use(
    http.get(`${url}/portal/auth/v1/me`, () =>
      ++requests === 1 ? problem(428, "LOCATION_STALE") : HttpResponse.json(agent),
    ),
  );
  setGeoFix(fix);
  render(
    <WaitingSession>
      <SessionStatus />
    </WaitingSession>,
  );
  await waitFor(() => expect(requests).toBe(1));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByTestId("status").textContent).toBe("loading:");
  act(() => setGeoFix({ ...fix, fixAt: fix.fixAt + 1000 }));
  await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("active:"));
  setGeoFix(null);
});
