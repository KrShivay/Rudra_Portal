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
  await page.getByTestId("admin-auth-email").focus();
  await page.getByTestId("admin-auth-email").fill(email);
  await page.getByTestId("admin-auth-password").focus();
  await page.getByTestId("admin-auth-password").fill(credential("ADMIN_FIXTURE_PASSWORD"));
  await page.getByTestId("admin-auth-submit").click();
  if (expectedHeading) {
    await expect(page.getByRole("heading", { name: expectedHeading })).toBeVisible();
  }
}

async function openOnboardingConfig(page: Page) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Onboarding config" })
    .click();
  await expect(page.getByRole("heading", { name: "Onboarding config" })).toBeVisible();
}

test("admin creates, edits, validates JSON, publishes, and rolls back onboarding config", async ({
  page,
}) => {
  await signIn(page, "admin@backoffice.example", "Users");
  await openOnboardingConfig(page);

  const table = page.getByTestId("admin-onboarding-config-table");
  await expect(table).toBeVisible();

  const publishedRow = table.locator("tbody tr").filter({ hasText: "Published" }).first();
  const originalVersion = Number((await publishedRow.getByRole("rowheader").textContent())?.trim());
  expect(originalVersion).toBeGreaterThan(0);

  let publishedModified = false;
  try {
    // Create a draft from the published version.
    await publishedRow.getByTestId(`admin-onboarding-new-draft-${originalVersion}`).click();
    await expect(
      page.getByRole("heading", { name: /Onboarding config · Version \d+/ }),
    ).toBeVisible();
    const headingText = await page.getByRole("heading", { level: 1 }).textContent();
    const draftVersion = Number(headingText?.match(/Version (\d+)/)?.[1]);
    expect(draftVersion).toBeGreaterThan(originalVersion);

    // Disable the email step.
    const emailCheckbox = page.getByTestId("admin-onboarding-step-email");
    await expect(emailCheckbox).toBeChecked();
    await emailCheckbox.uncheck();
    await expect(emailCheckbox).not.toBeChecked();

    // Change personal.education EN label.
    await page.getByTestId("admin-onboarding-field-section").selectOption("personal");
    await page.getByTestId("admin-onboarding-field-select").selectOption("personal.education");
    await page.getByTestId("admin-onboarding-field-label-en").fill("Highest education (test)");

    // Add an option to personal.maritalStatus.
    await page.getByTestId("admin-onboarding-field-select").selectOption("personal.maritalStatus");
    await page.getByTestId("admin-onboarding-add-option").click();
    const optionCodeInputs = page.getByTestId(/^admin-onboarding-option-code-/);
    const lastIndex = (await optionCodeInputs.count()) - 1;
    await page.getByTestId(`admin-onboarding-option-code-${lastIndex}`).fill("test_status");
    await page.getByTestId(`admin-onboarding-option-en-${lastIndex}`).fill("Test status");
    await page.getByTestId(`admin-onboarding-option-hi-${lastIndex}`).fill("परीक्षण स्थिति");

    // Check raw JSON tab shows a live error for an invalid edit, then fix it.
    await page.getByTestId("admin-onboarding-tab-json").click();
    const jsonBox = page.getByTestId("admin-onboarding-json-input");
    const validJson = await jsonBox.inputValue();
    await jsonBox.fill("{ invalid json");
    await expect(page.getByTestId("admin-onboarding-json-error")).toContainText("Invalid JSON.");
    await expect(page.getByTestId("admin-onboarding-save-draft")).toBeDisabled();

    await jsonBox.fill(validJson);
    await expect(page.getByTestId("admin-onboarding-json-error")).toHaveCount(0);

    // Save draft and return to versions table.
    const versionsRefetched = page.waitForResponse(
      (res) =>
        res.url().endsWith("/admin/onboarding-config/v1") && res.request().method() === "GET",
    );
    await page.getByTestId("admin-onboarding-save-draft").click();
    await expect(page.locator(".MuiAlert-message").getByText("Draft saved.")).toBeVisible();
    await versionsRefetched;
    await page.getByTestId("admin-onboarding-back").click();
    await expect(table).toBeVisible();

    // Publish via the dialog and verify diff is visible.
    await page.getByTestId(`admin-onboarding-publish-${draftVersion}`).click();
    const publishDialog = page.getByTestId("admin-onboarding-publish-dialog");
    await expect(publishDialog).toBeVisible();
    const diffTable = publishDialog.getByTestId("admin-onboarding-diff-table");
    await expect(diffTable).toBeVisible();
    await expect(diffTable).toContainText("/fields/personal.education/label/en");
    await expect(diffTable).toContainText("Highest education (test)");
    await publishDialog.getByTestId("admin-onboarding-publish-confirm").click();
    publishedModified = true;

    const publishedDialog = page.getByTestId("admin-outcome");
    await expect(publishedDialog.getByText(`Version ${draftVersion} published.`)).toBeVisible();
    await publishedDialog.getByTestId("admin-outcome-close").click();
    const newPublishedRow = table
      .getByTestId(/^admin-onboarding-config-table-row-/)
      .filter({ has: page.getByRole("rowheader", { name: String(draftVersion), exact: true }) });
    await expect(newPublishedRow).toContainText("Published");
    const oldRow = table
      .getByTestId(/^admin-onboarding-config-table-row-/)
      .filter({ has: page.getByRole("rowheader", { name: String(originalVersion), exact: true }) });
    await expect(oldRow).toContainText("Retired");

    // Roll back to the original version.
    await page.getByTestId(`admin-onboarding-rollback-${originalVersion}`).click();
    const rollbackDialog = page.getByTestId("admin-onboarding-rollback-dialog");
    await expect(rollbackDialog).toBeVisible();
    await rollbackDialog.getByTestId("admin-onboarding-rollback-dialog-submit").click();
    publishedModified = false;

    const restoredVersion = draftVersion + 1;
    const restoredDialog = page.getByTestId("admin-outcome");
    await expect(restoredDialog.getByText(`Version ${restoredVersion} published.`)).toBeVisible();
    await restoredDialog.getByTestId("admin-outcome-close").click();
    const restoredRow = table
      .getByTestId(/^admin-onboarding-config-table-row-/)
      .filter({ has: page.getByRole("rowheader", { name: String(restoredVersion), exact: true }) });
    await expect(restoredRow).toContainText("Published");
    await expect(newPublishedRow).toContainText("Retired");
  } finally {
    if (publishedModified) {
      // Best-effort rollback if the test failed after publishing.
      await page.goto("/onboarding-config");
      const rollbackBtn = page.getByTestId(`admin-onboarding-rollback-${originalVersion}`);
      if ((await rollbackBtn.count()) > 0) {
        await rollbackBtn.click();
        await page
          .getByTestId("admin-onboarding-rollback-dialog")
          .getByTestId("admin-onboarding-rollback-dialog-submit")
          .click();
      }
    }
  }
});

test("manager sees onboarding config as read-only", async ({ page }) => {
  await signIn(page, "manager@backoffice.example", "Credit requests");
  await openOnboardingConfig(page);

  await expect(page.getByTestId("admin-onboarding-new-draft")).toHaveCount(0);
  const table = page.getByTestId("admin-onboarding-config-table");
  await expect(table).toBeVisible();
  await expect(table.getByTestId(/^admin-onboarding-new-draft-/)).toHaveCount(0);
  await expect(table.getByTestId(/^admin-onboarding-publish-/)).toHaveCount(0);
  await expect(table.getByTestId(/^admin-onboarding-rollback-/)).toHaveCount(0);

  await table
    .getByTestId(/^admin-onboarding-open-/)
    .first()
    .click();
  await expect(page.getByTestId("admin-onboarding-tab-json")).toBeVisible();
  await expect(page.getByTestId("admin-onboarding-tab-preview")).toBeVisible();
  await expect(page.getByTestId("admin-onboarding-tab-structured")).toHaveCount(0);
  await expect(page.getByTestId("admin-onboarding-json-input")).toHaveAttribute("readonly", "");
  await expect(page.getByTestId("admin-onboarding-save-draft")).toHaveCount(0);
});

test("kyc_officer cannot see onboarding config", async ({ page }) => {
  await signIn(page, "kyc_officer@backoffice.example");
  await page.waitForURL("**/kyc-account");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("button", { name: "Configuration" })).toHaveCount(0);

  await page.goto("/onboarding-config");
  await expect(page.getByTestId("admin-onboarding-config-table")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Onboarding config" })).toHaveCount(0);
});
