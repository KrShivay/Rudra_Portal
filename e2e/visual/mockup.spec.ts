import { expect, test, type Locator, type Page } from "@playwright/test";
import { join } from "node:path";
import {
  openAccountMenu,
  openSecurityMenu,
  openServicesMenu,
  primaryNavigation,
} from "../support/navigation";

async function signIn(
  page: Page,
  scenario = "success",
  homeScenario = "success",
  statementScenario = "success",
) {
  await page.goto(
    `/login?apiMockScenario=${scenario}&homeMockScenario=${homeScenario}&statementMockScenario=${statementScenario}`,
  );
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function openHome(page: Page, scenario?: string) {
  await signIn(page, "success", scenario);
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
}

function recentTransactions(page: Page) {
  return page
    .getByRole("table", { name: "Recent transactions", exact: true })
    .or(page.getByRole("list", { name: "Recent transactions", exact: true }));
}

function supportMask(page: Page) {
  return [
    page.getByText(/^\d{2} [A-Za-z]{3} \d{4}, \d{2}:\d{2}:\d{2} IST$/),
    page.getByText(/^Ref /),
  ];
}

async function capture(page: Page, screen: string, fullPage = false, mask?: Locator[]) {
  const project = test.info().project.name;
  const scheme = project.endsWith("-dark") ? "dark" : "light";
  await expect(page.locator("html")).toHaveAttribute("data-rd-theme", scheme);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `${screen}.png`),
    animations: "disabled",
    fullPage,
    ...(mask ? { mask } : {}),
  });
}

test("login", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("login-captcha-image")).toBeVisible();
  await capture(page, "login");
});

test("OTP entry", async ({ page }) => {
  await signIn(page, "pending-otp");
  await expect(page.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify", exact: true })).toBeEnabled();
  await expect(page.getByRole("timer")).toContainText("Resend in ");
  await capture(page, "otp-entry");
});

test("login error", async ({ page }) => {
  await page.goto("/login?apiMockScenario=server-error");
  const errorDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(errorDialog).toBeVisible();
  await capture(page, "api-error-signed-out", false, supportMask(page));
});

test("dashboard home", async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole("heading", { name: "Wallet balance", exact: true })).toBeVisible();
  const mobile = test.info().project.name.startsWith("mobile-");
  await expect(recentTransactions(page).getByRole(mobile ? "listitem" : "row")).toHaveCount(
    mobile ? 5 : 6,
  );
  await expect(page.getByRole("img", { name: /^Volume, last 7 days/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Service mix, last 7 days" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Settlement/ })).toBeEnabled();
  // The main button on the dark wallet band stays light in both themes.
  await expect(page.getByTestId(mobile ? "home-add-money" : "home-new-transaction")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await capture(page, "home", true);
  if (mobile) {
    const services = page.getByRole("region", { name: "Start a transaction" });
    await expect(services.getByRole("button")).toHaveCount(8);
    await services.getByRole("button", { name: "All services" }).click();
    await expect(page.getByRole("dialog", { name: "Services" })).toBeVisible();
  }
});

test("dashboard loading", async ({ page }) => {
  await openHome(page, "loading");
  const balanceStatus = page
    .getByRole("region", { name: "Wallet balance", exact: true })
    .getByRole("status", { name: "Loading balance" });
  await expect(balanceStatus).toHaveAccessibleName("Loading balance");
  await expect(balanceStatus.locator('[aria-hidden="true"]')).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading services" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading recent transactions" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading notices" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Volume, last 7 days/ })).toBeVisible();
  await capture(page, "home-loading", true);
});

test("dashboard empty", async ({ page }) => {
  await openHome(page, "empty");
  await expect(page.getByText("No recent transactions")).toBeVisible();
  await capture(page, "home-empty", true);
});

test("dashboard error", async ({ page }) => {
  await openHome(page, "server-error");
  const errorDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(errorDialog).toBeVisible();
  await capture(page, "api-error-signed-in", false, supportMask(page));
  await errorDialog.getByRole("button", { name: "Close" }).click();
  await expect(errorDialog).toBeHidden();
  await expect(page.getByRole("main").getByText("Dashboard unavailable")).toBeVisible();
  await capture(page, "home-error", true);
  await page
    .getByRole("region", { name: "Start a transaction", exact: true })
    .getByRole("button", { name: "Retry" })
    .click();
  await expect(recentTransactions(page)).toBeVisible();
});

test("profile menu", async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole("heading", { name: "Wallet balance", exact: true })).toBeVisible();
  const account = page
    .getByRole("navigation", { name: "Bottom navigation" })
    .getByRole("button", { name: "Account" });
  if (await account.isVisible()) {
    await account.click();
    await expect(page.getByRole("menuitem", { name: "Statement" })).toBeVisible();
  } else {
    await expect(
      primaryNavigation(page).getByRole("link", { name: "Statement", exact: true }),
    ).toBeVisible();
    await openAccountMenu(page);
  }
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeInViewport();
  await capture(page, "profile-menu");
});

test("profile", async ({ page }) => {
  await openHome(page);
  await openAccountMenu(page);
  await page.getByTestId("shell-account-profile").click();
  await expect(page.getByRole("heading", { name: "Fictional Agent" })).toBeVisible();
  await expect(page.getByText("••••••0001")).toBeVisible();
  await capture(page, "profile");
});

test("statement data", async ({ page }) => {
  await openHome(page);
  await page.getByRole("link", { name: "Review transactions" }).click();
  await expect(page.getByRole("heading", { name: "Statement", exact: true })).toBeVisible();
  const entries = page
    .getByRole("table", { name: "Statement entries" })
    .or(page.getByRole("list", { name: "Statement entries" }));
  await expect(entries.getByText("Wallet top-up")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more" })).toBeEnabled();
  await capture(page, "statement", true);
});

test("statement empty", async ({ page }) => {
  await signIn(page, "success", "success", "empty");
  await page.getByRole("link", { name: "Review transactions" }).click();
  await expect(page.getByText("No entries in this period")).toBeVisible();
  await capture(page, "statement-empty", true);
});

test("change TPIN step 2", async ({ page }) => {
  await openHome(page);
  await openSecurityMenu(page);
  await page.getByRole("menuitem", { name: "Change TPIN" }).click();
  await page.getByRole("button", { name: "Send OTP", exact: true }).click();
  await expect(page.getByLabel("OTP", { exact: true })).toBeFocused();
  await expect(page.getByRole("timer")).toContainText("Resend in ");
  await capture(page, "change-tpin-step-2");
});

const passwordFields: [string, string | RegExp, string][] = [
  ["Change PIN", "Current PIN", "change-pin"],
  ["Change password", /^Current password\b/, "change-password"],
];
for (const [name, field, screen] of passwordFields) {
  test(screen, async ({ page }) => {
    await openHome(page);
    await openSecurityMenu(page);
    await page.getByRole("menuitem", { name }).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.getByLabel(field, { exact: true })).toBeVisible();
    await capture(page, screen, true);
  });
}

test("home money cooldown", async ({ page }, info) => {
  await openHome(page, "cooldown");
  await expect(page.getByRole("alert")).toContainText(/Money transactions paused until .* IST/);
  const recharge = page.getByRole("button", { name: /^Recharge/ }).first();
  await expect(recharge).toBeDisabled();
  await expect(recharge).toHaveAccessibleDescription(
    info.project.name.startsWith("mobile-")
      ? "Paused. Wait until the pause ends."
      : "Temporarily unavailable. Wait until the pause ends.",
  );
  await expect(recentTransactions(page)).toBeVisible();
  await expect(page.getByRole("img", { name: /^Volume, last 7 days/ })).toBeVisible();
  await capture(page, "home-cooldown", true);
});

test("desktop top bar and Services menu", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("desktop-"));
  await openHome(page);
  await page.setViewportSize({ width: 1024, height: page.viewportSize()!.height });
  const nav = primaryNavigation(page);
  const trigger = nav.getByRole("button", { name: "Services" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Statement" })).toBeVisible();
  await capture(page, "desktop-top-bar");
  const menu = await openServicesMenu(page);
  await expect(
    menu.getByRole("group", { name: "Bills and recharge" }).getByRole("menuitem", {
      name: "Recharge",
      exact: true,
    }),
  ).toBeVisible();
  await capture(page, "desktop-services-menu");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  for (const key of ["Enter", "Space", "ArrowDown"]) {
    await trigger.press(key);
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test("mobile bottom navigation and services sheet", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("mobile-"));
  await openHome(page);
  const nav = page.getByRole("navigation", { name: "Bottom navigation" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Reports" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Search" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Account" })).toBeVisible();
  await capture(page, "mobile-bottom-navigation");
  await nav.getByRole("button", { name: "Services" }).click();
  const sheet = page.getByRole("dialog", { name: "Services" });
  await expect(sheet.getByRole("menuitem", { name: "Recharge", exact: true })).toBeVisible();
  await capture(page, "mobile-services-sheet");
  await sheet.getByRole("menuitem").first().press("Escape");
  await expect(sheet).toBeHidden();
});

test("PIN entry", async ({ page }) => {
  await signIn(page, "pending-pin");
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await expect(page.getByLabel("Sign-in PIN", { exact: true })).toHaveAttribute("type", "password");
  await capture(page, "pin-entry");
});

async function enterRecoveryProof(page: Page) {
  await page.getByRole("button", { name: "Send OTP", exact: true }).click();
  await page.getByRole("textbox", { name: "OTP", exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify OTP" }).click();
}

test("forgot password step 3", async ({ page }) => {
  await page.goto("/recover/password");
  await page.getByLabel("Mobile number").fill("9999000001");
  await expect(page.getByTestId("recovery-captcha-image")).toBeVisible();
  await page.getByRole("textbox", { name: /^Security answer/ }).fill("12345");
  await enterRecoveryProof(page);
  await expect(page.getByRole("textbox", { name: "Transaction PIN (TPIN)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset password" })).toBeVisible();
  await capture(page, "forgot-password-step-3");
});

test("forgot PIN step 3", async ({ page }) => {
  await signIn(page, "pending-pin");
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await page.getByRole("link", { name: "Forgot sign-in PIN?" }).click();
  await enterRecoveryProof(page);
  await expect(page.getByLabel("New sign-in PIN", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset sign-in PIN" })).toBeVisible();
  await capture(page, "forgot-pin-step-3");
});

test("setup PIN step", async ({ page }) => {
  await signIn(page, "first-login");
  await expect(page.getByRole("heading", { name: "Set sign-in PIN" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Progress" })).toBeVisible();
  await expect(page.getByLabel("Confirm sign-in PIN", { exact: true })).toBeVisible();
  await capture(page, "setup-pin");
});

test("page not found", async ({ page }) => {
  await openHome(page);
  await page.evaluate(() => {
    window.history.pushState(null, "", "/missing");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await capture(page, "404");
});

test("remote unavailable", async ({ page }) => {
  await page.route("**/config.json", async (route) => {
    const response = await route.fetch();
    const config = await response.json();
    config.remotes.dashboard = new URL("/missing-mf-manifest.json", response.url()).href;
    await route.fulfill({ response, json: config });
  });
  await page.route("**/missing-mf-manifest.json", (route) => route.fulfill({ status: 503 }));
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Load wallet", exact: true })).toBeVisible();
  await page.evaluate(() => {
    window.history.pushState(null, "", "/dashboard");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("heading", { name: "This page could not load" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to home" })).toBeVisible();
  await capture(page, "remote-unavailable");
});
