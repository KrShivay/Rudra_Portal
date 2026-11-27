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
  for (const title of ["Terms of use", "Privacy policy", "Grievance officer"]) {
    await page.getByRole("link", { name: title, exact: true }).click();
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  }
});

test("an agent files a complaint and sees the support reply", async ({
  page,
  browser,
  credentials,
}) => {
  await resetFixtures();
  await page.goto("/support");
  await expect(page).toHaveURL(/\/login$/);
  await signInAgent(page, credentials, fixtures.ready);
  const footer = page.getByRole("navigation", { name: "Support and legal" });
  await footer.getByRole("link", { name: "Help & support" }).click();

  // Empty submit does not create a complaint.
  await page.getByRole("button", { name: "Submit complaint" }).click();
  await expect(page.getByRole("region", { name: "My complaints" })).toBeVisible();

  const subject = `Settlement question ${Date.now()}`;
  await page.getByRole("textbox", { name: "Subject" }).fill(subject);
  await page.getByRole("textbox", { name: "Description" }).fill("The bank credit has not arrived.");
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/v1/support/tickets") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Submit complaint" }).click();
  const response = await submitted;
  expect(response.status()).toBe(201);
  const { reference } = await response.json();
  await expect(page.getByText(/Complaint submitted/)).toContainText(reference);

  await page.reload();
  const tickets = page.getByRole("region", { name: "My complaints" });
  const entry = tickets.getByRole("listitem").filter({ hasText: subject });
  await expect(entry).toContainText(reference);
  await expect(entry.getByText("Open", { exact: true })).toBeVisible();

  // Back office replies and resolves it.
  const staff = await browser.newContext({ baseURL: adminOrigin(), ignoreHTTPSErrors: true });
  const admin = await staff.newPage();
  await signInStaff(admin, credentials, "support");
  await admin
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Complaints" })
    .click();
  await admin.getByRole("button", { name: `Open complaint ${subject}` }).click();
  const dialog = admin.getByRole("dialog", { name: "Complaint" });
  await expect(dialog.getByText("The bank credit has not arrived.")).toBeVisible();
  await dialog.getByLabel("Move to").selectOption({ label: "Resolved" });
  await dialog.getByLabel("Reply to agent").fill("Your settlement was credited on the next cycle.");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await staff.close();

  await page.reload();
  const answered = page
    .getByRole("region", { name: "My complaints" })
    .getByRole("listitem")
    .filter({ hasText: subject });
  await expect(answered.getByText("Resolved", { exact: true })).toBeVisible();
  await expect(answered).toContainText("Your settlement was credited on the next cycle.");
});
