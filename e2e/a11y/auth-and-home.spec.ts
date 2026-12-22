import { expect, test as base, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "../support/a11y";
import { fixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { credential, signInAgent, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

async function assertTheme(page: Page) {
  const dark = test.info().project.name.endsWith("-dark");
  if (dark) {
    await expect(page.locator("html")).toHaveAttribute("data-rd-dark", "");
  } else {
    await expect(page.locator("html")).not.toHaveAttribute("data-rd-dark", "");
  }
}

async function fillLoginCredentials(page: Page, credentials: Credentials) {
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "TEST_FIXTURE_PASSWORD"));
  const question = page.getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("login page", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByLabel("Mobile number")).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("password recovery", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("button", { name: "Send OTP" })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("PIN recovery", async ({ page, credentials }) => {
  await fillLoginCredentials(page, credentials);
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await page.getByRole("link", { name: "Forgot sign-in PIN?" }).click();
  await expect(page.getByRole("button", { name: "Send OTP" })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("OTP step", async ({ page, credentials }) => {
  await fillLoginCredentials(page, credentials);
  await page.getByRole("button", { name: "Send SMS OTP" }).click();
  await expect(page.getByRole("heading", { name: "Verify OTP" })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("home", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("reports with filters open", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();

  const mobile = test.info().project.name.startsWith("mobile-");
  if (mobile) {
    const filterButton = page.getByRole("main").getByRole("button", { name: "Filter" });
    if (await filterButton.isVisible()) {
      await filterButton.click();
    }
  }
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("reports invoice dialog", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
  if (test.info().project.name.startsWith("mobile-")) {
    const details = page.getByText("Details").first();
    await expect(details).toBeVisible();
    await details.click();
  }
  const invoiceButton = page.getByRole("button", { name: "Invoice" }).first();
  await expect(invoiceButton).toBeVisible();
  await invoiceButton.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("profile", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Profile", exact: true })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("profile security", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await page.goto("/profile/security");
  await expect(page.getByRole("table", { name: "Active sessions" })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});
