import { expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { apiUrl, open, server } from "./harness";
import { Component as ChangePin } from "../src/ChangePinPage";
import { Component as ChangeTpin } from "../src/ChangeTpinPage";
import { Component as ChangePassword } from "../src/ChangePasswordPage";

const field = (name: string) =>
  screen.getByLabelText(new RegExp(`^${name}`), { selector: "input" });
const fill = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const waitForButton = (name: string) => screen.findByRole("button", { name });
function failOnce(path: string, code: string, status: number, headers?: HeadersInit) {
  server.use(
    http.post(
      `${apiUrl}/portal/auth/v1/${path}`,
      () => HttpResponse.json({ code }, { status, headers }),
      {
        once: true,
      },
    ),
  );
}

it.each([
  ["PIN", ChangePin, ["Current PIN", "New PIN", "Confirm PIN"]],
  ["password", ChangePassword, ["Current password", "New password", "Confirm password"]],
] as const)(
  "opens %s change fields empty with saved-credential fill disabled",
  async (kind, page, labels) => {
    await open(page, { requireActive: true });
    await waitForButton(`Change ${kind}`);
    for (const label of labels) {
      expect(field(label)).toHaveValue("");
      expect(field(label)).toHaveAttribute("autocomplete", "new-password");
    }
  },
);

async function pin(current = "246810", next = "864209") {
  await waitForButton("Change PIN");
  fill("Current PIN", current);
  fill("New PIN", next);
  fill("Confirm PIN", next);
  click("Change PIN");
}

async function tpin(otp = "123456", next = "864209") {
  await waitForButton("Change TPIN");
  fill("OTP", otp);
  fill("New TPIN", next);
  fill("Confirm TPIN", next);
  click("Change TPIN");
}

async function password(current = "fictional-password", next = "Monsoon-Lantern-82") {
  await waitForButton("Change password");
  fill("Current password", current);
  fill("New password", next);
  fill("Confirm password", next);
  click("Change password");
}

it("changes PIN, refreshes the session and keeps the success message after refresh", async () => {
  let sessionReads = 0;
  await open(ChangePin, {
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/auth/v1/me`, () => {
        sessionReads++;
      }),
    ],
  });
  await pin();
  const success = await screen.findByRole("status");
  expect(success).toHaveTextContent("Your PIN has been changed.");
  expect(success).toHaveFocus();
  expect(sessionReads).toBe(2);
  expect(screen.queryByLabelText("Current PIN", { exact: true })).toBeNull();
});

it.each([
  ["wrong PIN", "123456", "864209", "The current PIN is incorrect. 2 attempts left."],
  ["weak PIN", "246810", "111111", "Choose a PIN without repeated or consecutive digits."],
  ["same as TPIN", "246810", "135790", "Choose a TPIN that differs from your PIN."],
])("clears PIN fields for %s", async (_case, current, next, message) => {
  await open(ChangePin, { requireActive: true });
  await pin(current, next);
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  for (const label of ["Current PIN", "New PIN", "Confirm PIN"]) {
    expect(screen.getByLabelText(label, { exact: true })).toHaveValue("");
  }
});

it("gives a locked PIN user contact and sign-out guidance", async () => {
  await open(ChangePin, { requireActive: true });
  failOnce("pin/change", "PIN_LOCKED", 423);
  await pin();
  expect(await screen.findByRole("alert")).toHaveTextContent("Contact support");
  expect(screen.getByRole("alert")).toHaveTextContent("use SMS OTP");
  expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
});

it("respects Retry-After when PIN changes are rate limited", async () => {
  await open(ChangePin, { requireActive: true });
  failOnce("pin/change", "RATE_LIMITED", 429, { "Retry-After": "60" });
  await pin();
  expect(await screen.findByRole("timer")).toHaveTextContent(/Try again in (59|60) seconds/);
  fill("Current PIN", "246810");
  fill("New PIN", "864209");
  fill("Confirm PIN", "864209");
  expect(await waitForButton("Change PIN")).toBeDisabled();
});

it("changes TPIN through all three steps and reads the cooldown from the refreshed session", async () => {
  let sessionReads = 0;
  await open(ChangeTpin, {
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/auth/v1/me`, () => {
        sessionReads++;
      }),
    ],
  });
  expect(await waitForButton("Send OTP")).toHaveFocus();
  expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  click("Send OTP");
  expect(await screen.findByRole("timer")).toHaveTextContent(/Resend in 0:[23]\d/);
  expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  expect(screen.getByLabelText("OTP", { exact: true })).toHaveFocus();
  for (const label of ["OTP", "New TPIN", "Confirm TPIN"]) {
    expect(field(label)).toHaveValue("");
    expect(field(label)).toHaveAttribute("autocomplete", label === "OTP" ? "off" : "new-password");
  }
  expect(screen.queryByRole("button", { name: "Resend OTP" })).toBeNull();

  await tpin();
  const success = await screen.findByRole("status");
  expect(success).toHaveTextContent("Your TPIN has been changed.");
  expect(success).toHaveFocus();
  expect(screen.getByText("Step 3 of 3")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(/Money transactions are paused until .* IST/);
  expect(sessionReads).toBe(2);
  expect(screen.queryByLabelText("New TPIN", { exact: true })).toBeNull();
});

it("resends TPIN OTP after the timer and respects the send cap", async () => {
  await open(ChangeTpin, { requireActive: true });
  const initial = {
    id: "00000000-0000-4000-8000-000000000001",
    expiresIn: 180,
    resendIn: 1,
    sendsLeft: 1,
  };
  server.use(
    http.post(`${apiUrl}/portal/auth/v1/tpin/change/otp`, () => HttpResponse.json(initial), {
      once: true,
    }),
    http.post(`${apiUrl}/portal/auth/v1/tpin/change/otp`, () =>
      HttpResponse.json({
        ...initial,
        id: "00000000-0000-4000-8000-000000000002",
        resendIn: null,
        sendsLeft: 0,
      }),
    ),
  );
  await waitForButton("Send OTP");
  click("Send OTP");
  expect(await screen.findByRole("timer")).toHaveTextContent("Resend in 0:01");
  fill("OTP", "123456");
  await screen.findByRole("button", { name: "Resend OTP" }, { timeout: 3000 });
  click("Resend OTP");
  expect(await screen.findByText("No more codes can be sent")).toBeVisible();
  expect(screen.getByLabelText("OTP", { exact: true })).toHaveValue("");
  expect(screen.getByLabelText("OTP", { exact: true })).toHaveFocus();
});

it.each([
  ["wrong OTP", "654321", "864209", /The OTP is incorrect. 2 attempts left./, false],
  ["weak TPIN", "123456", "111111", /without repeated or consecutive digits/, true],
  ["same as PIN", "123456", "246810", /Choose a TPIN that differs from your PIN\./, true],
])("handles %s and clears the submitted values", async (_case, code, next, message, used) => {
  await open(ChangeTpin, { requireActive: true });
  await waitForButton("Send OTP");
  click("Send OTP");
  await tpin(code, next);
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  for (const label of ["OTP", "New TPIN", "Confirm TPIN"]) {
    expect(screen.getByLabelText(label, { exact: true })).toHaveValue("");
  }
  if (used) expect(screen.getByText("Request a new OTP to continue.")).toBeVisible();
});

it.each([
  ["OTP_LIMIT_REACHED", 429, "Start again"],
  ["TPIN_LOCKED", 423, "Contact support"],
  ["TPIN_SETUP_REQUIRED", 403, "Set up your TPIN"],
] as const)("handles %s after TPIN verification", async (code, status, message) => {
  await open(ChangeTpin, { requireActive: true });
  await waitForButton("Send OTP");
  click("Send OTP");
  failOnce("tpin/change", code, status);
  await tpin();
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  if (code === "OTP_LIMIT_REACHED") {
    click("Start again");
    expect(await waitForButton("Send OTP")).toHaveFocus();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  }
  if (code === "TPIN_SETUP_REQUIRED") {
    expect(screen.getByRole("link", { name: "Go to setup" })).toHaveAttribute("href", "/setup");
  }
});

it("validates and shows or hides a new password, then refreshes after changing it", async () => {
  let sessionReads = 0;
  await open(ChangePassword, {
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/auth/v1/me`, () => {
        sessionReads++;
      }),
    ],
  });
  const submit = await waitForButton("Change password");
  fill("Current password", "fictional-password");
  fill("New password", "too-short");
  fill("Confirm password", "too-short");
  fireEvent.click(submit);
  expect(field("New password")).toHaveAccessibleDescription(
    /8–20 characters, at least one letter and one digit/i,
  );
  expect(field("New password")).toHaveAttribute("aria-invalid", "true");
  expect(field("New password")).toHaveFocus();
  expect(field("New password")).toHaveAttribute("maxlength", "20");
  for (const [id, label] of [
    ["profile-password-current", "Current password"],
    ["profile-password-next", "New password"],
    ["profile-password-confirm", "Confirm password"],
  ] as const) {
    expect(fireEvent.paste(field(label)), label).toBe(false);
    expect(fireEvent.drop(field(label)), label).toBe(false);
    expect(screen.getByTestId(`${id}-visibility`)).toBeInTheDocument();
  }
  expect(field("Current password")).toHaveAttribute("maxlength", "1024");
  expect(field("Confirm password")).toHaveAttribute("maxlength", "20");
  click("Show new password");
  expect(field("New password")).toHaveAttribute("type", "text");
  click("Hide new password");
  expect(field("New password")).toHaveAttribute("type", "password");
  server.use(
    http.post(
      `${apiUrl}/portal/auth/v1/password/change`,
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
  await password("fictional-password", "distributor2026!");
  await waitFor(() =>
    expect(field("New password")).toHaveAccessibleDescription(
      /choose a less predictable password/i,
    ),
  );
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await password();
  const success = await screen.findByRole("status");
  expect(success).toHaveTextContent("Your password has been changed.");
  expect(success).toHaveFocus();
  expect(sessionReads).toBe(2);
});

it("explains the lock consequence of a wrong current password and clears the fields", async () => {
  await open(ChangePassword, { requireActive: true });
  await password("wrong-fictional-password");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Wrong attempts count towards a temporary login lock",
  );
  for (const label of ["Current password", "New password", "Confirm password"]) {
    expect(field(label)).toHaveValue("");
  }
});

it("shows account lock feedback for password changes", async () => {
  await open(ChangePassword, { requireActive: true });
  failOnce("password/change", "ACCOUNT_LOCKED", 423);
  await password();
  expect(await screen.findByRole("alert")).toHaveTextContent("Your account is temporarily locked");
});
