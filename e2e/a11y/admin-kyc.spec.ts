import { expect, test as base, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "../support/a11y";
import { apiUrl, baseUrl, fixtures } from "../support/helpers";
import { adminOrigin, kycOrigin, localSecrets } from "../support/local-deploy";
import {
  agentId,
  credential,
  signInAgent,
  signInStaff,
  simPost,
  type Credentials,
} from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

async function applyTheme(page: Page) {
  if (test.info().project.name.endsWith("-dark")) {
    const themeBtn = page.getByRole("button", { name: /^Theme: / });
    if (await themeBtn.isVisible()) {
      await themeBtn.click();
      await page.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
      await expect(page.getByRole("button", { name: "Theme: Dark" })).toBeVisible();
    }
    await expect(page.locator("html")).toHaveAttribute("data-rd-dark", "");
  }
}

test.describe("admin web", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1440) < 1024, "Admin web runs at desktop width");
  test.use({ baseURL: adminOrigin(), ignoreHTTPSErrors: true });

  test("login", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByLabel("Email")).toBeVisible();
    await applyTheme(page);
    await expectNoA11yViolations(page);
  });

  test("credit requests", async ({ page, credentials }) => {
    await signInStaff(page, credentials, "manager");
    await applyTheme(page);
    await expect(page.getByRole("heading", { name: "Credit requests", exact: true })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("agents", async ({ page, credentials }) => {
    await signInStaff(page, credentials, "manager");
    await applyTheme(page);
    await page.goto("/agents");
    await expect(page.getByRole("heading", { name: "Agents", exact: true })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("KYC record", async ({ page, browser, credentials }) => {
    const agentContext = await browser.newContext({ baseURL: baseUrl(), ignoreHTTPSErrors: true });
    try {
      const agent = await agentContext.newPage();
      await signInAgent(agent, credentials, fixtures.ready);
      await simPost("/_sim/kyc/state", {
        agentIds: [await agentId(agent, apiUrl())],
        state: "verified",
      });
    } finally {
      await agentContext.close();
    }

    await signInStaff(page, credentials, "manager");
    await applyTheme(page);
    await page.goto("/agents");
    await page.getByLabel("Mobile or PAN").fill(fixtures.ready);
    await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
    await page.locator("main a[href^='/agents/']").first().click();
    await expect(page.locator("dd").getByText(fixtures.ready, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "KYC record", exact: true }).click();
    await expect(page.getByText("Personal details")).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("kyc web", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1440) < 1024, "KYC web runs at desktop width");
  test.use({ baseURL: kycOrigin(), ignoreHTTPSErrors: true });

  test("login", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("textbox", { name: "Staff email" })).toBeVisible();
    await applyTheme(page);
    await expectNoA11yViolations(page);
  });

  test("queue", async ({ page, credentials }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "Staff email" }).fill("kyc_officer@backoffice.example");
    await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "My queue", exact: true })).toBeVisible();
    await applyTheme(page);
    await expectNoA11yViolations(page);
  });

  test("case view", async ({ page, credentials }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "Staff email" }).fill("kyc_officer@backoffice.example");
    await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "My queue", exact: true })).toBeVisible();
    await applyTheme(page);
    const reviewLink = page.getByRole("main").getByRole("link", { name: "Review case" }).first();
    await expect(reviewLink).toBeVisible();
    await reviewLink.click();
    await expect(
      page.getByRole("main").getByRole("heading", { name: "Case review" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  });
});
