import { test, expect } from "@playwright/test";
test("loads the configured dashboard remote with the local home fixture", async ({ page }) => {
  let manifestRequested = false;
  page.on("request", (request) => {
    if (request.url().includes(":4201/mf-manifest.json")) manifestRequested = true;
  });
  await page.goto("/dashboard");
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Wallet balance", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  expect(manifestRequested).toBe(true);
  await page.getByRole("button", { name: /Account menu for / }).click();
  await page.getByTestId("shell-account-appearance-trigger").click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-rd-theme", "dark");
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Wallet balance", exact: true })).toBeVisible();
});
