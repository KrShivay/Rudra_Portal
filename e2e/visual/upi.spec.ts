import { expect, test } from "@playwright/test";
import { capture, login, main, openService } from "./wave3-helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await openService(page, "UPI cash withdrawal");
  await expect(main(page).getByRole("heading", { name: "UPI cash withdrawal" })).toBeVisible({
    timeout: 20_000,
  });
});
for (const [mobile, outcome] of [
  ["9876543210", "success"],
  ["9876543201", "failed"],
]) {
  test(`UPI ${outcome}`, async ({ page }) => {
    if (outcome === "success") await capture(page, "upi", "entry");
    await main(page).getByLabel("Customer mobile number").fill(mobile!);
    await main(page).getByLabel("Amount (₹)").fill("500");
    await main(page).getByRole("button", { name: "Review", exact: true }).click();
    await expect(main(page).getByRole("heading", { name: "Review withdrawal" })).toBeVisible();
    if (outcome === "success") await capture(page, "upi", "review");
    await main(page)
      .getByLabel(/^The customer agrees to withdraw/)
      .check();
    await main(page).getByRole("button", { name: "Generate QR" }).click();
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpinDialog.getByLabel("TPIN", { exact: true }).fill("135790");
    await tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(main(page).getByText("Waiting for payment").first()).toBeVisible();
    if (outcome === "success") await capture(page, "upi", "pending");
    await expect(
      main(page).getByText(
        outcome === "success" ? /Payment received. Give/ : "Payment failed. Do not give cash.",
      ),
    ).toBeVisible({ timeout: 30000 });
    if (outcome === "failed") await capture(page, "upi", `result-${outcome}`);
    if (outcome === "success") {
      await main(page).getByRole("button", { name: "View receipt" }).click();
      await expect(page.getByRole("dialog", { name: "Payment receipt" })).toBeVisible();
      await capture(page, "upi", "receipt");
      await page
        .getByRole("dialog", { name: "Payment receipt" })
        .getByRole("button", { name: "Close" })
        .click();
      await main(page).getByRole("tab", { name: "History" }).click();
      await expect(main(page).getByRole("table", { name: "UPI withdrawal history" })).toBeVisible();
      await capture(page, "upi", "history");
    }
  });
}
