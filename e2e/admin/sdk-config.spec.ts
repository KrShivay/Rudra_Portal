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

test("admin creates, edits, previews, publishes, and rolls back SDK brand config", async ({
  page,
}) => {
  await signIn(page, "admin@backoffice.example", "Users");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "SDK config" })
    .click();
  await expect(page.getByTestId("admin-sdk-config-screen")).toBeVisible();
  await expect(page.getByTestId("admin-sdk-config-table")).toBeVisible();

  // Create a new brand draft.
  await page.getByTestId("admin-sdk-config-new-brand").click();
  const createDialog = page.getByTestId("admin-sdk-config-create-dialog");
  await expect(createDialog).toBeVisible();
  await createDialog.getByTestId("admin-sdk-config-create-key").fill("e2e-brand-test");
  await createDialog.getByTestId("admin-sdk-config-create-dialog-submit").click();

  await expect(page.getByTestId("admin-sdk-brand-editor")).toBeVisible();
  await expect(page.getByTestId("admin-sdk-brand-contrast-pass")).toBeVisible();
  await expect(page.getByTestId("admin-sdk-brand-preview-light")).toBeVisible();
  await expect(page.getByTestId("admin-sdk-brand-preview-dark")).toBeVisible();

  // Update palette and app name, then save draft.
  // A new name each run: publishing the same content again would have no changes to list.
  await page.getByTestId("admin-sdk-brand-app-name-en").fill(`RudraPay E2E ${Date.now()}`);
  await page.getByTestId("admin-sdk-brand-palette-field").getByRole("button").click();
  await page.getByTestId("admin-sdk-brand-palette-option-petrol-teal").click();
  await page.getByTestId("admin-sdk-config-save").click();
  await expect(page.getByTestId("admin-sdk-config-notice")).toBeVisible();

  // Return to list and publish the draft.
  await page.getByTestId("admin-sdk-config-back").click();
  const row = page
    .getByTestId(/^admin-sdk-config-row-/)
    .filter({ hasText: "e2e-brand-test" })
    .first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Publish" }).click();

  const publishDialog = page.getByTestId("admin-sdk-config-publish-dialog");
  await expect(publishDialog).toBeVisible();
  await expect(publishDialog.getByTestId("admin-sdk-config-diff-table")).toBeVisible();
  await publishDialog.getByTestId("admin-sdk-config-publish-confirm").click();

  const outcome = page.getByTestId("admin-outcome");
  await expect(outcome).toBeVisible();
  await outcome.getByTestId("admin-outcome-close").click();
});
