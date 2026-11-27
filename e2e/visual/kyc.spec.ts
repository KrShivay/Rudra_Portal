import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { resetFixtures } from "../support/helpers";
import { kycOrigin, localSecrets } from "../support/local-deploy";
import { credential, type Credentials } from "../support/session";

test.skip(process.env.E2E_TARGET !== "local-deploy", "Requires the local KYC deployment");
test.use({ baseURL: kycOrigin(), ignoreHTTPSErrors: true });

const main = (page: Page) => page.getByRole("main");

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  await page.screenshot({
    path: join(__dirname, "__screens__", test.info().project.name, `kyc-${name}.png`),
    animations: "disabled",
    fullPage: true,
    mask: [
      page.getByText(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i),
      page.getByText(/^\d{1,2} [A-Za-z]{3} \d{4}(,? \d{1,2}:\d{2}.*)?$/),
      page.locator("time"),
      page.getByLabel(/^From/),
      page.getByLabel(/^To/),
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

async function signIn(page: Page, credentials: Credentials, email: string, heading: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Staff email" }).fill(email);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
}

// Core reviews sync one page per request: refresh until the sync notice is gone.
async function settle(page: Page) {
  const results = main(page)
    .getByRole("region", { name: /results$/ })
    .first();
  const notice = main(page).getByText(/More reviews are syncing/);
  for (let attempt = 0; attempt < 12; attempt++) {
    await expect(results).not.toHaveAttribute("aria-busy", "true");
    if (!(await notice.isVisible())) break;
    await main(page).getByRole("button", { name: "Refresh" }).click();
  }
  await expect(notice).toBeHidden();
  await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
}

test("KYC portal screens", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  await resetFixtures();
  const credentials = await localSecrets("fixtures.env.enc");

  await page.goto("/login");
  await expect(page.getByRole("textbox", { name: "Staff email" })).toBeVisible();
  await theme(page);
  await capture(page, "sign-in");

  const officer = await browser.newContext({
    baseURL: kycOrigin(),
    ignoreHTTPSErrors: true,
    viewport: info.project.use.viewport as { width: number; height: number },
    colorScheme: info.project.use.colorScheme,
  });
  let managerCasePath: string;
  try {
    const desk = await officer.newPage();
    await signIn(desk, credentials, "kyc_officer@backoffice.example", "My queue");
    await theme(desk);
    await settle(desk);
    await capture(desk, "officer-queue");
    await main(desk).getByRole("link", { name: "Review case" }).first().click();
    await expect(main(desk).getByRole("heading", { name: "Case review" })).toBeVisible();
    managerCasePath = new URL(desk.url()).pathname.replace(/^\/officer\//, "/manager/");
    await expect(main(desk).getByRole("status", { name: "Loading" })).toHaveCount(0);
    await capture(desk, "review");
  } finally {
    await officer.close();
  }

  await signIn(page, credentials, "kyc_manager@backoffice.example", "Dashboard");
  await settle(page);
  await capture(page, "manager-dashboard");
  await page.goto("/manager/report");
  await expect(main(page).getByRole("heading", { name: "Report", exact: true })).toBeVisible();
  await settle(page);
  await capture(page, "report");
  await page.goto(managerCasePath);
  await expect(main(page).getByRole("heading", { name: /^Case (review|details)$/ })).toBeVisible();
  await main(page).getByRole("button", { name: "Reassign" }).click();
  await expect(page.getByRole("dialog", { name: "Reassign case" })).toBeVisible();
  await capture(page, "reassign");
});
