import { expect, test } from "@playwright/test";
import { capture, login, main, next, openService } from "./wave3-helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await openService(page, "Insurance & LIC");
  await expect(main(page).getByRole("heading", { name: "Insurance & LIC" })).toBeVisible({
    timeout: 20_000,
  });
});
for (const [number, outcome] of [
  ["12345607", "success"],
  ["12345601", "failed"],
]) {
  test(`LIC ${outcome}`, async ({ page }) => {
    if (outcome === "success") await capture(page, "insurance", "lic-entry");
    await main(page).getByLabel("Policy number").fill(number!);
    await main(page).getByLabel("Policyholder email").fill("holder@example.com");
    await main(page).getByLabel("Policyholder date of birth").fill("1985-04-12");
    await next(page).click();
    await expect(main(page).getByText("Simulated LIC customer")).toBeVisible();
    await next(page).click();
    await expect(main(page).getByText("Total wallet debit")).toBeVisible();
    if (outcome === "success") await capture(page, "insurance", "lic-review");
    await main(page).getByLabel("TPIN").fill("135790");
    await main(page).getByRole("button", { name: "Pay premium" }).click();
    const result = page.getByRole("dialog", { name: "LIC premium payment" });
    await expect(result.getByRole("status")).toContainText(
      outcome === "success" ? "Success" : "Failed",
    );
    if (outcome === "failed") await capture(page, "insurance", `lic-result-${outcome}`);
    if (outcome === "success") {
      await result.getByRole("button", { name: "Invoice" }).click();
      await expect(page.getByRole("dialog", { name: "LIC premium receipt" })).toBeVisible();
      await capture(page, "insurance", "lic-receipt");
    }
  });
}
test("renewals report and empty search", async ({ page }) => {
  await main(page).getByRole("tab", { name: "Renewals" }).click();
  await expect(main(page).getByRole("table", { name: "Insurance renewal report" })).toContainText(
    "Shop insurance",
  );
  await capture(page, "insurance", "renewals");
  await main(page).getByLabel("Search renewals").fill("zzz-no-such-policy");
  await main(page).getByRole("button", { name: "Search", exact: true }).click();
  await expect(main(page).getByText("No matching renewals")).toBeVisible();
  await capture(page, "insurance", "renewals-empty");
});
