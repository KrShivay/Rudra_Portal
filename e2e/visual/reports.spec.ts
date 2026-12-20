import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { primaryNavigation } from "../support/navigation";

const scenarios = [
  { service: "recharge", name: "Recharge", column: "Operator", value: "Example Mobile" },
  { service: "bc", name: "Money transfer", column: "Beneficiary", value: "Fictional Beneficiary" },
  { service: "credit", name: "Load wallet", column: "Company account", value: /Fictional Bank/ },
] as const;

async function openReports(page: Page) {
  await page.goto("/login?apiMockScenario=success");
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await page.getByRole("button", { name: "Sign in" }).click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
  await primaryNavigation(page).getByRole("link", { name: "Reports", exact: true }).click();
  await expect(main.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
  return main;
}

async function capture(page: Page, name: string) {
  const project = test.info().project.name;
  await expect(page.locator("html")).toHaveAttribute(
    "data-rd-theme",
    project.endsWith("-dark") ? "dark" : "light",
  );
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  if (project.startsWith("desktop-")) {
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight))
      .toBe(true);
  } else if (name !== "invoice" && name !== "custom-range-error") {
    const list = page.getByRole("list", { name: "Report" });
    await expect(list.getByRole("listitem").first()).toBeVisible();
    await expect(page.getByLabel("Rows per page")).toBeVisible();
    await expect
      .poll(() => list.evaluate((element) => element.scrollHeight <= element.clientHeight))
      .toBe(true);
  }
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `reports-${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

for (const { service, name, column, value } of scenarios) {
  test(`Reports for ${name}`, async ({ page }) => {
    const main = await openReports(page);
    const mobile = test.info().project.name.startsWith("mobile-");
    if (mobile) {
      await main.getByRole("button", { name: "Filter" }).click();
    }
    if (service !== "recharge") {
      await main.getByRole("button", { name: /^Service\b/ }).click();
      await page.getByRole("listbox").getByRole("option", { name, exact: true }).click();
    }
    await main.getByRole("tab", { name: "Last 7 days" }).click();
    if (mobile) {
      await main
        .getByRole("list", { name: "Report" })
        .getByRole("listitem")
        .first()
        .locator("summary")
        .click();
    }
    await expect(main.getByText(column, { exact: true }).first()).toBeVisible();
    await expect(main.getByText(value, { exact: true }).first()).toBeVisible();
    await capture(page, service);

    if (service === "recharge") {
      await main.getByRole("button", { name: "Invoice", exact: true }).first().click();
      const invoice = page.getByRole("dialog", { name: "Receipt" });
      await expect(invoice.getByRole("button", { name: "Print" })).toBeVisible();
      await capture(page, "invoice");
    }
  });
}

test("Reports custom range error", async ({ page }) => {
  const main = await openReports(page);
  if (test.info().project.name.startsWith("mobile-")) {
    await main.getByRole("button", { name: "Filter" }).click();
  }
  await main.getByRole("tab", { name: "Custom" }).click();
  await main.getByLabel("From date (IST)").fill("2026-01-01");
  await main.getByLabel("To date (IST)").fill("2026-02-01");
  await main.getByRole("button", { name: "Apply dates" }).click();
  await expect(main.getByText("Choose a range of up to 31 days.")).toBeVisible();
  await capture(page, "custom-range-error");
});
