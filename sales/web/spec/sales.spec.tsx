import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, afterEach, afterAll, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { validateConfig } from "../src/config";
import { employee, createMocks } from "../src/mocks/handlers";

const origin = "https://sales.example.test",
  auth = origin + "/sales/auth/v1",
  me = origin + "/sales/me/v1/";
const server = setupServer();
const original = navigator.geolocation;
const geo = (value: unknown) =>
  Object.defineProperty(navigator, "geolocation", { configurable: true, value });
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  geo({
    watchPosition: (ok: PositionCallback) => {
      ok({
        coords: { latitude: 1, longitude: 2, accuracy: 10 },
        timestamp: Date.now(),
      } as GeolocationPosition);
      return 1;
    },
    clearWatch: vi.fn(),
  });
  server.use(...createMocks(origin).handlers);
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
  geo(original);
});
function open(path = "/") {
  render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App origin={origin} />
    </MemoryRouter>,
  );
}
const find = (id: string) => screen.findByTestId("sales-" + id);
const click = async (id: string) => fireEvent.click(await find(id));
const fill = async (id: string, value: string) =>
  fireEvent.change(await find(id), { target: { value } });
const issue = {
  challengeId: "test",
  expiresIn: 90,
  sendsLeft: 1,
  resendIn: 1,
  maskedMobile: "hidden",
};
const fail = (code: string, status: number) => HttpResponse.json({ code }, { status });
async function login() {
  await find("image");
  await fill("mobile", "9876543210");
  await fill("captcha", "1111");
  await click("send");
}
async function start() {
  server.use(http.post(auth + "/login", () => HttpResponse.json(issue)));
  open();
  await login();
  expect(await find("sent")).toHaveTextContent(
    "If this number is registered, a code is on its way.",
  );
  expect(screen.queryByText(/hidden/)).toBeNull();
}
async function verify(code = "123456") {
  await fill("otp", code);
  await click("verify");
}
it("signs in with geo and credentials, shows Home, then signs out", async () => {
  const requests: Request[] = [];
  const capture = ({ request }: { request: Request }) => requests.push(request);
  server.events.on("request:start", capture);
  try {
    await start();
    await verify();
    expect(await find("home")).toHaveTextContent(employee.employeeCode);
    expect(await find("account")).toHaveTextContent(employee.levelLabel);
    expect(await find("home-link")).toHaveAttribute("aria-current", "page");
    await click("account");
    await click("signout");
    await find("image");
    expect(screen.queryByTestId("sales-home")).toBeNull();
    expect(requests.some((r) => r.url === auth + "/logout")).toBe(true);
    for (const r of requests) {
      expect(r.credentials).toBe("include");
      expect(r.headers.get("X-Requested-With")).toBe("sales");
      expect(r.headers.get("X-Geo")).toMatch(/^1,2,10,\d+,precise$/);
    }
    for (const storage of [localStorage, sessionStorage])
      expect(JSON.stringify(storage)).not.toMatch(/9876543210|123456|DEMO|hidden/);
  } finally {
    server.events.removeListener("request:start", capture);
  }
});
it("validates both fields, refreshes a rejected image and allows manual refresh", async () => {
  let calls = 0;
  server.use(
    http.get(auth + "/captcha", () =>
      HttpResponse.json({
        id: String(++calls),
        image: "data:image/png;base64,AA==",
        length: 4,
        expiresIn: 60,
      }),
    ),
    http.post(auth + "/login", () => fail("CAPTCHA_INVALID", 422)),
  );
  open();
  await find("image");
  await click("send");
  expect(await find("mobile")).toHaveFocus();
  expect(await find("captcha")).toHaveAttribute("aria-invalid", "true");
  await login();
  await waitFor(() => expect(calls).toBe(2));
  await waitFor(() => expect(screen.getByTestId("sales-captcha")).toBeEnabled());
  expect(await find("captcha")).toHaveValue("");
  await click("refresh");
  await waitFor(() => expect(calls).toBe(3));
});
it("handles wrong and expired codes, cooldown and the last resend", async () => {
  server.use(
    http.post(auth + "/challenge/:id/otp/resend", () =>
      HttpResponse.json({ expiresIn: 60, resendIn: null, sendsLeft: 0 }),
    ),
  );
  await start();
  expect(await find("resend")).toBeDisabled();
  await verify("000000");
  expect(await screen.findByText(/Incorrect code/)).toBeVisible();
  server.use(http.post(auth + "/challenge/:id/otp/verify", () => fail("OTP_EXPIRED", 422)));
  await verify();
  expect(await find("expired")).toHaveTextContent("expired");
  await waitFor(() => expect(screen.getByTestId("sales-resend")).toBeEnabled());
  await click("resend");
  await waitFor(() => expect(screen.getByTestId("sales-left")).toHaveTextContent("0"));
  expect(screen.queryByTestId("sales-resend")).toBeNull();
  await click("back");
  expect(await find("mobile")).toHaveValue("");
});
it.each([
  ["SESSION_EXPIRED", "Your session expired"],
  ["SESSION_REPLACED", "You signed in elsewhere"],
])("handles %s once", async (code, text) => {
  const probe = vi.fn(() => fail(code, 401));
  server.use(http.get(me, probe));
  open();
  expect(await find("session")).toHaveTextContent(text);
  await find("image");
  expect(probe).toHaveBeenCalledTimes(1);
});
it("returns from a protected 401 to sign-in", async () => {
  server.use(http.post(auth + "/logout", () => fail("SESSION_REPLACED", 401)));
  await start();
  await verify();
  await click("account");
  await click("signout");
  expect(await find("session")).toHaveTextContent("elsewhere");
  expect(screen.queryByTestId("sales-home")).toBeNull();
});
it("blocks before the first request without location", async () => {
  geo(undefined);
  const probe = vi.fn(() => HttpResponse.json(employee));
  server.use(http.get(me, probe));
  open();
  expect(await screen.findByTestId("location-gate-status-unavailable")).toBeVisible();
  expect(probe).not.toHaveBeenCalled();
});
it("gates a rejected fix and waits for retry", async () => {
  server.use(http.get(me, () => fail("LOCATION_STALE", 428), { once: true }));
  open();
  fireEvent.click(await screen.findByTestId("location-gate-retry"));
  await find("image");
});
it("offers retry on unavailable login without identifying a mobile", async () => {
  server.use(http.post(auth + "/login", () => fail("UNAVAILABLE", 503)));
  open();
  await login();
  expect(await find("error")).toHaveTextContent("not available");
  await waitFor(() => expect(screen.getByTestId("sales-send")).toBeEnabled());
  expect(await find("send")).toHaveTextContent("Retry");
});
it("keeps unrelated grants out of navigation", async () => {
  server.use(http.get(me, () => HttpResponse.json({ ...employee, permissions: ["admin.users"] })));
  open();
  await find("no-access");
  expect(screen.queryByTestId("sales-nav")).toBeNull();
});
it("supports Hindi, dark mode, and navigation from unknown addresses", async () => {
  server.use(http.get(me, () => HttpResponse.json(employee)));
  open("/missing");
  await find("unknown");
  await click("language");
  expect(await find("unknown")).toHaveTextContent("पता");
  await click("theme");
  await click("theme-dark");
  expect(document.documentElement.dataset.rdTheme).toBe("dark");
  await click("home-link");
  expect(await find("home")).toHaveTextContent("कर्मचारी कोड");
});
it("accepts only a public same-origin configuration", () => {
  expect(validateConfig({ apiUrl: origin, releaseId: "r1" }, origin)).toBe(origin);
  for (const apiUrl of [
    "http://sales.example.test",
    origin + "/",
    origin + "/path",
    "https://other.test",
    "https://a@other.test",
  ])
    expect(() => validateConfig({ apiUrl }, origin)).toThrow();
  for (const value of [
    null,
    {},
    { apiUrl: origin, secret: true },
    { apiUrl: origin, devTools: true },
    { apiUrl: origin, releaseId: 1 },
  ])
    expect(() => validateConfig(value, origin)).toThrow();
  expect(() => validateConfig({ apiUrl: "http://example.test" }, "http://example.test")).toThrow();
});

it("restarts only once after a 401 during verification", async () => {
  server.use(http.post(auth + "/challenge/:id/otp/verify", () => fail("SESSION_EXPIRED", 401)));
  await start();
  const captcha = vi.fn(() => fail("UNAVAILABLE", 503));
  server.use(http.get(auth + "/captcha", captcha));
  await verify();
  expect(await find("session")).toHaveTextContent("session expired");
  expect(await find("error")).toHaveTextContent("not available");
  expect(captcha).toHaveBeenCalledTimes(1);
  expect(await find("mobile")).toHaveValue("");
});
it("does not revive an expired code if resend fails", async () => {
  server.use(
    http.post(auth + "/challenge/:id/otp/verify", () => fail("OTP_EXPIRED", 422)),
    http.post(auth + "/challenge/:id/otp/resend", () => fail("UNAVAILABLE", 503)),
  );
  await start();
  await verify();
  await find("expired");
  await waitFor(() => expect(screen.getByTestId("sales-resend")).toBeEnabled());
  await click("resend");
  expect(await find("error")).toHaveTextContent("not available");
  expect(screen.queryByTestId("sales-verify")).toBeNull();
  expect(await find("resend")).toBeEnabled();
});
it("stops verification and resend when the flow limit is reached", async () => {
  server.use(http.post(auth + "/challenge/:id/otp/verify", () => fail("OTP_LIMIT_REACHED", 429)));
  await start();
  await verify();
  expect(await find("expired")).toHaveTextContent("limit");
  expect(screen.queryByTestId("sales-verify")).toBeNull();
  expect(screen.queryByTestId("sales-resend")).toBeNull();
  await click("back");
  await find("image");
});
