import { expect, test } from "@playwright/test";
import { capture, login, main, next, openService } from "./wave3-helpers";

test.beforeEach(async ({ page }) => {
  await login(page, true);
  await openService(page, "Network transfers");
  await expect(main(page).getByRole("heading", { name: "Network transfers" })).toBeVisible({
    timeout: 20_000,
  });
});
for (const [amount, outcome] of [
  ["100", "success"],
  ["99.01", "failed"],
]) {
  test(`network ${outcome}`, async ({ page }) => {
    if (outcome === "success") await capture(page, "network", "entry");
    await main(page).getByRole("combobox", { name: "Network agent" }).click();
    await page.getByRole("option", { name: /Asha Fictional/ }).click();
    await next(page).click();
    await main(page).getByLabel("Amount (₹)").fill(amount!);
    await next(page).click();
    await expect(main(page).getByText("Total wallet debit")).toBeVisible();
    if (outcome === "success") await capture(page, "network", "review");
    await main(page).getByLabel("TPIN", { exact: true }).fill("135790");
    await main(page).getByRole("button", { name: "Confirm transfer" }).click();
    const result = page.getByRole("dialog", { name: "Credit to network", exact: true });
    await expect(result.getByRole("status")).toContainText(
      outcome === "success" ? "Success" : "Failed",
    );
    await capture(page, "network", `result-${outcome}`);
    if (outcome === "success") {
      await result.getByRole("button", { name: "Invoice" }).click();
      await expect(page.getByRole("dialog", { name: /receipt/i })).toBeVisible();
      await capture(page, "network", "receipt");
      await page
        .getByRole("dialog", { name: /receipt/i })
        .getByRole("button", { name: "Close" })
        .click();
      await expect(
        main(page).getByRole(test.info().project.name.startsWith("mobile-") ? "list" : "table"),
      ).toContainText("Asha Fictional");
      await capture(page, "network", "history");
    }
  });
}
