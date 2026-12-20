import { expect, test } from "@playwright/test";
import { capture, login, main, next, openService } from "./wave3-helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await openService(page, "Cash collection");
  await expect(
    main(page).getByRole("heading", { name: "Cash collection", exact: true }),
  ).toBeVisible({ timeout: 20_000 });
});
for (const [reference, outcome] of [
  ["LN123407", "success"],
  ["LN123401", "failed"],
]) {
  test(`collection ${outcome}`, async ({ page }) => {
    if (outcome === "success") await capture(page, "cms", "entry");
    await main(page).getByRole("combobox", { name: "Biller" }).click();
    await page.getByRole("option", { name: "Example Finance", exact: true }).click();
    await main(page).getByLabel("Loan reference").fill(reference!);
    await main(page).getByLabel("Registered mobile").fill("9876543210");
    await next(page).click();
    await expect(main(page).getByText("Simulated CMS customer")).toBeVisible();
    await next(page).click();
    await expect(main(page).getByText("Total wallet debit")).toBeVisible();
    if (outcome === "success") await capture(page, "cms", "review");
    await main(page).getByLabel("TPIN", { exact: true }).fill("135790");
    await main(page).getByRole("button", { name: "Confirm collection" }).click();
    const result = page.getByRole("dialog", { name: "Cash collection payment" });
    await expect(result.getByRole("status")).toContainText(
      outcome === "success" ? "Success" : "Failed",
    );
    await capture(page, "cms", `result-${outcome}`);
    if (outcome === "success") {
      await result.getByRole("button", { name: "Invoice" }).click();
      await expect(page.getByRole("dialog", { name: "Payment receipt" })).toBeVisible();
      await capture(page, "cms", "receipt");
      await page
        .getByRole("dialog", { name: "Payment receipt" })
        .getByRole("button", { name: "Close" })
        .click();
      await main(page).getByRole("tab", { name: "Today", exact: true }).click();
      await expect(
        main(page).getByRole(test.info().project.name.startsWith("mobile") ? "list" : "table", {
          name: "Cash collection reports",
        }),
      ).toContainText(reference!);
      await capture(page, "cms", "today");
    }
  });
}
