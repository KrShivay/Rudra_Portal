import { expect, test as base } from "@playwright/test";
import { fixtures, resetFixtures } from "./helpers";
import { adminOrigin, localSecrets } from "./local-deploy";
import { signInAgent, signInStaff, type Credentials } from "./session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

test("legal pages are public", async ({ page }) => {
  await page.goto("/login");
  for (const [id, title] of [
    ["support-footer-legal-terms", "Terms of use"],
    ["support-footer-legal-privacy", "Privacy policy"],
    ["support-footer-legal-grievance", "Grievance officer"],
  ] as const) {
    await page.getByTestId(id).click();
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  }
});

test("an agent files a complaint and exchanges remarks with support", async ({
  page,
  browser,
  credentials,
}) => {
  await resetFixtures();
  await page.goto("/support");
  await expect(page).toHaveURL(/\/login$/);
  await signInAgent(page, credentials, fixtures.ready);
  await page.getByTestId("support-footer-support").click();

  // Empty submit does not create a complaint.
  await page.getByTestId("support-ticket-submit").click();
  await expect(page.getByTestId("support-page")).toBeVisible();

  const subject = `Settlement question ${Date.now()}`;
  await page.getByTestId("support-subject-input").fill(subject);
  await page.getByTestId("support-description-input").fill("The bank credit has not arrived.");
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/portal/support/v1/tickets") &&
      response.request().method() === "POST",
  );
  await page.getByTestId("support-ticket-submit").click();
  const response = await submitted;
  expect(response.status()).toBe(201);
  const { reference } = await response.json();
  await expect(page.getByTestId("support-ticket-created")).toContainText(reference);

  await page.reload();
  const entry = page.getByTestId(`support-ticket-row-${reference}`);
  await expect(entry).toContainText(reference);
  await expect(entry.getByText("Open", { exact: true })).toBeVisible();

  await entry.getByTestId(`support-ticket-view-${reference}`).click();
  await entry.getByTestId("support-remark-input").fill("I checked the account again.");
  await entry.getByTestId("support-remark-submit").click();
  await expect(entry.getByTestId("support-remarks-thread")).toContainText(
    "I checked the account again.",
  );

  // Back office adds a remark and resolves it.
  const staff = await browser.newContext({ baseURL: adminOrigin(), ignoreHTTPSErrors: true });
  const admin = await staff.newPage();
  await signInStaff(admin, credentials, "support");
  await admin
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Complaints" })
    .click();
  await admin.getByTestId(`complaints-open-${reference}`).click();
  const dialog = admin.getByRole("dialog", { name: "Complaint" });
  await expect(dialog.getByText("The bank credit has not arrived.")).toBeVisible();
  await dialog.getByTestId("complaints-status-select").selectOption("resolved");
  await dialog
    .getByTestId("complaints-remark-input")
    .fill("Your settlement was credited on the next cycle.");
  await dialog.getByTestId("complaints-detail-save").click();
  await expect(dialog).toBeHidden();
  await staff.close();

  await page.reload();
  const answered = page.getByTestId(`support-ticket-row-${reference}`);
  await expect(answered.getByText("Resolved", { exact: true })).toBeVisible();
  await answered.getByTestId(`support-ticket-view-${reference}`).click();
  await expect(answered.getByTestId("support-remarks-thread")).toContainText(
    "Your settlement was credited on the next cycle.",
  );
  await expect(answered.getByTestId("support-remark-input")).toHaveCount(0);
});
