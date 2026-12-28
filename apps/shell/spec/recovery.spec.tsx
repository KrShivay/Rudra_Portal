import { setLanguage, ThemeModeProvider, ToastProvider } from "@rd/ui";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { ApiErrorToasts, ApiStoreProvider, ConfigProvider, SessionProvider } from "@rd/platform";
import { PasswordRecoveryPage, PinRecoveryPage } from "../src/auth/recovery";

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
const id = "00000000-0000-4000-8000-000000000001";
const problem = (status: number, detail: string, headers?: Record<string, string>) =>
  HttpResponse.json({ title: detail, detail }, { status, headers });
let pending = false;
const server = setupServer(
  http.get(`${url}/portal/auth/v1/me`, () =>
    pending
      ? HttpResponse.json({ code: "TWO_FACTOR_REQUIRED" }, { status: 403 })
      : problem(401, "Session expired"),
  ),
  http.get(`${url}/portal/auth/v1/2fa`, () => HttpResponse.json({ methods: ["otp", "pin"] })),
  http.get(`${url}/portal/auth/v1/captcha`, () =>
    HttpResponse.json({
      id,
      image:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      length: 5,
      expiresIn: 180,
    }),
  ),
  http.post(`${url}/portal/auth/v1/recovery/:kind`, () =>
    HttpResponse.json({ id, expiresIn: 180, resendIn: 30, sendsLeft: 2 }),
  ),
  http.post(`${url}/portal/auth/v1/recovery/:kind/verify`, () =>
    HttpResponse.json({ resetToken: "a".repeat(43), expiresIn: 180 }),
  ),
  http.post(`${url}/portal/auth/v1/recovery/:kind/reset`, ({ params }) => {
    if (params.kind === "pin") pending = false;
    return HttpResponse.json({ status: "ok" });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  pending = false;
  vi.useRealTimers();
});
afterAll(() => server.close());

function fixture(kind: "password" | "pin") {
  pending = kind === "pin";
  return render(
    <ThemeModeProvider>
      <MemoryRouter>
        <ConfigProvider config={{ apiUrl: url, remotes: {}, flags: {} }}>
          <ApiStoreProvider>
            <ToastProvider>
              <SessionProvider>
                <ApiErrorToasts />
                {kind === "pin" ? <PinRecoveryPage /> : <PasswordRecoveryPage />}
              </SessionProvider>
            </ToastProvider>
          </ApiStoreProvider>
        </ConfigProvider>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
}
async function start(mobile = "9000000001") {
  await screen.findByTestId("recovery-captcha-image");
  const mobileInput = screen.getByLabelText(/Mobile number/);
  if (!mobileInput.hasAttribute("readonly"))
    fireEvent.change(mobileInput, { target: { value: mobile } });
  fireEvent.change(screen.getByLabelText(/^Security answer/, { selector: "input" }), {
    target: { value: "3" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send OTP" }));
  await screen.findByLabelText(/OTP/);
}
async function verify() {
  fireEvent.change(screen.getByLabelText(/OTP/), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify OTP" }));
}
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

it.each(["pin", "tpin"] as const)(
  "resets a password with the challenge id and %s",
  async (type) => {
    const requests: unknown[] = [];
    server.use(
      http.post(`${url}/portal/auth/v1/recovery/password/verify`, async ({ request }) => {
        requests.push(await request.json());
        return HttpResponse.json({ resetToken: "a".repeat(43), expiresIn: 180 });
      }),
      http.post(`${url}/portal/auth/v1/recovery/password/reset`, async ({ request }) => {
        const body = (await request.json()) as { newPassword: string };
        requests.push(body);
        if (body.newPassword === "distributor2026!")
          return HttpResponse.json(
            {
              code: "WEAK_PASSWORD",
              fieldErrors: { newPassword: "Choose a less predictable password." },
            },
            { status: 422 },
          );
        return HttpResponse.json({ status: "ok" });
      }),
    );
    fixture("password");
    await screen.findByTestId("recovery-captcha-image");
    expect(
      screen.getByText(/use your Web PIN or TPIN and either your PAN or date of birth/i),
    ).toBeVisible();
    for (const label of [/^Mobile number/, /^Security answer/]) {
      const input = screen.getByLabelText(label, { selector: "input" });
      expect(input).toHaveValue("");
      expect(input).toHaveAttribute("autocomplete", "off");
    }
    const answer = screen.getByLabelText(/^Security answer/, { selector: "input" });
    expect(answer).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show Security answer" }));
    expect(answer).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide Security answer" }));
    expect(answer).toHaveAttribute("type", "password");
    await start();
    expect(screen.queryByRole("button", { name: "Refresh captcha" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Security answer")).not.toBeInTheDocument();
    expect(screen.getByLabelText("OTP", { exact: true })).toHaveValue("");
    expect(screen.getByLabelText("OTP", { exact: true })).toHaveAttribute("autocomplete", "off");
    expect(screen.getByRole("timer")).toHaveTextContent(/Resend in 0:[23]\d/);
    expect(screen.queryByRole("button", { name: "Resend OTP" })).not.toBeInTheDocument();
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    await verify();
    await screen.findByLabelText(/^New password/, { selector: "input" });
    expect(screen.queryByRole("button", { name: "Refresh captcha" })).not.toBeInTheDocument();
    expect(screen.getByTestId("recovery-contact-support")).toHaveAttribute(
      "href",
      "/legal/grievance",
    );
    if (type === "pin") {
      fireEvent.mouseDown(within(screen.getByTestId("recovery-secret-type")).getByRole("button"));
      fireEvent.click(screen.getByTestId("recovery-secret-pin"));
    }
    const label = type === "pin" ? /^Web PIN$/ : /^Transaction PIN/;
    for (const field of [/New password/, label, /PAN/]) {
      const input = screen.getByLabelText(field, { selector: "input[type=password]" });
      expect(input).toHaveValue("");
      expect(input).toHaveAttribute("autocomplete", "new-password");
    }
    const newPassword = screen.getByLabelText(/^New password/, { selector: "input" });
    expect(fireEvent.paste(newPassword)).toBe(false);
    expect(fireEvent.drop(newPassword)).toBe(false);
    expect(screen.getByTestId("recovery-new-password-input-visibility")).toBeInTheDocument();
    expect(newPassword).toHaveAttribute("maxlength", "20");
    expect(fireEvent.paste(screen.getByLabelText(/PAN/, { selector: "input" }))).toBe(true);
    fireEvent.change(newPassword, { target: { value: "distributor2026!" } });
    fireEvent.change(screen.getByLabelText(label, { selector: "input" }), {
      target: { value: "123456" },
    });
    fireEvent.change(screen.getByLabelText(/PAN/, { selector: "input[type=password]" }), {
      target: { value: "ABCDE1234F" },
    });
    expect(screen.getByText("Step 3 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() =>
      expect(newPassword).toHaveAccessibleDescription("Choose a less predictable password."),
    );
    expect(
      screen.queryByText(/choose a less predictable password/i, outcomeMessage),
    ).not.toBeInTheDocument();
    fireEvent.change(newPassword, { target: { value: "Monsoon-Lantern-82" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("link", { name: "Go to login" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(requests).toEqual([
      { mobile: "9000000001", id, code: "123456" },
      ...["distributor2026!", "Monsoon-Lantern-82"].map((replacement) => ({
        resetToken: "a".repeat(43),
        newPassword: replacement,
        secret: { type, value: "123456" },
        proof: { type: "pan", value: "ABCDE1234F" },
      })),
    ]);
  },
);
it("resets the PIN and refreshes the revoked session", async () => {
  const me = vi.fn(() =>
    pending
      ? HttpResponse.json({ code: "TWO_FACTOR_REQUIRED" }, { status: 403 })
      : problem(401, "Session expired"),
  );
  server.use(http.get(`${url}/portal/auth/v1/me`, me));
  fixture("pin");
  expect(
    await screen.findByText(/you will need your transaction PIN \(TPIN\), PAN, or date of birth/i),
  ).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Send OTP" }));
  expect(screen.queryByLabelText(/Mobile number|Security answer/)).not.toBeInTheDocument();
  await screen.findByLabelText(/OTP/);
  await verify();
  fireEvent.change(await screen.findByLabelText("New sign-in PIN"), {
    target: { value: "246801" },
  });
  fireEvent.change(
    screen.getByLabelText("Transaction PIN (TPIN)", { selector: "input[type=password]" }),
    {
      target: { value: "135790" },
    },
  );
  fireEvent.click(screen.getByRole("button", { name: "Reset sign-in PIN" }));
  await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole("status")).toHaveTextContent("Your sign-in PIN has been reset");
  expect(screen.getByRole("link", { name: "Go to login" })).toHaveAttribute("href", "/login");
});
it("localizes the PIN recovery proof field and its choices in Hindi", async () => {
  fixture("pin");
  fireEvent.click(await screen.findByRole("button", { name: "Send OTP" }));
  await screen.findByLabelText(/OTP/);
  await verify();
  await screen.findByRole("button", { name: /Proof type/ });
  act(() => setLanguage("hi"));
  try {
    expect(
      screen.getByLabelText("लेन-देन PIN (TPIN)", { selector: "input[type=password]" }),
    ).toBeVisible();
    fireEvent.mouseDown(screen.getByRole("button", { name: /प्रमाण का प्रकार/ }));
    expect(await screen.findByRole("option", { name: "जन्म तिथि" })).toBeVisible();
    expect(screen.getByRole("option", { name: "पैन" })).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});

it("displays captcha errors and fetches a fresh question", async () => {
  const captcha = vi.fn(() =>
    HttpResponse.json({
      id,
      image:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      length: 5,
      expiresIn: 180,
    }),
  );
  server.use(
    http.get(`${url}/portal/auth/v1/captcha`, captcha),
    http.post(`${url}/portal/auth/v1/recovery/password`, () =>
      HttpResponse.json(
        { code: "CAPTCHA_INVALID", detail: "Invalid or expired captcha" },
        { status: 422 },
      ),
    ),
  );
  fixture("password");
  await screen.findByTestId("recovery-captcha-image");
  fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: "9000000001" } });
  fireEvent.change(screen.getByLabelText(/^Security answer/, { selector: "input" }), {
    target: { value: "12345" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send OTP" }));
  await waitFor(() =>
    expect(
      screen.getByLabelText(/^Security answer/, { selector: "input" }),
    ).toHaveAccessibleDescription("Invalid or expired captcha"),
  );
  expect(screen.queryByText("Invalid or expired captcha", outcomeMessage)).not.toBeInTheDocument();
  await waitFor(() => expect(captcha).toHaveBeenCalledTimes(2));
});
it("shows a dialog for a failed captcha load and enables sending only after a reload", async () => {
  server.use(
    http.get(
      `${url}/portal/auth/v1/captcha`,
      () => problem(500, "Could not load security question"),
      {
        once: true,
      },
    ),
  );
  fixture("password");
  await expectSingleOutcome("Could not load security question");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  const reload = await screen.findByRole("button", { name: "Reload captcha" });
  expect(screen.getByRole("button", { name: "Send OTP" })).toBeDisabled();
  fireEvent.click(reload);
  expect(await screen.findByTestId("recovery-captcha-image")).toBeVisible();
  expect(screen.getByRole("button", { name: "Send OTP" })).toBeEnabled();
});

it("renews the recovery captcha before expiry and preserves the mobile number", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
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
  fixture("password");
  await vi.waitFor(() => expect(screen.getByTestId("recovery-captcha-image")).toBeVisible());
  const firstSrc = screen.getByTestId("recovery-captcha-image").getAttribute("src");
  const mobile = screen.getByLabelText(/Mobile number/);
  const answer = screen.getByLabelText(/^Security answer/, { selector: "input" });
  fireEvent.change(mobile, { target: { value: "9000000001" } });
  fireEvent.change(answer, { target: { value: "12345" } });
  await act(async () => vi.advanceTimersByTimeAsync(293_000));
  expect(captcha).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  await vi.waitFor(() =>
    expect(screen.getByTestId("recovery-captcha-image").getAttribute("src")).not.toBe(firstSrc),
  );
  expect(answer).toHaveValue("");
  expect(mobile).toHaveValue("9000000001");
});
it("shows expired OTP errors and preserves the recovery step", async () => {
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/password/verify`, () =>
      HttpResponse.json({ code: "OTP_EXPIRED", detail: "OTP expired" }, { status: 422 }),
    ),
  );
  fixture("password");
  await start();
  await verify();
  await waitFor(() =>
    expect(screen.getByLabelText("OTP")).toHaveAccessibleDescription("OTP expired"),
  );
  expect(screen.queryByText("OTP expired", outcomeMessage)).not.toBeInTheDocument();
});
it("resends after the cooldown and verifies the replacement challenge", async () => {
  const laterId = "00000000-0000-4000-8000-000000000002";
  let sent = 0;
  let verified: unknown;
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/password`, () =>
      HttpResponse.json({
        id: ++sent === 1 ? id : laterId,
        expiresIn: 180,
        resendIn: 30,
        sendsLeft: 2,
      }),
    ),
    http.post(`${url}/portal/auth/v1/recovery/password/verify`, async ({ request }) => {
      verified = await request.json();
      return HttpResponse.json({ resetToken: "a".repeat(43), expiresIn: 180 });
    }),
  );
  fixture("password");
  await start();
  const time = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(time + 31_000);
  try {
    const resend = await screen.findByRole("button", { name: "Resend OTP" }, { timeout: 3000 });
    fireEvent.click(resend);
    expect(screen.queryByLabelText("OTP", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh captcha" })).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send new OTP" })).toBeEnabled());
    fireEvent.change(screen.getByLabelText(/^Security answer/, { selector: "input" }), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send new OTP" }));
    await screen.findByLabelText("OTP", { exact: true });
    expect(sent).toBe(2);
    await verify();
    await screen.findByLabelText(/^New password/, { selector: "input" });
    expect(verified).toEqual({ mobile: "9000000001", id: laterId, code: "123456" });
  } finally {
    clock.mockRestore();
  }
});
it("shows Retry-After and disables attempts while rate limited", async () => {
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/password`, () =>
      problem(429, "Too many requests", {
        "Retry-After": "45",
        "X-Request-ID": "fictional-request",
      }),
    ),
  );
  fixture("password");
  await screen.findByTestId("recovery-captcha-image");
  fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: "9000000001" } });
  fireEvent.change(screen.getByLabelText(/^Security answer/, { selector: "input" }), {
    target: { value: "3" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send OTP" }));
  await expectSingleOutcome("Too many requests");
  const outcome = within(screen.getByRole("alertdialog"));
  expect(outcome.getByText("Try again in 45 s")).toBeVisible();
  expect(outcome.getByText("Ref fictiona")).toBeVisible();
  fireEvent.click(outcome.getByTestId("support-details-toggle"));
  expect(outcome.getByText("Ref fictional-request")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.getByRole("button", { name: "Try again in 45 s" })).toBeDisabled();
});
it("uses the same generic OTP response for an unknown mobile", async () => {
  fixture("password");
  await start("9000000099");
  expect(screen.getByText("If the mobile number is eligible, an OTP has been sent.")).toBeVisible();
});

it("shows the send cap and prevents another resend", async () => {
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/password`, () =>
      HttpResponse.json({ id, expiresIn: 180, resendIn: null, sendsLeft: 0 }),
    ),
  );
  fixture("password");
  await start();
  expect(screen.getByText("No more codes can be sent")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Resend OTP" })).not.toBeInTheDocument();
});

async function enterPinReset() {
  fixture("pin");
  fireEvent.click(await screen.findByRole("button", { name: "Send OTP" }));
  await screen.findByLabelText("OTP");
  await verify();
  const input = await screen.findByLabelText("New sign-in PIN");
  fireEvent.change(input, { target: { value: "246801" } });
  fireEvent.change(screen.getByLabelText("Transaction PIN (TPIN)", { selector: "input" }), {
    target: { value: "135790" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Reset sign-in PIN" }));
  return input;
}

it.each([
  ["PIN_TOO_WEAK", "Choose a PIN without repeated or consecutive digits."],
  ["TPIN_SAME_AS_PIN", "Your PIN and TPIN must be different."],
])("shows %s inline on the new recovery PIN", async (code, message) => {
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/pin/reset`, () =>
      HttpResponse.json({ code, detail: message }, { status: 422 }),
    ),
  );
  const input = await enterPinReset();
  await waitFor(() => expect(input).toHaveAccessibleDescription(message));
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("Step 3 of 3")).toBeInTheDocument();
  expect(screen.queryByText(message, outcomeMessage)).not.toBeInTheDocument();
});

it("shows the remaining proof attempts and keeps the reset step", async () => {
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/pin/reset`, () =>
      HttpResponse.json(
        {
          code: "PROOF_INVALID",
          detail: "Could not verify your recovery details.",
          attemptsLeft: 2,
        },
        { status: 422 },
      ),
    ),
  );
  await enterPinReset();
  await waitFor(() =>
    expect(
      screen.getByLabelText("Transaction PIN (TPIN)", { selector: "input" }),
    ).toHaveAccessibleDescription("Could not verify your recovery details. 2 attempts left."),
  );
  expect(
    screen.queryByText(/Could not verify your recovery details/, outcomeMessage),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reset sign-in PIN" })).toBeEnabled();
});

it("ends recovery when the OTP flow limit is reached and lets the agent start again", async () => {
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/password/verify`, () =>
      HttpResponse.json(
        { code: "OTP_LIMIT_REACHED", detail: "You have reached the limit for this OTP." },
        { status: 429 },
      ),
    ),
  );
  fixture("password");
  await start();
  await verify();
  await expectSingleOutcome("You have reached the limit for this OTP.");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByLabelText("OTP")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Contact support" })).toHaveAttribute(
    "href",
    "/legal/grievance",
  );
  fireEvent.click(screen.getByRole("button", { name: "Start again" }));
  expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Send OTP" })).toBeEnabled());
});

it("ends PIN recovery with a support message if the PIN is locked", async () => {
  server.use(
    http.post(`${url}/portal/auth/v1/recovery/pin/reset`, () =>
      HttpResponse.json(
        { code: "PIN_LOCKED", detail: "Contact support to unlock your PIN." },
        { status: 423 },
      ),
    ),
  );
  await enterPinReset();
  await expectSingleOutcome("Contact support to unlock your PIN.");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.getByRole("link", { name: "Contact support" })).toHaveAttribute(
    "href",
    "/legal/grievance",
  );
  expect(screen.queryByRole("button", { name: "Reset sign-in PIN" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to verification" })).toHaveAttribute(
    "href",
    "/2fa",
  );
});

it("shows every missing request field at once and focuses the first", async () => {
  fixture("password");
  await screen.findByTestId("recovery-captcha-image");
  fireEvent.click(screen.getByTestId("recovery-send-otp"));
  expect(await screen.findByText("Enter your 10-digit mobile number.")).toBeVisible();
  expect(screen.getByText("Enter the digits shown above.")).toBeVisible();
  expect(screen.getByTestId("recovery-mobile-input")).toHaveFocus();
});
