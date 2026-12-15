import { expect, test, type Page } from "@playwright/test";
import { resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";

let fixtureEnv: Awaited<ReturnType<typeof localSecrets>>;

function credential(key: string) {
  const value = fixtureEnv[key];
  if (!value) throw new Error(`Missing fixture setting ${key}`);
  return value;
}

test.beforeEach(async () => {
  await resetFixtures();
  fixtureEnv = await localSecrets("fixtures.env.enc");
});

async function signIn(page: Page, email: string, expectedHeading?: RegExp | string) {
  await page.goto("/login");
  await page.getByLabel("Email").focus();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password\b/).focus();
  await page.getByLabel(/^Password\b/).fill(credential("ADMIN_FIXTURE_PASSWORD"));
  await page.getByRole("button", { name: "Sign in" }).click();
  if (expectedHeading) {
    await expect(page.getByRole("heading", { name: expectedHeading })).toBeVisible();
  }
}

async function openOnboardingConfig(page: Page) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Configuration" })
    .click();
  await page
    .getByRole("dialog", { name: "Configuration" })
    .getByRole("link", { name: "Onboarding config" })
    .click();
  await expect(page.getByRole("heading", { name: "Onboarding config" })).toBeVisible();
}

test("admin creates, edits, validates JSON, publishes, and rolls back onboarding config", async ({
  page,
}) => {
  await signIn(page, "admin@backoffice.example", "Users");
  await openOnboardingConfig(page);

  const table = page.getByRole("table", { name: "Onboarding config versions" });
  await expect(table).toBeVisible();

  const publishedRow = table.locator("tbody tr").filter({ hasText: "Published" }).first();
  const originalVersion = Number((await publishedRow.getByRole("rowheader").textContent())?.trim());
  expect(originalVersion).toBeGreaterThan(0);

  let publishedModified = false;
  try {
    // Create a draft from the published version.
    await publishedRow
      .getByRole("button", { name: `New draft from version ${originalVersion}` })
      .click();
    await expect(
      page.getByRole("heading", { name: /Onboarding config · Version \d+/ }),
    ).toBeVisible();
    const headingText = await page.getByRole("heading", { level: 1 }).textContent();
    const draftVersion = Number(headingText?.match(/Version (\d+)/)?.[1]);
    expect(draftVersion).toBeGreaterThan(originalVersion);

    // Disable the email step.
    const emailCheckbox = page.getByRole("checkbox", { name: "Email", exact: true });
    await expect(emailCheckbox).toBeChecked();
    await emailCheckbox.uncheck();
    await expect(emailCheckbox).not.toBeChecked();

    // Change personal.education EN label.
    await page.getByLabel("Section", { exact: true }).selectOption("personal");
    await page.getByLabel("Field", { exact: true }).selectOption("personal.education");
    await page.getByLabel("Label (EN)", { exact: true }).fill("Highest education (test)");

    // Add an option to personal.maritalStatus.
    await page.getByLabel("Field", { exact: true }).selectOption("personal.maritalStatus");
    await page.getByRole("button", { name: "Add option" }).click();
    const optionCodeInputs = page.getByLabel(/Option \d+ code/);
    const lastIndex = (await optionCodeInputs.count()) - 1;
    await page.getByLabel(`Option ${lastIndex + 1} code`).fill("test_status");
    await page.getByLabel(`Option ${lastIndex + 1} label (EN)`).fill("Test status");
    await page.getByLabel(`Option ${lastIndex + 1} label (HI)`).fill("परीक्षण स्थिति");

    // Check raw JSON tab shows a live error for an invalid edit, then fix it.
    await page.getByRole("tab", { name: "JSON" }).click();
    const jsonBox = page.getByLabel("Configuration JSON");
    const validJson = await jsonBox.inputValue();
    await jsonBox.fill("{ invalid json");
    await expect(page.getByText("Invalid JSON.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();

    await jsonBox.fill(validJson);
    await expect(page.getByText("Invalid JSON.")).toHaveCount(0);

    // Save draft and return to versions table.
    const versionsRefetched = page.waitForResponse(
      (res) => res.url().endsWith("/v1/onboarding-config") && res.request().method() === "GET",
    );
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.locator(".MuiAlert-message").getByText("Draft saved.")).toBeVisible();
    await versionsRefetched;
    await page.getByRole("button", { name: "Back to versions" }).click();
    await expect(table).toBeVisible();

    // Publish via the dialog and verify diff is visible.
    await page.getByRole("button", { name: `Publish version ${draftVersion}` }).click();
    const publishDialog = page.getByRole("dialog", { name: `Publish version ${draftVersion}?` });
    await expect(publishDialog).toBeVisible();
    const diffTable = publishDialog.getByRole("table", { name: "Configuration changes" });
    await expect(diffTable).toBeVisible();
    await expect(diffTable).toContainText("/fields/personal.education/label/en");
    await expect(diffTable).toContainText("Highest education (test)");
    await publishDialog.getByRole("button", { name: "Publish" }).click();
    publishedModified = true;

    const publishedDialog = page.getByRole("alertdialog");
    await expect(publishedDialog.getByText(`Version ${draftVersion} published.`)).toBeVisible();
    await publishedDialog.getByRole("button", { name: "Close" }).click();
    const newPublishedRow = table
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: String(draftVersion), exact: true }) });
    await expect(newPublishedRow).toContainText("Published");
    const oldRow = table
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: String(originalVersion), exact: true }) });
    await expect(oldRow).toContainText("Retired");

    // Roll back to the original version.
    await page.getByRole("button", { name: `Roll back to version ${originalVersion}` }).click();
    const rollbackDialog = page.getByRole("dialog", {
      name: `Roll back to version ${originalVersion}?`,
    });
    await expect(rollbackDialog).toBeVisible();
    await rollbackDialog.getByRole("button", { name: "Roll back" }).click();
    publishedModified = false;

    const restoredVersion = draftVersion + 1;
    const restoredDialog = page.getByRole("alertdialog");
    await expect(restoredDialog.getByText(`Version ${restoredVersion} published.`)).toBeVisible();
    await restoredDialog.getByRole("button", { name: "Close" }).click();
    const restoredRow = table
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: String(restoredVersion), exact: true }) });
    await expect(restoredRow).toContainText("Published");
    await expect(newPublishedRow).toContainText("Retired");
  } finally {
    if (publishedModified) {
      // Best-effort rollback if the test failed after publishing.
      await page.goto("/onboarding-config");
      const rollbackBtn = page.getByRole("button", {
        name: `Roll back to version ${originalVersion}`,
      });
      if ((await rollbackBtn.count()) > 0) {
        await rollbackBtn.click();
        await page
          .getByRole("dialog", { name: `Roll back to version ${originalVersion}?` })
          .getByRole("button", { name: "Roll back" })
          .click();
      }
    }
  }
});

test("manager sees onboarding config as read-only", async ({ page }) => {
  await signIn(page, "manager@backoffice.example", "Credit requests");
  await openOnboardingConfig(page);

  await expect(page.getByRole("button", { name: "New draft" })).toHaveCount(0);
  const table = page.getByRole("table", { name: "Onboarding config versions" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("button", { name: /New draft from version/ })).toHaveCount(0);
  await expect(table.getByRole("button", { name: /Publish version/ })).toHaveCount(0);
  await expect(table.getByRole("button", { name: /Roll back to version/ })).toHaveCount(0);

  await table
    .getByRole("button", { name: /Open version/ })
    .first()
    .click();
  await expect(page.getByRole("tab", { name: "JSON" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Preview" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Structured" })).toHaveCount(0);
  await expect(page.getByLabel("Configuration JSON")).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
});

test("kyc_officer cannot see onboarding config", async ({ page }) => {
  await signIn(page, "kyc_officer@backoffice.example");
  await page.waitForURL("**/kyc-account");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("button", { name: "Configuration" })).toHaveCount(0);

  await page.goto("/onboarding-config");
  await expect(page.getByRole("table", { name: "Onboarding config versions" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Onboarding config" })).toHaveCount(0);
});
