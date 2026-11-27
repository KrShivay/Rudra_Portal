import { expect, test } from "@playwright/test";
import { capture, login, main, next, openService } from "./wave3-helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await openService(page, "Card payments");
  await expect(main(page).getByRole("heading", { name: "Card payments" })).toBeVisible({
    timeout: 20_000,
  });
});
for (const [amount, outcome] of [
  ["500", "success"],
  ["501", "failed"],
]) {
  test(`card payment ${outcome}`, async ({ page }) => {
    if (outcome === "success") await capture(page, "pg", "entry");
    await main(page).getByLabel("First 6–8 digits of the card").fill("400000");
    await next(page).click();
    await main(page).getByLabel("Amount (₹)").fill(amount!);
    await main(page)
      .getByRole("button", { name: /^Settlement destination/ })
      .click();
    await page.getByRole("option", { name: "Agent wallet", exact: true }).click();
    await next(page).click();
    await expect(main(page).getByRole("heading", { name: "Review and confirm" })).toBeVisible();
    if (outcome === "success") await capture(page, "pg", "review");
    await main(page).getByLabel("TPIN").fill("135790");
    await main(page).getByRole("button", { name: "Open payment gateway" }).click();
    await expect(
      main(page).getByText(outcome === "success" ? "Payment successful" : "Payment declined"),
    ).toBeVisible({ timeout: 30000 });
    await capture(page, "pg", `result-${outcome}`);
    if (outcome === "success") {
      await main(page).getByRole("button", { name: "View receipt" }).click();
      await expect(page.getByRole("dialog", { name: "Card payments receipt" })).toBeVisible();
      await capture(page, "pg", "receipt");
      await page
        .getByRole("dialog", { name: "Card payments receipt" })
        .getByRole("button", { name: "Close" })
        .click();
      await main(page).getByRole("link", { name: "Back to payments" }).click();
      await expect(main(page).getByRole("tab", { name: "Today", selected: true })).toBeVisible();
      await expect(main(page).getByRole("table", { name: "Card payment reports" })).toBeVisible();
      await capture(page, "pg", "today");
    }
  });
}
