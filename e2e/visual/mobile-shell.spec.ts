import { expect, test } from "@playwright/test";
import { capture, login } from "./wave3-helpers";

test("mobile home service labels and top bar", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("mobile-"));
  await login(page);
  const services = page.getByRole("region", { name: "Start a transaction" });
  await expect(services.getByRole("button", { name: "Money transfer" })).toContainText("Transfer");
  await expect(services.getByRole("button", { name: "Bill payments" })).toContainText("Bills");
  await expect(
    page.getByRole("navigation", { name: "Bottom navigation" }).locator("a, button"),
  ).toHaveCount(5);
  await capture(page, "mobile-shell", "home-grid");
});
