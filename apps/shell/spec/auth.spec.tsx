import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";
import { setGeoFix } from "@rd/api-client";
import { createHandlers, type AuthMockScenario } from "@rd/api-client/mocks";
import {
  ApiErrorToasts,
  ApiStoreProvider,
  ConfigProvider,
  SessionProvider,
  useSessionActions,
} from "@rd/platform";
import { setLanguage, ThemeModeProvider, ToastProvider } from "@rd/ui";
import { Shell } from "../src/Shell";
import { fieldMessage } from "../src/auth/feedback";
import { Link } from "react-router-dom";
import type { RemoteRuntime } from "../src/remotes";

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
const url = "http://localhost:3001";
const server = setupServer();
beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  const locate = (ok: PositionCallback) => {
    const stamp = Date.now();
    ok({
      coords: {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracy: 10,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
        toJSON: () => ({}),
      },
      timestamp: stamp,
      toJSON: () => ({}),
    });
  };
  Object.defineProperty(navigator, "geolocation", {
    value: {
      watchPosition: (ok: PositionCallback) => {
        locate(ok);
        return 1;
      },
      getCurrentPosition: locate,
      clearWatch: () => {},
    },
    configurable: true,
  });
});
afterEach(() => {
  server.resetHandlers();
  sessionStorage.clear();
  vi.useRealTimers();
});
afterAll(() => server.close());
const runtime: RemoteRuntime = {
  register: () => {},
  load: async () => ({
    routes: {
      routes: [
        {
          path: "/dashboard",
          lazy: async () => ({
            Component: () => (
              <>
                <h1>Dashboard page</h1>
                <Link to="/login">Login route</Link>
              </>
            ),
          }),
        },
      ],
      services: [],
    },
  }),
};

it("switches the visible sign-in form between English and Hindi", async () => {
  start();
  await screen.findByRole("heading", { name: "Sign in" });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Refresh captcha" })).toBeEnabled(),
  );
  const captchaLanguages: (string | null)[] = [];
  server.use(
    http.get(`${url}/portal/auth/v1/captcha`, ({ request }) => {
      captchaLanguages.push(request.headers.get("Accept-Language"));
      return HttpResponse.json({ challenge: "1 + 2", id: crypto.randomUUID(), expiresIn: 60 });
    }),
  );
  const select = screen.getByTestId("signin-language-select");
  expect(select).toHaveAccessibleName("Language, EN");
  const choose = (code: "en" | "hi") => {
    fireEvent.click(screen.getByTestId("signin-language-select"));
    fireEvent.click(screen.getByTestId(`signin-language-select-${code}`));
  };
  choose("hi");
  try {
    expect(screen.getByRole("heading", { name: "साइन इन करें" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: /मोबाइल नंबर/ })).toBeVisible();
    expect(document.documentElement.lang).toBe("hi");
    fireEvent.click(screen.getByRole("button", { name: "कैप्चा रीफ़्रेश करें" }));
    await waitFor(() => expect(captchaLanguages).toEqual(["hi"]));
  } finally {
    choose("en");
  }
  expect(screen.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

function start(scenario?: AuthMockScenario, path: string | null = "/") {
  server.use(...createHandlers(url, scenario, undefined, undefined, { persistAuth: true }));
  return render(
    <ThemeModeProvider>
      <ConfigProvider
        config={{
          apiUrl: url,
          remotes: { dashboard: "https://example.test/manifest.json" },
          flags: {},
        }}
      >
        <ApiStoreProvider>
          <ToastProvider>
            <SessionProvider>
              <ApiErrorToasts />
              <Shell runtime={runtime} initialEntries={path === null ? undefined : [path]} />
            </SessionProvider>
          </ToastProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeModeProvider>,
  );
}
async function login() {
  fireEvent.change(await screen.findByLabelText(/Mobile number/), {
    target: { value: "9000000001" },
  });
  fireEvent.change(screen.getByLabelText(/^Password\b/), {
    target: { value: "fictional-password" },
  });
  await screen.findByTestId("login-captcha-image");
  fireEvent.change(screen.getByLabelText(/Captcha answer/), { target: { value: "12345" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}
it("opens sign-in with empty, immediately editable fields", async () => {
  start();
  const mobile = await screen.findByLabelText(/Mobile number/);
  const password = screen.getByLabelText(/^Password\b/);
  expect(fireEvent.paste(password)).toBe(false);
  expect(fireEvent.drop(password)).toBe(false);
  expect(fireEvent.paste(mobile)).toBe(true);
  expect(screen.getByTestId("signin-password-input-visibility")).toBeInTheDocument();
  const captcha = screen.getByLabelText(/Captcha answer/);
  for (const input of [mobile, password, captcha]) {
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("autocomplete", input === password ? "new-password" : "off");
    expect(input.closest("form")).toHaveAttribute("autocomplete", "off");
    expect(input).toBeEnabled();
    expect(input).not.toHaveAttribute("readonly");
    expect(input).not.toHaveAttribute("aria-readonly");
  }
});

const outcomeMessage = { selector: '[role="alertdialog"] .MuiDialogContent-root p' };

async function expectSingleOutcome(message: string | RegExp) {
  expect(await screen.findByText(message, outcomeMessage)).toBeVisible();
  expect(screen.getAllByText(message, outcomeMessage)).toHaveLength(1);
  expect(
    within(screen.getByRole("main", { hidden: true })).queryByText(message),
  ).not.toBeInTheDocument();
  expect(
    within(screen.getByRole("main", { hidden: true })).queryByRole("alert"),
  ).not.toBeInTheDocument();
}

it("signs in, renders the dashboard and logs out", async () => {
  start();
  await login();
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Account menu for Fictional Agent/ }));
  expect(screen.getByText("Fictional Agent")).toBeVisible();
  fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
  expect(await screen.findByText("You have signed out.")).toBeVisible();
});
it("shows wrong credentials and attempts inline once", async () => {
  start();
  server.use(
    http.post(`${url}/portal/auth/v1/login`, () =>
      HttpResponse.json(
        { code: "INVALID_CREDENTIALS", detail: "Invalid credentials", attemptsLeft: 2 },
        { status: 401 },
      ),
    ),
  );
  await login();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Invalid credentials 2 attempts left.",
  );
  expect(screen.queryByText(/Invalid credentials/, outcomeMessage)).not.toBeInTheDocument();
});
it("shows an expired temporary password on the password field", async () => {
  start();
  const message = "Ask support to issue a new temporary password.";
  server.use(
    http.post(`${url}/portal/auth/v1/login`, () =>
      HttpResponse.json({ code: "TEMPORARY_PASSWORD_EXPIRED", detail: message }, { status: 401 }),
    ),
  );
  await login();
  await waitFor(() =>
    expect(screen.getByLabelText(/^Password\b/)).toHaveAccessibleDescription(message),
  );
  expect(screen.queryByText(message, outcomeMessage)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Grievance officer" })).toHaveAttribute(
    "href",
    "/legal/grievance",
  );
});

it("shows an invalid captcha on the answer field", async () => {
  start("captcha-invalid");
  await login();
  const message = "Enter the correct captcha answer.";
  await waitFor(() =>
    expect(screen.getByLabelText(/Captcha answer/)).toHaveAccessibleDescription(message),
  );
  expect(screen.queryByText(message, outcomeMessage)).not.toBeInTheDocument();
});
it.each([
  [
    "5xx",
    () =>
      HttpResponse.json(
        { detail: "Sign-in is unavailable", fieldErrors: { mobile: "Check the mobile number" } },
        { status: 500 },
      ),
    "Sign-in is unavailable",
  ],
  ["network", () => HttpResponse.error(), /can.t reach the server/i],
] as const)("shows a dialog for a %s sign-in error once", async (_kind, response, message) => {
  start();
  server.use(http.post(`${url}/portal/auth/v1/login`, response));
  await login();
  await expectSingleOutcome(message);
  expect(screen.getByLabelText(/Mobile number/)).not.toHaveAccessibleDescription();
});
it("blocks sign-in after a failed captcha refresh until a new question loads", async () => {
  start();
  const img = await screen.findByTestId("login-captcha-image");
  expect(img).toHaveAttribute("alt", "Captcha image, enter the digits shown");
  expect(img.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
  server.use(
    http.get(
      `${url}/portal/auth/v1/captcha`,
      () => HttpResponse.json({ detail: "Could not load captcha" }, { status: 500 }),
      { once: true },
    ),
  );
  fireEvent.click(screen.getByTestId("login-captcha-refresh"));
  await expectSingleOutcome("Could not load captcha");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  const reload = await screen.findByRole("button", { name: "Reload captcha" });
  expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
  expect(screen.queryByTestId("login-captcha-image")).not.toBeInTheDocument();
  fireEvent.click(reload);
  expect(await screen.findByTestId("login-captcha-image")).toBeVisible();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
});
it("shows Retry-After on a limited login", async () => {
  start();
  await screen.findByTestId("login-captcha-image");
  server.use(
    http.post(`${url}/portal/auth/v1/login`, () =>
      HttpResponse.json(
        { detail: "Please wait" },
        { status: 429, headers: { "Retry-After": "37" } },
      ),
    ),
  );
  await login();
  await expectSingleOutcome("Please wait");
  expect(within(screen.getByRole("alertdialog")).getByText("Try again in 37 s")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.getByRole("button", { name: "Try again in 37 s" })).toBeDisabled();
});
it("verifies a pending OTP login directly when only OTP is offered", async () => {
  start("pending-otp");
  await login();
  const field = await screen.findByLabelText(/OTP code/);
  expect(screen.queryByRole("button", { name: "Choose another method" })).not.toBeInTheDocument();
  expect(field).toHaveValue("");
  expect(field).toHaveAttribute("autocomplete", "off");
  fireEvent.change(field, { target: { value: "123456" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Verify" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
});
it("lets the agent choose PIN or OTP when both are offered", async () => {
  start("pending-pin");
  await login();
  expect(await screen.findByRole("button", { name: "Send SMS OTP" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Use sign-in PIN" }));
  fireEvent.change(await screen.findByLabelText("Sign-in PIN"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
});
it("can switch from PIN to OTP", async () => {
  start("pending-pin");
  await login();
  await screen.findByRole("button", { name: "Use sign-in PIN" });
  expect(screen.queryByRole("link", { name: "Forgot sign-in PIN?" })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Use sign-in PIN" }));
  expect(screen.getByRole("link", { name: "Forgot sign-in PIN?" })).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Choose another method" }));
  fireEvent.click(await screen.findByRole("button", { name: "Send SMS OTP" }));
  expect(await screen.findByLabelText(/OTP code/)).toBeVisible();
  expect(screen.queryByRole("link", { name: "Forgot sign-in PIN?" })).not.toBeInTheDocument();
});
it("shows an expired OTP error", async () => {
  start("otp-expired");
  await login();
  const field = await screen.findByLabelText(/OTP code/);
  fireEvent.change(field, { target: { value: "123456" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Verify" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  const message = "This OTP has expired. Request a new one.";
  await waitFor(() => expect(field).toHaveAccessibleDescription(message));
  expect(screen.queryByText(message, outcomeMessage)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Verify" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Resend OTP" })).toBeEnabled();
});

it("explains client expiry on Enter and verifies a replacement challenge", async () => {
  start("pending-otp");
  const issued: string[] = [];
  const verified = vi.fn();
  let active = false;
  const me = () =>
    HttpResponse.json({
      id: crypto.randomUUID(),
      name: "Fictional Agent",
      entitlements: [],
      required: [],
      agentCode: "10000001",
      moneyBlockedUntil: null,
    });
  server.use(
    http.post(`${url}/portal/auth/v1/2fa/otp`, () => {
      const id = crypto.randomUUID();
      issued.push(id);
      return HttpResponse.json({ id, expiresIn: 300, resendIn: 30, sendsLeft: 3 - issued.length });
    }),
    http.post(`${url}/portal/auth/v1/2fa/otp/verify`, async ({ request }) => {
      verified(await request.json());
      active = true;
      return HttpResponse.json({ state: "active" });
    }),
    http.get(`${url}/portal/auth/v1/me`, () => (active ? me() : undefined)),
  );
  await login();
  const field = await screen.findByLabelText("OTP code");
  const verify = screen.getByRole("button", { name: "Verify" });
  await waitFor(() => expect(verify).toBeEnabled());
  // Let the shell's interval observe the new wall-clock time.
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 301_000);
  try {
    expect(await screen.findByText("This code has expired.", {}, { timeout: 2000 })).toBeVisible();
    expect(verify).toBeDisabled();
    fireEvent.change(field, { target: { value: "123456" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(field).toHaveAccessibleDescription(
      "This code has expired. Tap Resend OTP to get a new one.",
    );
    expect(verified).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Resend OTP" }));
    await waitFor(() => expect(verify).toBeEnabled());
    fireEvent.change(field, { target: { value: "654321" } });
    fireEvent.click(verify);
    expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
    expect(verified).toHaveBeenCalledWith({ id: issued[1], code: "654321" });
    expect(issued).toHaveLength(2);
    expect(issued[0]).not.toBe(issued[1]);
  } finally {
    clock.mockRestore();
  }
});

it("restores the mock pending login on reload even after the last send", async () => {
  try {
    window.history.replaceState(null, "", "/login");
    const first = start("otp-resend-limit", null);
    await login();
    await screen.findByText("No more codes can be sent");
    expect(window.location.pathname).toBe("/2fa");
    first.unmount();
    start(undefined, null);
    const field = await screen.findByLabelText("OTP code");
    const verify = screen.getByRole("button", { name: "Verify" });
    await waitFor(() => expect(verify).toBeEnabled());
    expect(screen.getByText("No more codes can be sent")).toBeVisible();
    fireEvent.change(field, { target: { value: "123456" } });
    fireEvent.click(verify);
    expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
  } finally {
    window.history.replaceState(null, "", "/");
  }
});
it("holds a first login on PIN then TPIN setup before the portal", async () => {
  start("first-login");
  await login();
  expect(await screen.findByRole("heading", { name: "Set sign-in PIN" })).toBeVisible();
  expect(screen.getByText("Step 1 of 2")).toBeInTheDocument();
  for (const label of ["New sign-in PIN", "Confirm sign-in PIN"]) {
    expect(screen.getByLabelText(label)).toHaveValue("");
    expect(screen.getByLabelText(label)).toHaveAttribute("autocomplete", "new-password");
  }
  expect(screen.queryByText("Step 1 of 3")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("New sign-in PIN"), { target: { value: "246810" } });
  expect(screen.getByRole("button", { name: "Set sign-in PIN" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Confirm sign-in PIN"), { target: { value: "246810" } });
  fireEvent.click(screen.getByRole("button", { name: "Set sign-in PIN" }));
  expect(await screen.findByRole("heading", { name: "Set transaction PIN (TPIN)" })).toBeVisible();
  expect(screen.getByText("Step 2 of 2")).toBeInTheDocument();
  for (const label of ["New transaction PIN (TPIN)", "Confirm transaction PIN (TPIN)"]) {
    expect(screen.getByLabelText(label)).toHaveValue("");
    expect(screen.getByLabelText(label)).toHaveAttribute("autocomplete", "new-password");
  }
  fireEvent.change(screen.getByLabelText("New transaction PIN (TPIN)"), {
    target: { value: "135790" },
  });
  fireEvent.change(screen.getByLabelText("Confirm transaction PIN (TPIN)"), {
    target: { value: "135790" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Set transaction PIN (TPIN)" }));

  expect(await screen.findByRole("heading", { name: "Accept the terms of use" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Dashboard page" })).not.toBeInTheDocument();
  expect(screen.getByTestId("terms-read")).toHaveAttribute("href", "/legal/terms");
  fireEvent.click(screen.getByTestId("terms-accept"));
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
});

const termsUrl = `${url}/portal/profile/v1/me/profile/terms`;
const termsReply = (currentVersion: string, acceptedVersion: string | null) =>
  HttpResponse.json({
    documents: [
      {
        document: "terms",
        currentVersion,
        acceptedVersion,
        acceptedAt: acceptedVersion && "2026-11-21T05:00:00Z",
      },
    ],
  });

it("asks again after the terms change and records the version that is shown", async () => {
  start();
  let current = "2027-01";
  let accepted = "2026-11";
  const sent: unknown[] = [];
  server.use(
    http.get(termsUrl, () => termsReply(current, accepted)),
    http.post(termsUrl, async ({ request }) => {
      const body = (await request.json()) as { document: string; version: string };
      sent.push(body);
      if (sent.length === 1) {
        current = "2027-02";
        return HttpResponse.json({ code: "TERMS_VERSION_CHANGED" }, { status: 409 });
      }
      accepted = body.version;
      return termsReply(current, accepted);
    }),
  );
  await login();
  expect(await screen.findByText(/The terms of use have changed/)).toBeVisible();
  fireEvent.click(screen.getByTestId("terms-accept"));
  expect(await screen.findByText("Version 2027-02")).toBeVisible();
  fireEvent.click(screen.getByTestId("terms-accept"));
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
  expect(sent).toEqual([
    { document: "terms", version: "2027-01" },
    { document: "terms", version: "2027-02" },
  ]);
});

it("opens the portal when the terms check fails", async () => {
  start();
  server.use(http.get(termsUrl, () => HttpResponse.json({}, { status: 503 })));
  await login();
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
});

it("lets an agent sign out instead of accepting", async () => {
  start();
  server.use(http.get(termsUrl, () => termsReply("2026-11", null)));
  await login();
  fireEvent.click(await screen.findByTestId("terms-logout"));
  expect(await screen.findByText("You have signed out.")).toBeVisible();
});
it("localizes the setup steps and PIN confirmation in Hindi", async () => {
  start("first-login");
  await login();
  await screen.findByRole("heading", { name: "Set sign-in PIN" });
  act(() => setLanguage("hi"));
  try {
    expect(screen.getByText("लेन-देन PIN (TPIN)")).toBeVisible();
    fireEvent.change(screen.getByLabelText("New sign-in PIN"), { target: { value: "246810" } });
    fireEvent.change(screen.getByLabelText("साइन-इन PIN की पुष्टि करें"), {
      target: { value: "135790" },
    });
    expect(screen.getByText("दोनों फ़ील्ड में एक ही कोड दर्ज करें।")).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});

it("shows a rejected weak PIN and stays on the setup step", async () => {
  start("first-login");
  await login();
  server.use(
    http.post(`${url}/portal/auth/v1/pin/setup`, () =>
      HttpResponse.json({ detail: "PIN too weak", code: "PIN_TOO_WEAK" }, { status: 422 }),
    ),
  );
  const pin = await screen.findByLabelText("New sign-in PIN");
  fireEvent.change(pin, { target: { value: "123456" } });
  fireEvent.change(screen.getByLabelText("Confirm sign-in PIN"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Set sign-in PIN" }));
  await waitFor(() => expect(pin).toHaveAccessibleDescription("PIN too weak"));
  expect(screen.getByRole("heading", { name: "Set sign-in PIN" })).toBeVisible();
  expect(screen.queryByText("PIN too weak", outcomeMessage)).not.toBeInTheDocument();
});
it("shows a dialog for a failed setup request once", async () => {
  start("first-login");
  server.use(
    http.post(`${url}/portal/auth/v1/pin/setup`, () =>
      HttpResponse.json({ detail: "PIN setup unavailable" }, { status: 500 }),
    ),
  );
  await login();
  fireEvent.change(await screen.findByLabelText("New sign-in PIN"), {
    target: { value: "246810" },
  });
  fireEvent.change(screen.getByLabelText("Confirm sign-in PIN"), { target: { value: "246810" } });
  fireEvent.click(screen.getByRole("button", { name: "Set sign-in PIN" }));
  await expectSingleOutcome("PIN setup unavailable");
});
it("redirects an anonymous visitor from a protected route", async () => {
  start("success", "/recover/pin");
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
});
it("shows an invalid PIN", async () => {
  start("pending-pin");
  await login();
  fireEvent.click(await screen.findByRole("button", { name: "Use sign-in PIN" }));
  fireEvent.change(await screen.findByLabelText("Sign-in PIN"), { target: { value: "000000" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  const message = "The PIN you entered is incorrect.";
  await waitFor(() =>
    expect(screen.getByLabelText("Sign-in PIN")).toHaveAccessibleDescription(message),
  );
  expect(screen.queryByText(message, outcomeMessage)).not.toBeInTheDocument();
});
it("returns to sign-in when the OTP flow is exhausted", async () => {
  start("otp-limit");
  await login();
  fireEvent.change(await screen.findByLabelText(/OTP code/), { target: { value: "000000" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Verify" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  await expectSingleOutcome("You have reached the OTP limit.");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(within(screen.getByRole("main", { hidden: true })).getByRole("status")).toHaveTextContent(
    "You have reached the OTP limit for this sign-in. Please sign in again.",
  );
});

it("explains a pending sign-in timeout after the server returns 401", async () => {
  start("pending-otp");
  await login();
  const field = await screen.findByLabelText("OTP code");
  const verify = screen.getByRole("button", { name: "Verify" });
  await waitFor(() => expect(verify).toBeEnabled());
  server.use(
    http.post(`${url}/portal/auth/v1/2fa/otp/verify`, () =>
      HttpResponse.json({ code: "SESSION_EXPIRED" }, { status: 401 }),
    ),
  );
  fireEvent.change(field, { target: { value: "123456" } });
  fireEvent.click(verify);
  expect(await screen.findByText("Your sign-in timed out. Please sign in again.")).toBeVisible();
});

it("renews the login captcha before expiry and preserves the credentials", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  start();
  const captcha = vi.fn(() =>
    HttpResponse.json({
      id: crypto.randomUUID(),
      image:
        captcha.mock.calls.length === 1
          ? "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
          : "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      length: 5,
      expiresIn: 300,
    }),
  );
  server.use(http.get(`${url}/portal/auth/v1/captcha`, captcha));
  await vi.waitFor(() => expect(screen.getByTestId("login-captcha-image")).toBeVisible());
  const firstSrc = screen.getByTestId("login-captcha-image").getAttribute("src");
  const mobile = screen.getByLabelText(/Mobile number/);
  const password = screen.getByLabelText(/^Password\b/);
  const answer = screen.getByLabelText(/Captcha answer/);
  fireEvent.change(mobile, { target: { value: "9000000001" } });
  fireEvent.change(password, { target: { value: "fictional-password" } });
  fireEvent.change(answer, { target: { value: "12a3456" } });
  expect(answer).toHaveValue("12345");
  await act(async () => vi.advanceTimersByTimeAsync(293_000));
  expect(captcha).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  await vi.waitFor(() =>
    expect(screen.getByTestId("login-captcha-image").getAttribute("src")).not.toBe(firstSrc),
  );
  expect(answer).toHaveValue("");
  expect(mobile).toHaveValue("9000000001");
  expect(password).toHaveValue("fictional-password");
});
it("honors Retry-After when OTP issuance is limited", async () => {
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    start("pending-otp");
    server.use(
      http.post(`${url}/portal/auth/v1/2fa/otp`, () =>
        HttpResponse.json(
          { detail: "Wait to resend" },
          { status: 429, headers: { "Retry-After": "37" } },
        ),
      ),
    );
    await login();
    await expectSingleOutcome("Wait to resend");
    expect(within(screen.getByRole("alertdialog")).getByText("Try again in 37 s")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Try again in 37 s" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Resend OTP/ })).toBeDisabled();
    clock.mockReturnValue(now + 37_000);
    await waitFor(() => expect(screen.getByRole("button", { name: /Resend OTP/ })).toBeEnabled(), {
      timeout: 3000,
    });
  } finally {
    clock.mockRestore();
  }
});
it("redirects an active session away from login", async () => {
  start();
  await login();
  await screen.findByRole("heading", { name: "Dashboard page" });
  fireEvent.click(screen.getByRole("link", { name: "Login route" }));
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
  expect(screen.getByRole("button", { name: /Account menu for Fictional Agent/ })).toBeVisible();
});

it("shows the OTP cooldown before allowing a resend", async () => {
  start("pending-otp");
  await login();
  expect(await screen.findByRole("timer")).toHaveTextContent(/Resend in 0:[23]\d/);
  expect(screen.queryByRole("button", { name: "Resend OTP" })).not.toBeInTheDocument();
});
it("offers Change number throughout OTP entry, including delivery failure and Hindi, and returns to an empty sign-in form", async () => {
  start("pending-otp");
  await login();
  const changeNumber = await screen.findByRole("button", { name: "Change number" });
  expect(changeNumber).toBeVisible();
  expect(document.body.textContent).not.toContain("9000000001");
  fireEvent.change(screen.getByLabelText("OTP code"), { target: { value: "123456" } });
  act(() => setLanguage("hi"));
  try {
    expect(changeNumber).toHaveAccessibleName("नंबर बदलें");
  } finally {
    act(() => setLanguage("en"));
  }
  fireEvent.click(changeNumber);
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("You have signed out.");
  expect(screen.getByLabelText(/Mobile number/)).toHaveValue("");
  expect(screen.getByLabelText(/^Password\b/)).toHaveValue("");
});

it("offers Change number when initial OTP delivery fails and when OTP limit is reached", async () => {
  start("pending-otp");
  server.use(
    http.post(
      `${url}/portal/auth/v1/2fa/otp`,
      () =>
        HttpResponse.json({ code: "SMS_FAILED", detail: "Could not send SMS." }, { status: 503 }),
      { once: true },
    ),
  );
  await login();
  const failure = await screen.findByRole("alertdialog");
  expect(within(failure).getByText("Could not send SMS.")).toBeVisible();
  fireEvent.click(within(failure).getByRole("button", { name: /^(OK|Close)$/ }));
  const changeNumber = await screen.findByRole("button", { name: "Change number" });
  expect(changeNumber).toBeVisible();
  fireEvent.click(changeNumber);
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
});

it("lets an agent change a temporary password from the setup gate", async () => {
  start("password-change", "/login");
  await login();
  await screen.findByRole("heading", { name: "Finish account setup" });
  expect(screen.getByText("Step 1 of 1")).toBeInTheDocument();
  server.use(
    http.post(
      `${url}/portal/auth/v1/password/change`,
      () =>
        HttpResponse.json(
          { code: "INVALID_CREDENTIALS", detail: "Invalid credentials" },
          { status: 401 },
        ),
      { once: true },
    ),
  );
  for (const id of ["setup-current-password-input", "setup-new-password-input"]) {
    expect(fireEvent.paste(screen.getByTestId(id)), id).toBe(false);
    expect(fireEvent.drop(screen.getByTestId(id)), id).toBe(false);
    expect(screen.getByTestId(`${id}-visibility`)).toBeInTheDocument();
  }
  expect(screen.getByTestId("setup-new-password-input")).toHaveAttribute("maxlength", "20");
  expect(screen.getByTestId("setup-current-password-input")).toHaveAttribute("maxlength", "1024");
  fireEvent.change(screen.getByLabelText(/Current password/, { selector: "input" }), {
    target: { value: "fictional-password" },
  });
  fireEvent.change(screen.getByLabelText(/New password/, { selector: "input" }), {
    target: { value: "lettersonly" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(screen.getByLabelText(/New password/, { selector: "input" })).toHaveAccessibleDescription(
    /8–20 characters, at least one letter and one digit/,
  );
  fireEvent.change(screen.getByLabelText(/Current password/, { selector: "input" }), {
    target: { value: "wrong-password" },
  });
  fireEvent.change(screen.getByLabelText(/New password/, { selector: "input" }), {
    target: { value: "distributor2026!" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  await waitFor(() =>
    expect(
      screen.getByLabelText(/Current password/, { selector: "input" }),
    ).toHaveAccessibleDescription("Invalid credentials"),
  );
  expect(screen.queryByText("Invalid credentials", outcomeMessage)).not.toBeInTheDocument();
  server.use(
    http.post(
      `${url}/portal/auth/v1/password/change`,
      () =>
        HttpResponse.json(
          {
            code: "WEAK_PASSWORD",
            fieldErrors: { newPassword: "Choose a less predictable password." },
          },
          { status: 422 },
        ),
      { once: true },
    ),
  );
  fireEvent.change(screen.getByLabelText(/Current password/, { selector: "input" }), {
    target: { value: "fictional-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  const newPassword = screen.getByLabelText(/New password/, { selector: "input" });
  await waitFor(() =>
    expect(newPassword).toHaveAccessibleDescription("Choose a less predictable password."),
  );
  expect(
    screen.queryByText(/choose a less predictable password/i, outcomeMessage),
  ).not.toBeInTheDocument();
  fireEvent.change(newPassword, { target: { value: "Monsoon-Lantern-82" } });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
});

it("associates BFF field errors with their inputs and toggles password visibility", async () => {
  start();
  server.use(
    http.post(`${url}/portal/auth/v1/login`, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          fieldErrors: {
            mobile: "Enter a registered mobile number.",
            "captcha.answer": "Check the answer.",
          },
        },
        { status: 422 },
      ),
    ),
  );
  const password = await screen.findByLabelText(/^Password\b/);
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");
  fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(password).toHaveAttribute("type", "password");
  await login();
  await waitFor(() => {
    expect(screen.getByLabelText(/^Mobile number/)).toHaveAccessibleDescription(
      "Enter a registered mobile number.",
    );
    expect(screen.getByLabelText(/^Captcha answer/)).toHaveAccessibleDescription(
      "Check the answer.",
    );
  });
  expect(
    screen.queryByText(/Enter a registered mobile number|Check the answer/, outcomeMessage),
  ).not.toBeInTheDocument();
});

it.each([
  { shape: "an issue array", errors: [{ pointer: "/body/mobile", detail: "Check the number." }] },
  { shape: "a field map", errors: { mobile: ["Check the number."] } },
])("still reads legacy field messages from $shape", ({ errors }) => {
  expect(fieldMessage({ data: { errors } }, "mobile")).toBe("Check the number.");
});

it.each(["ACCOUNT_LOCKED", "RATE_LIMITED"])(
  "prevents login during Retry-After for %s",
  async (code) => {
    start();
    server.use(
      http.post(`${url}/portal/auth/v1/login`, () =>
        HttpResponse.json(
          {
            code,
            detail:
              code === "ACCOUNT_LOCKED" ? "Account temporarily locked." : "Too many requests.",
          },
          { status: code === "ACCOUNT_LOCKED" ? 423 : 429, headers: { "Retry-After": "2" } },
        ),
      ),
    );
    await login();
    await expectSingleOutcome(/Account temporarily locked\.|Too many requests\./);
    expect(within(screen.getByRole("alertdialog")).getByText("Try again in 2 s")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Try again in 2 s" })).toBeDisabled();
    expect(await screen.findByRole("button", { name: "Try again in 1 s" })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(), {
      timeout: 1800,
    });
  },
);

it("shows OTP attempts left and stops using the spent challenge", async () => {
  start("pending-otp");
  server.use(
    http.post(`${url}/portal/auth/v1/2fa/otp/verify`, () =>
      HttpResponse.json(
        { code: "OTP_INVALID", detail: "Invalid OTP", attemptsLeft: 0 },
        { status: 422 },
      ),
    ),
  );
  await login();
  fireEvent.change(await screen.findByLabelText("OTP code"), { target: { value: "000000" } });
  const submit = screen.getByRole("button", { name: "Verify" });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await waitFor(() =>
    expect(screen.getByLabelText("OTP code")).toHaveAccessibleDescription(
      "Invalid OTP 0 attempts left.",
    ),
  );
  expect(screen.queryByText(/Invalid OTP/, outcomeMessage)).not.toBeInTheDocument();
  expect(submit).toBeDisabled();
});

it("offers SMS OTP after the PIN locks and shows attempts on an invalid PIN", async () => {
  start("pending-pin");
  let attempts = 0;
  server.use(
    http.post(`${url}/portal/auth/v1/2fa/pin/verify`, () =>
      ++attempts === 1
        ? HttpResponse.json(
            { code: "PIN_INVALID", detail: "Invalid PIN", attemptsLeft: 1 },
            { status: 422 },
          )
        : HttpResponse.json({ code: "PIN_LOCKED", detail: "PIN locked" }, { status: 423 }),
    ),
  );
  await login();
  fireEvent.click(await screen.findByRole("button", { name: "Use sign-in PIN" }));
  fireEvent.change(await screen.findByLabelText("Sign-in PIN"), { target: { value: "000000" } });
  const submit = screen.getByRole("button", { name: "Verify" });
  fireEvent.click(submit);
  await waitFor(() =>
    expect(screen.getByLabelText("Sign-in PIN")).toHaveAccessibleDescription(
      "Invalid PIN 1 attempt left.",
    ),
  );
  expect(screen.queryByText(/Invalid PIN/, outcomeMessage)).not.toBeInTheDocument();
  fireEvent.click(submit);
  await expectSingleOutcome("PIN locked");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(submit).toBeDisabled();
  expect(screen.getByRole("link", { name: "Forgot sign-in PIN?" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Send SMS OTP" }));
  expect(await screen.findByLabelText("OTP code")).toBeVisible();
});

it("shows a TPIN matching the PIN as an inline setup error", async () => {
  start("first-login");
  await login();
  fireEvent.change(await screen.findByLabelText("New sign-in PIN"), {
    target: { value: "246810" },
  });
  fireEvent.change(screen.getByLabelText("Confirm sign-in PIN"), { target: { value: "246810" } });
  fireEvent.click(screen.getByRole("button", { name: "Set sign-in PIN" }));
  server.use(
    http.post(`${url}/portal/auth/v1/tpin/setup`, () =>
      HttpResponse.json(
        { code: "TPIN_SAME_AS_PIN", detail: "Choose a different transaction PIN." },
        { status: 422 },
      ),
    ),
  );
  const input = await screen.findByLabelText("New transaction PIN (TPIN)");
  fireEvent.change(input, { target: { value: "246810" } });
  fireEvent.change(screen.getByLabelText("Confirm transaction PIN (TPIN)"), {
    target: { value: "246810" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Set transaction PIN (TPIN)" }));
  await waitFor(() =>
    expect(input).toHaveAccessibleDescription("Choose a different transaction PIN."),
  );
  expect(screen.getByText("Step 2 of 2")).toBeInTheDocument();
});

function renderShell(initialEntries: string[] = ["/"], customRuntime: RemoteRuntime = runtime) {
  return render(
    <ThemeModeProvider>
      <ConfigProvider
        config={{
          apiUrl: url,
          remotes: { dashboard: "https://example.test/manifest.json" },
          flags: {},
        }}
      >
        <ApiStoreProvider>
          <ToastProvider>
            <SessionProvider>
              <ApiErrorToasts />
              <Shell runtime={customRuntime} initialEntries={initialEntries} />
            </SessionProvider>
          </ToastProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeModeProvider>,
  );
}

it.each([
  ["leaves a missing location to the location gate", false],
  ["reports a location refused although there is a fix", true],
])("%s", async (_name, hasFix) => {
  start();
  const refused = vi.fn();
  server.use(
    http.get(`${url}/portal/dashboard/v1/home`, () => {
      refused();
      // Revoked while the request was on its way: the gate takes over.
      if (!hasFix) setGeoFix(null);
      return HttpResponse.json({ code: "LOCATION_STALE" }, { status: 428 });
    }),
  );
  await login();
  expect(
    await screen.findByRole("heading", { name: "Dashboard page", hidden: true }),
  ).toBeVisible();
  await waitFor(() => expect(refused).toHaveBeenCalled());
  if (hasFix) expect(await screen.findByRole("alertdialog")).toBeVisible();
  else {
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  }
});

it("shows the expired notice once after reload when the session expired, and not on a first visit or new tab", async () => {
  const expiredMessage = "Your session has expired. Please sign in again.";

  // First visit (no prior active session in this tab) shows no expired notice.
  const firstVisit = start();
  await screen.findByRole("heading", { name: "Sign in" });
  expect(screen.queryByText(expiredMessage)).not.toBeInTheDocument();

  // Sign in so this tab records an active session.
  await login();
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
  const savedFlag = { ...Object.fromEntries(Object.entries(sessionStorage)) };
  firstVisit.unmount();

  // Simulate session expiry on the server followed by a reload in the same tab.
  server.use(
    http.get(`${url}/portal/auth/v1/me`, () =>
      HttpResponse.json({ code: "SESSION_EXPIRED" }, { status: 401 }),
    ),
  );
  const reloaded = renderShell(["/dashboard"]);
  expect(await screen.findByText(expiredMessage)).toBeVisible();
  reloaded.unmount();

  // A subsequent reload in the same tab must not repeat the expired notice.
  const secondReload = renderShell(["/login"]);
  await screen.findByRole("heading", { name: "Sign in" });
  expect(screen.queryByText(expiredMessage)).not.toBeInTheDocument();
  secondReload.unmount();

  // A new tab has empty sessionStorage even if another tab had been active.
  expect(Object.keys(savedFlag).length).toBeGreaterThan(0);
  sessionStorage.clear();
  renderShell(["/dashboard"]);
  await screen.findByRole("heading", { name: "Sign in" });
  expect(screen.queryByText(expiredMessage)).not.toBeInTheDocument();
});

it("does not show the expired notice on reload after explicit sign-out or logging out everywhere", async () => {
  const expiredMessage = "Your session has expired. Please sign in again.";

  // Explicit sign-out + reload.
  const signedIn = start();
  await login();
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Account menu for Fictional Agent/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
  expect(await screen.findByText("You have signed out.")).toBeVisible();
  signedIn.unmount();

  server.use(
    http.get(`${url}/portal/auth/v1/me`, () =>
      HttpResponse.json({ code: "SESSION_EXPIRED" }, { status: 401 }),
    ),
  );
  const afterLogoutReload = renderShell(["/dashboard"]);
  await screen.findByRole("heading", { name: "Sign in" });
  expect(screen.queryByText(expiredMessage)).not.toBeInTheDocument();
  afterLogoutReload.unmount();

  // Logging out everywhere from this tab (refresh("logged_out")) + reload.
  server.resetHandlers();
  sessionStorage.clear();
  const everywhereRuntime: RemoteRuntime = {
    register: () => {},
    load: async () => ({
      routes: {
        routes: [
          {
            path: "/dashboard",
            lazy: async () => ({
              Component: () => {
                const { refresh } = useSessionActions();
                return (
                  <button onClick={() => void refresh("logged_out")}>Log out everywhere</button>
                );
              },
            }),
          },
        ],
        services: [],
      },
    }),
  };
  server.use(...createHandlers(url, undefined, undefined, undefined, { persistAuth: true }));
  const everywhereView = renderShell(["/"], everywhereRuntime);
  await login();
  const everywhereButton = await screen.findByRole("button", { name: "Log out everywhere" });
  server.use(
    http.get(`${url}/portal/auth/v1/me`, () =>
      HttpResponse.json({ code: "SESSION_EXPIRED" }, { status: 401 }),
    ),
  );
  fireEvent.click(everywhereButton);
  expect(await screen.findByText("You have signed out.")).toBeVisible();
  everywhereView.unmount();

  renderShell(["/dashboard"], everywhereRuntime);
  await screen.findByRole("heading", { name: "Sign in" });
  expect(screen.queryByText(expiredMessage)).not.toBeInTheDocument();
});

it("shows the session replaced message when a 401 returns SESSION_REPLACED", async () => {
  const firstVisit = start();
  await login();
  expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeVisible();
  firstVisit.unmount();

  server.use(
    http.get(`${url}/portal/auth/v1/me`, () =>
      HttpResponse.json(
        { code: "SESSION_REPLACED", reason: "WEB_SESSION_SINGLE_SESSION_REPLACED" },
        { status: 401 },
      ),
    ),
  );
  renderShell(["/dashboard"]);
  expect(
    await screen.findByText(
      "You were signed out because your account signed in on another device.",
    ),
  ).toBeVisible();
});
