import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { apiUrl, baseUrl, fixtures, resetFixtures } from "../support/helpers";
import { adminOrigin, localSecrets } from "../support/local-deploy";
import { agentId, signInAgent, signInStaff, simPost } from "../support/session";

test.skip(process.env.E2E_TARGET !== "local-deploy", "Requires the local admin deployment");
test.use({ baseURL: adminOrigin(), ignoreHTTPSErrors: true });

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  await page.screenshot({
    path: join(__dirname, "__screens__", test.info().project.name, `admin-${name}.png`),
    animations: "disabled",
    fullPage: true,
    mask: [
      page.getByText(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i),
      page.getByText(/^\d{1,2} [A-Za-z]{3} \d{4}(,? \d{1,2}:\d{2}.*)?$/),
      page.locator("time"),
      page.getByLabel("From (IST)"),
      page.getByLabel("To (IST)"),
    ],
  });
}

async function theme(page: Page) {
  if (test.info().project.name.endsWith("-dark")) {
    await page.getByRole("button", { name: /^Theme: / }).click();
    await page.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
    await expect(page.getByRole("button", { name: "Theme: Dark" })).toBeVisible();
  }
}

test("back-office screens", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  await resetFixtures();
  const credentials = await localSecrets("fixtures.env.enc");
  const mobile = info.project.name.startsWith("mobile-");

  await page.goto("/login");
  await expect(page.getByLabel("Email")).toBeVisible();
  await theme(page);
  await capture(page, "login");
  await signInStaff(page, credentials, "manager");
  await capture(page, "frame");
  if (mobile) {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    await capture(page, "navigation");
    await page.keyboard.press("Escape");
    await page.goto("/agents");
    await expect(page.getByRole("heading", { name: "Agents", exact: true })).toBeVisible();
    await capture(page, "agents");
    for (const [path, heading] of [
      ["/support", "Complaints"],
      ["/iibf", "IIBF certificates"],
      ["/banners", "Banners"],
      ["/notices", "Notices"],
      ["/downloads", "Downloads"],
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
    }
    const adminContext = await browser.newContext({
      baseURL: adminOrigin(),
      ignoreHTTPSErrors: true,
      viewport: info.project.use.viewport as { width: number; height: number },
    });
    try {
      const admin = await adminContext.newPage();
      await signInStaff(admin, credentials, "admin");
      await expect
        .poll(() => admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
      await admin.goto("/credit/accounts");
      await expect(admin.getByRole("heading", { name: "Bank accounts" })).toBeVisible();
      await expect
        .poll(() => admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
    } finally {
      await adminContext.close();
    }
    return;
  }

  for (const [path, heading, name] of [
    ["/credit/requests", "Credit requests", "credit-requests"],
    ["/agents", "Agents", "agents"],
    ["/support", "Complaints", "complaints"],
    ["/iibf", "IIBF certificates", "iibf"],
    ["/banners", "Banners", "banners"],
    ["/notices", "Notices", "notices"],
    ["/downloads", "Downloads", "downloads"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
    await capture(page, name);
  }

  // Seed a simulator KYC record for the fixture agent, as in the deployed KYC suite.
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
  await page.goto("/agents");
  await page.getByLabel("Mobile or PAN").fill(fixtures.ready);
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  await page.locator("main a[href^='/agents/']").click();
  await expect(page.locator("dd").getByText(fixtures.ready, { exact: true })).toBeVisible();
  await capture(page, "agent-detail");
  await page.getByRole("button", { name: "KYC record", exact: true }).click();
  await expect(page.getByText("Personal details")).toBeVisible();
  await capture(page, "kyc-record");

  const adminContext = await browser.newContext({
    baseURL: adminOrigin(),
    ignoreHTTPSErrors: true,
    viewport: info.project.use.viewport as { width: number; height: number },
  });
  try {
    const admin = await adminContext.newPage();
    await signInStaff(admin, credentials, "admin");
    await theme(admin);
    await capture(admin, "users");
    await admin.goto("/credit/accounts");
    await expect(admin.getByRole("heading", { name: "Bank accounts" })).toBeVisible();
    await expect(admin.getByText("Fictional Bank").first()).toBeVisible();
    await capture(admin, "bank-accounts");
    await admin.goto("/onboarding-config");
    const versionsTable = admin.getByRole("table", { name: "Onboarding config versions" });
    await expect(versionsTable).toBeVisible();
    await versionsTable
      .getByRole("button", { name: /^New draft from version / })
      .first()
      .click();
    await expect(
      admin.getByRole("heading", { name: /Onboarding config · Version \d+/ }),
    ).toBeVisible();
    await expect(admin.getByRole("tab", { name: "Structured" })).toBeVisible();
    await capture(admin, "onboarding-config");
  } finally {
    await adminContext.close();
  }

  const supportContext = await browser.newContext({
    baseURL: adminOrigin(),
    ignoreHTTPSErrors: true,
    viewport: info.project.use.viewport as { width: number; height: number },
  });
  try {
    const support = await supportContext.newPage();
    await signInStaff(support, credentials, "support");
    await theme(support);
    await support.goto("/agents");
    await support.getByLabel("Mobile or PAN").fill(fixtures.pinLocked);
    await support.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
    await support.locator("main a[href^='/agents/']").click();
    await expect(support.getByRole("button", { name: "Reset PIN", exact: true })).toBeVisible();
    await capture(support, "support-unlock-resets");
  } finally {
    await supportContext.close();
  }
});
