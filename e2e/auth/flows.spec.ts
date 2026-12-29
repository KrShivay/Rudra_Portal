import type { Page } from "@playwright/test";
import { fixtureProofs, test, expect } from "../support/fixtures";
import { geoHeader, geoHeaders } from "../support/geo";
import {
  apiUrl,
  captureOtpChallenge,
  fixtures,
  readOtp,
  resetFixtures,
  solvePageCaptcha,
} from "../support/helpers";
import { openAccountMenu, openSecurityMenu, primaryNavigation } from "../support/navigation";

test.beforeEach(async () => {
  await resetFixtures();
});

async function answerCaptcha(page: Page, recovery = false) {
  const answer = await solvePageCaptcha(page, recovery);
  // The answer field has a show/hide button labelled after it, so select the textbox.
  await page
    .getByRole("textbox", { name: recovery ? "Security answer" : "Captcha answer", exact: true })
    .fill(answer);
}

async function fillCredentials(page: Page, mobile: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Mobile number").focus();
  await page.getByLabel("Mobile number").fill(mobile);
  await page.getByLabel(/^Password\b/).focus();
  await page.getByLabel(/^Password\b/).fill(password);
}

async function signIn(page: Page, mobile: string, password = process.env.TEST_FIXTURE_PASSWORD!) {
  await fillCredentials(page, mobile, password);
  await answerCaptcha(page);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function active(page: Page) {
  const nav = primaryNavigation(page);
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
}

async function completePin(page: Page, pin = process.env.TEST_FIXTURE_PIN!) {
  await page.getByLabel(/^Sign-in PIN\b/).fill(pin);
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await active(page);
}

// Every agent chooses OTP or PIN on each login; PIN is only offered when set and unlocked.
async function chooseOtp(page: Page) {
  const challenge = captureOtpChallenge(page, "/portal/auth/v1/2fa/otp");
  await page.getByRole("button", { name: "Send SMS OTP" }).click();
  return challenge;
}

async function signInWithPin(page: Page, mobile: string, pin = process.env.TEST_FIXTURE_PIN!) {
  await signIn(page, mobile);
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await completePin(page, pin);
}

async function accountAction(page: Page, name: string) {
  const menu = await openAccountMenu(page);
  await menu.getByRole("menuitem", { name, exact: true }).click();
}

async function securityAction(page: Page, name: string) {
  const menu = await openSecurityMenu(page);
  await menu.getByRole("menuitem", { name, exact: true }).click();
}

async function signOut(page: Page) {
  await accountAction(page, "Sign out");
  await expect(page).toHaveURL(/\/login$/);
}

function newFactor() {
  return ["135790", "246801", "864209"].find(
    (value) => value !== process.env.TEST_FIXTURE_TPIN && value !== process.env.TEST_FIXTURE_PIN,
  )!;
}

test("sign-in loads with empty, immediately editable fields", async ({ page }) => {
  await page.goto("/login");
  const mobile = page.getByLabel("Mobile number");
  const password = page.getByLabel(/^Password\b/);
  await expect(mobile).toBeVisible();
  const captcha = page.getByLabel("Captcha answer");
  await expect(page.locator("input")).toHaveCount(3);
  for (const input of [mobile, password, captcha]) {
    await expect(input).toHaveValue("");
    await expect(input).toHaveAttribute(
      "autocomplete",
      input === password ? "new-password" : "off",
    );
    await expect(input).toBeEditable();
  }
});

test("first login verifies by OTP, then sets a PIN and a TPIN", async ({ page }) => {
  // No PIN yet, so OTP is the only offered factor and is used directly.
  const challenge = captureOtpChallenge(page, "/portal/auth/v1/2fa/otp");
  await signIn(page, fixtures.firstLogin);
  await expect(page.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use sign-in PIN" })).toHaveCount(0);
  await page.getByLabel("OTP code").fill(await readOtp(await challenge));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Set sign-in PIN" })).toBeVisible();
  await page.getByLabel("New sign-in PIN", { exact: true }).fill(process.env.TEST_FIXTURE_PIN!);
  await page.getByLabel("Confirm sign-in PIN", { exact: true }).fill(process.env.TEST_FIXTURE_PIN!);
  await page.getByRole("button", { name: "Set sign-in PIN", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Set transaction PIN (TPIN)" })).toBeVisible();
  await page
    .getByLabel("New transaction PIN (TPIN)", { exact: true })
    .fill(process.env.TEST_FIXTURE_TPIN!);
  await page
    .getByLabel("Confirm transaction PIN (TPIN)", { exact: true })
    .fill(process.env.TEST_FIXTURE_TPIN!);
  await page.getByRole("button", { name: "Set transaction PIN (TPIN)", exact: true }).click();
  await active(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText(/Money transactions paused until/)).toHaveCount(0);
  await signOut(page);
  await expect(page.getByRole("status")).toContainText("signed out");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});

test("OTP login", async ({ page }) => {
  await signIn(page, fixtures.ready);
  await expect(page.getByRole("button", { name: "Use sign-in PIN" })).toBeVisible();
  const challenge = await chooseOtp(page);
  await expect(page.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  await page.getByLabel("OTP code").fill(await readOtp(challenge));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await active(page);
});

test("OTP resend waits for cooldown and issues a new challenge", async ({ page }) => {
  await signIn(page, fixtures.ready);
  const firstResponse = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/portal/auth/v1/2fa/otp" &&
      r.request().method() === "POST" &&
      r.ok(),
  );
  await page.getByRole("button", { name: "Send SMS OTP" }).click();
  const first = await (await firstResponse).json();
  const oldCode = await readOtp(first.id);
  expect(first.resendIn).toBeGreaterThan(0);
  expect(first.sendsLeft).toBeGreaterThan(0);
  await expect(page.getByRole("timer")).toContainText("Resend in ");
  const resend = page.getByRole("button", { name: /Resend OTP/ });
  await expect(resend).toBeEnabled({ timeout: 35_000 });
  const nextResponse = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/portal/auth/v1/2fa/otp" &&
      r.request().method() === "POST" &&
      r.ok(),
  );
  await resend.click();
  const next = await (await nextResponse).json();
  expect(next.id).not.toBe(first.id);
  expect(next.sendsLeft).toBe(first.sendsLeft - 1);
  const nextCode = await readOtp(next.id);
  const main = page.getByRole("main");
  const input = main.getByLabel("OTP code");
  const verify = main.getByRole("button", { name: "Verify", exact: true });
  // Two independent SMS codes can coincide. An obsolete challenge ID must always fail.
  if (oldCode === nextCode) {
    const expired = await page.request.post(`${apiUrl()}/portal/auth/v1/2fa/otp/verify`, {
      headers: geoHeaders({ Origin: new URL(page.url()).origin, "X-Requested-With": "portal" }),
      data: { id: first.id, code: oldCode },
    });
    expect(expired.status()).toBe(422);
    expect(await expired.json()).toMatchObject({ code: "OTP_EXPIRED" });
  } else {
    await input.fill(oldCode);
    await verify.click();
    await expect(input).toHaveAccessibleDescription(/The OTP is incorrect or has expired/);
  }
  await expect(main.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  await input.fill(nextCode);
  await verify.click();
  await active(page);
});

test("client OTP expiry explains why Enter cannot verify and allows resend", async ({ page }) => {
  await page.clock.install();
  await signIn(page, fixtures.ready);
  const first = await chooseOtp(page);
  const oldCode = await readOtp(first);
  const main = page.getByRole("main");
  const verify = main.getByRole("button", { name: "Verify", exact: true });
  await expect(verify).toBeEnabled();
  await page.clock.fastForward(301_000);
  await expect(main.getByText("This code has expired.", { exact: true })).toBeVisible();
  await expect(verify).toBeDisabled();
  const input = main.getByLabel("OTP code");
  await input.fill(oldCode);
  await input.press("Enter");
  await expect(input).toHaveAccessibleDescription(
    "This code has expired. Tap Resend OTP to get a new one.",
  );
  const resend = main.getByRole("button", { name: "Resend OTP" });
  await expect(resend).toBeEnabled();
  // The browser clock advances only the UI. The server cooldown still runs in real time.
  await page.waitForTimeout(31_000);
  const replacement = captureOtpChallenge(page, "/portal/auth/v1/2fa/otp");
  await resend.click();
  const next = await replacement;
  expect(next).not.toBe(first);
  await input.fill(await readOtp(next));
  await verify.click();
  await active(page);
});

test("server OTP expiry keeps verification open and the replacement works", async ({ page }) => {
  // Intentionally slow to exercise the deployed Redis expiry with real elapsed time.
  test.setTimeout(480_000);
  await page.clock.install();
  await signIn(page, fixtures.ready);
  const first = await chooseOtp(page);
  const oldCode = await readOtp(first);
  const main = page.getByRole("main");
  const verify = main.getByRole("button", { name: "Verify", exact: true });
  await expect(verify).toBeEnabled();
  await page.clock.setFixedTime(new Date());
  await page.waitForTimeout(305_000);
  const input = main.getByLabel("OTP code");
  await input.fill(oldCode);
  const rejection = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/portal/auth/v1/2fa/otp/verify" && r.status() === 422,
  );
  await verify.click();
  expect(await (await rejection).json()).toMatchObject({ code: "OTP_EXPIRED" });
  await expect(input).toHaveAccessibleDescription(
    "This verification has expired. Request a new OTP.",
  );
  await expect(main.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  const replacement = captureOtpChallenge(page, "/portal/auth/v1/2fa/otp");
  await main.getByRole("button", { name: "Resend OTP" }).click();
  const next = await replacement;
  expect(next).not.toBe(first);
  await input.fill(await readOtp(next));
  await verify.click();
  await active(page);
});

test("exhausting the OTP flow explains why sign-in must start again", async ({ page }) => {
  await signIn(page, fixtures.ready);
  let challenge = await chooseOtp(page);
  const main = page.getByRole("main");
  const verify = main.getByRole("button", { name: "Verify", exact: true });
  for (let send = 0; send < 2; send++) {
    const code = await readOtp(challenge);
    const wrong = code === "000000" ? "000001" : "000000";
    for (let attempt = 0; attempt < 3; attempt++) {
      const verification = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/portal/auth/v1/2fa/otp/verify",
      );
      await main.getByLabel("OTP code").fill(wrong);
      await verify.click();
      expect(await (await verification).json()).toMatchObject({
        code: send === 1 && attempt === 2 ? "OTP_LIMIT_REACHED" : "OTP_INVALID",
      });
    }
    if (send === 0) {
      await expect(verify).toBeDisabled();
      const resend = main.getByRole("button", { name: "Resend OTP" });
      await expect(resend).toBeEnabled({ timeout: 35_000 });
      const replacement = captureOtpChallenge(page, "/portal/auth/v1/2fa/otp");
      await resend.click();
      challenge = await replacement;
    }
  }
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("alertdialog", { name: "Request failed" })).toContainText(
    "You've reached the OTP limit. Start again later.",
  );
});

test("Forgot PIN is available only while verifying a PIN", async ({ page }) => {
  await signIn(page, fixtures.ready);
  const main = page.getByRole("main");
  const forgot = main.getByRole("link", { name: "Forgot sign-in PIN?" });
  await expect(main.getByRole("button", { name: "Use sign-in PIN" })).toBeVisible();
  await expect(forgot).toHaveCount(0);
  await chooseOtp(page);
  await expect(main.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  await expect(forgot).toHaveCount(0);
  await main.getByRole("button", { name: "Choose another method" }).click();
  await main.getByRole("button", { name: "Use sign-in PIN" }).click();
  await expect(forgot).toBeVisible();
});

test("sign-in refreshes an expiring captcha without clearing credentials", async ({ page }) => {
  await page.clock.install();
  const password = process.env.TEST_FIXTURE_PASSWORD!;
  await fillCredentials(page, fixtures.ready, password);
  const main = page.getByRole("main");
  const image = main.getByTestId("login-captcha-image");
  await expect(image).toBeVisible();
  const oldCaptchaId = await image.getAttribute("data-captcha-id");
  await answerCaptcha(page);
  const refreshed = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/portal/auth/v1/captcha" && r.ok(),
  );
  await page.clock.fastForward(301_000);
  await refreshed;
  await expect(main.getByLabel("Captcha answer")).toHaveValue("");
  await expect(main.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await expect(image).not.toHaveAttribute("data-captcha-id", oldCaptchaId!);
  await expect(main.getByLabel("Mobile number")).toHaveValue(fixtures.ready);
  await expect(main.getByLabel(/^Password\b/)).toHaveValue(password);
  await answerCaptcha(page);
  await main.getByRole("button", { name: "Sign in" }).click();
  await main.getByRole("button", { name: "Use sign-in PIN" }).click();
  await completePin(page);
});

test("PIN login", async ({ page }) => {
  await signInWithPin(page, fixtures.ready);
});

test("changes the PIN and signs in with the new PIN", async ({ page }) => {
  await signInWithPin(page, fixtures.ready);
  await securityAction(page, "Change PIN");
  await expect(page).toHaveURL(/\/profile\/pin$/);
  const next = newFactor();
  await page.getByLabel("Current PIN", { exact: true }).fill(process.env.TEST_FIXTURE_PIN!);
  await page.getByLabel("New PIN", { exact: true }).fill(next);
  await page.getByLabel("Confirm PIN", { exact: true }).fill(next);
  await page.getByRole("button", { name: "Change PIN", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Your PIN has been changed.");
  await signOut(page);
  await signInWithPin(page, fixtures.ready, next);
});

test("changes the TPIN and blocks money transactions during the cooldown", async ({ page }) => {
  await signInWithPin(page, fixtures.ready);
  await securityAction(page, "Change TPIN");
  await expect(page).toHaveURL(/\/profile\/tpin$/);
  const challenge = captureOtpChallenge(page, "/portal/auth/v1/tpin/change/otp");
  await page.getByRole("button", { name: "Send OTP", exact: true }).click();
  await page.getByLabel("OTP", { exact: true }).fill(await readOtp(await challenge));
  const next = newFactor();
  await page.getByLabel("New TPIN", { exact: true }).fill(next);
  await page.getByLabel("Confirm TPIN", { exact: true }).fill(next);
  await page.getByRole("button", { name: "Change TPIN", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Your TPIN has been changed.");
  await expect(page.getByRole("alert").filter({ hasText: "Money transactions" })).toContainText(
    /Money transactions are paused until .* IST/,
  );
  await page.getByRole("link", { name: "Go to dashboard" }).click();
  await active(page);
  await expect(page.getByRole("alert").filter({ hasText: "Money transactions" })).toContainText(
    /Money transactions paused until .* IST/,
  );

  const blocked = await page.evaluate(
    async ({ origin, tpin, geo }) => {
      const response = await fetch(new URL("/portal/transactions/v1/transactions", origin), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "portal",
          "Idempotency-Key": crypto.randomUUID(),
          "X-Geo": geo,
        },
        body: JSON.stringify({ service: "recharge", amount: 10_000, details: {}, tpin }),
      });
      const { code } = await response.json();
      return { status: response.status, code };
    },
    { origin: apiUrl(), tpin: next, geo: geoHeader() },
  );
  expect(blocked).toEqual({ status: 403, code: "MONEY_COOLDOWN" });
});

test("changes the password and signs in with the new password", async ({ page }) => {
  await signInWithPin(page, fixtures.ready);
  await securityAction(page, "Change password");
  await expect(page).toHaveURL(/\/profile\/password$/);
  const next = "Monsoon-Lantern-82";
  await page.getByLabel(/^Current password/).fill(process.env.TEST_FIXTURE_PASSWORD!);
  await page.getByLabel(/^New password/).fill(next);
  await page.getByLabel(/^Confirm password/).fill(next);
  await page.getByRole("button", { name: "Change password", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Your password has been changed.");
  await signOut(page);
  await signIn(page, fixtures.ready, next);
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await completePin(page);
});

test("a PIN-locked agent is only offered OTP and can still sign in", async ({ page }) => {
  const challenge = captureOtpChallenge(page, "/portal/auth/v1/2fa/otp");
  await signIn(page, fixtures.pinLocked);
  await expect(page.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use sign-in PIN" })).toHaveCount(0);
  await page.getByLabel("OTP code").fill(await readOtp(await challenge));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await active(page);
});

test("disabled agent is denied without revealing account status", async ({ page }) => {
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/portal/auth/v1/login" && r.request().method() === "POST",
  );
  await signIn(page, fixtures.disabled);
  const denied = await response;
  expect(denied.status()).toBe(401);
  expect((await denied.json()).code).toBe("INVALID_CREDENTIALS");
  await expect(
    page.getByRole("main").getByText("Check your sign-in details and try again.", { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("repeated failed logins are rate limited with Retry-After", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Mobile number").focus();
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  for (let attempt = 0; attempt < 15; attempt++) {
    await page.getByLabel(/^Password\b/).focus();
    await page.getByLabel(/^Password\b/).fill("wrong-fictional-password");
    await answerCaptcha(page);
    const response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/portal/auth/v1/login" && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Sign in" }).click();
    const result = await response;
    if (result.status() === 429) {
      const delay = Number(result.headers()["retry-after"]);
      expect(delay).toBeGreaterThan(0);
      const dialog = page.getByRole("alertdialog", { name: "Request failed" });
      await expect(dialog).toContainText(`Try again in ${delay} s`);
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(page.getByRole("button", { name: `Try again in ${delay} s` })).toBeDisabled();
      return;
    }
    expect(result.status()).toBe(401);
    await expect(
      page
        .getByRole("main")
        .getByText("Check your sign-in details and try again.", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  }
  throw new Error("Expected login rate limit after repeated failures");
});

test("a revoked session cannot reopen the dashboard", async ({ page }) => {
  await signInWithPin(page, fixtures.ready);
  await resetFixtures();
  // Any authenticated request now fails: the reset bumped the credential generation.
  const expired = page.waitForResponse((r) => new URL(r.url()).pathname === "/portal/auth/v1/me");
  await page.reload();
  expect((await expired).status()).toBe(401);
  await expect(page).toHaveURL(/\/login$/);
  // signInWithPin waits for the dashboard, so the new session works again.
  await signInWithPin(page, fixtures.ready);
});

async function recoveryOtp(page: Page, kind: "password" | "pin") {
  if (kind === "password") await answerCaptcha(page, true);
  const challenge = captureOtpChallenge(page, `/portal/auth/v1/recovery/${kind}`);
  await page.getByRole("button", { name: "Send OTP" }).click();
  await page
    .getByRole("textbox", { name: "OTP", exact: true })
    .fill(await readOtp(await challenge));
  await page.getByRole("button", { name: "Verify OTP" }).click();
}

test("password recovery resets credentials", async ({ page }) => {
  await page.goto("/recover/password");
  await page.getByLabel("Mobile number").focus();
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await recoveryOtp(page, "password");
  const next = "Harbor-Kite-63-Oak";
  await page.getByTestId("recovery-new-password-input").fill(next);
  // TPIN is the default secret; this fixture also has a web PIN, so use that path here.
  await page.getByTestId("recovery-secret-type").getByRole("button").click();
  await page.getByTestId("recovery-secret-pin").click();
  await page.getByTestId("recovery-secret-input").fill(process.env.TEST_FIXTURE_PIN!);
  await page.getByLabel(/PAN/).and(page.locator("input[type=password]")).fill(fixtureProofs.pan);
  await page.getByTestId("recovery-reset-submit").click();
  await expect(page.getByRole("status")).toContainText("password has been reset");
  await page.getByRole("link", { name: "Go to login" }).click();
  await signIn(page, fixtures.ready, next);
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await completePin(page);
});

test("PIN recovery resets credentials and revokes the session", async ({ page }) => {
  await signIn(page, fixtures.ready);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Use sign-in PIN" }).click();
  await main.getByRole("link", { name: "Forgot sign-in PIN?" }).click();
  await recoveryOtp(page, "pin");
  await page.getByRole("button", { name: /^Proof type/ }).click();
  await page.getByRole("option", { name: "Date of birth" }).click();
  await page
    .getByLabel(/Date of birth/)
    .and(page.locator("input[type=date]"))
    .fill(fixtureProofs.dob);
  const newPin = newFactor();
  await page.getByLabel("New sign-in PIN", { exact: true }).fill(newPin);
  await page.getByRole("button", { name: "Reset sign-in PIN" }).click();
  await expect(page.getByRole("status")).toContainText("PIN has been reset");
  await page.getByRole("link", { name: "Go to login" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signInWithPin(page, fixtures.ready, newPin);
});
