import { expect, test } from "@playwright/test";

// Wire two independent, authenticated browser states for the same test agent into the deployed harness.
test.fixme("revokes other sessions and then signs out the current device", async ({ page }) => {
  await page.goto("/profile/security");
  await expect(page.getByRole("table", { name: "Active sessions" }).getByRole("row")).toHaveCount(
    3,
  );
  await expect(page.getByRole("table", { name: "Recent sign-in activity" })).toBeVisible();
  const tpin = process.env.TEST_FIXTURE_TPIN!;
  await page.getByRole("button", { name: "Log out all other devices" }).click();
  await page.getByLabel("TPIN").fill(tpin);
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("table", { name: "Active sessions" }).getByRole("row")).toHaveCount(
    2,
  );
  await expect(page.getByText("Other devices signed out.")).toBeVisible();

  await page.getByRole("button", { name: "Log out everywhere" }).click();
  await page.getByLabel("TPIN").fill(tpin);
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
