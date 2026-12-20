import { expect, test } from "@playwright/test";
import { capture, login, main, openService } from "./wave3-helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await openService(page, "Card payments");
  await expect(main(page).getByRole("heading", { name: "Card payments" })).toBeVisible({
    timeout: 20_000,
  });
});
for (const [amount, outcome] of [
  ["1000", "success"],
  ["1001", "failed"],
]) {
  test(`card payment ${outcome}`, async ({ page }) => {
    await main(page).getByRole("tab", { name: "Settle Later" }).click();
    if (outcome === "success") await capture(page, "pg", "entry");
    await main(page).getByLabel("Payer mobile").fill("9876543210");
    await main(page).getByLabel("First six digits of the card").fill("400000");
    await main(page).getByLabel("Last four digits of the card").fill("1234");
    await main(page).getByTestId("pg-collect-category").fill("Trav");
    await page.getByRole("option", { name: "Travel" }).click();
    await main(page).getByLabel("Amount (₹)").fill(amount!);
    await main(page).getByRole("button", { name: "Get quote" }).click();
    await expect(main(page).getByText("Gateway fee (MDR)")).toBeVisible();
    if (outcome === "success") await capture(page, "pg", "review");
    await main(page).getByRole("button", { name: "Open payment gateway" }).click();
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpinDialog.getByLabel("TPIN", { exact: true }).fill("135790");
    await tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click();
    const resultDialog = page.getByRole("dialog", {
      name: outcome === "success" ? "Payment successful" : "Payment declined",
    });
    await expect(resultDialog).toBeVisible({ timeout: 30000 });
    await capture(page, "pg", `result-${outcome}`);
    if (outcome === "success") {
      await resultDialog.getByRole("button", { name: "View receipt" }).click();
      await expect(page.getByRole("dialog", { name: "Payment receipt" })).toBeVisible();
      await capture(page, "pg", "receipt");
      await page
        .getByRole("dialog", { name: "Payment receipt" })
        .getByRole("button", { name: "Close" })
        .click();
      await main(page).getByRole("link", { name: "Back to payments" }).click();
      await expect(main(page).getByRole("tab", { name: "Today", selected: true })).toBeVisible();
      await expect(
        main(page).getByRole(test.info().project.name.startsWith("mobile") ? "list" : "table", {
          name: "Card payment reports",
        }),
      ).toBeVisible();
      await capture(page, "pg", "today");
    }
  });
}
