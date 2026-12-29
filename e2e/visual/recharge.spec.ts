import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";

const number = "9876543210";
const main = (page: Page) => page.getByRole("main");
const next = (page: Page) => main(page).getByRole("button", { name: "Next" });

async function capture(page: Page, name: string, step?: number) {
  const project = test.info().project.name;
  await expect(page.locator("html")).toHaveAttribute(
    "data-rd-theme",
    project.endsWith("-dark") ? "dark" : "light",
  );
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  if (step && project.startsWith("mobile-")) {
    await expect(main(page).getByText(`Step ${step} of 3`, { exact: true })).toBeVisible();
  }
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `recharge-${name}.png`),
    animations: "disabled",
    fullPage: name === "today" || Boolean(step),
  });
}

async function enterNumber(page: Page) {
  await main(page).getByRole("textbox", { name: "Mobile number" }).fill(number);
  await page.clock.runFor(400);
  await expect(main(page).getByRole("combobox", { name: "Operator" })).toHaveValue("EXAMPLE");
  await expect(main(page).getByRole("combobox", { name: "Circle" })).toHaveValue("KA");
  await next(page).click();
  await expect(main(page).getByRole("heading", { name: "Amount" })).toBeVisible();
}

async function review(page: Page) {
  await next(page).click();
  await expect(main(page).getByRole("heading", { name: "Confirm" })).toBeVisible();
  await expect(main(page).getByText(`•••• ${number.slice(-4)}`, { exact: true })).toBeVisible();
}

async function submit(page: Page, amount: string) {
  await main(page)
    .getByRole("button", { name: `Pay ₹${amount}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await dialog.getByLabel("TPIN", { exact: true }).fill("135790");
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  // Keep the Today report on a fixed IST day, including the seeded invoice.
  await page.clock.setFixedTime(new Date("2026-11-18T05:15:00Z"));
  await page.goto("/login?apiMockScenario=success");
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await page.getByRole("button", { name: "Sign in" }).click();
  await main(page)
    .getByRole("button", { name: /^Recharge/ })
    .first()
    .click();
  await expect(main(page).getByRole("heading", { name: "Recharge", exact: true })).toBeVisible();
  await expect(main(page).getByRole("combobox", { name: "Operator" })).toBeEnabled();
  await expect(main(page).getByRole("combobox", { name: "Circle" })).toBeEnabled();
});

test("number, amount, plans, review, success, Today and invoice", async ({ page }) => {
  const type = (name: string) => main(page).getByRole("tab", { name, exact: true });
  const colour = (name: string) =>
    type(name).evaluate((tab) => getComputedStyle(tab).backgroundColor);
  expect(await colour("Prepaid")).not.toBe(await colour("Postpaid"));
  expect((await type("OTT").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // The fields fill the form column; their width must not follow the tabs.
  const field = (await main(page).getByTestId("recharge-number-field").boundingBox())!;
  const mobile = test.info().project.name.startsWith("mobile-");
  expect(field.width).toBeGreaterThanOrEqual(mobile ? 340 : 540);
  await capture(page, "number", 1);
  await enterNumber(page);
  await capture(page, "amount", 2);
  await main(page).getByRole("button", { name: "Browse plans" }).click();
  const plans = page.getByRole("dialog", { name: "Browse prepaid plans" });
  const plan = plans.getByRole("button", { name: "Select ₹59.00 plan", exact: true });
  await expect(plan).toBeVisible();
  await capture(page, "plans");
  await plans.getByRole("combobox", { name: "Search plans" }).fill("59");
  const option = plans.getByRole("option", { name: /^₹59\.00/ });
  await expect(option).toBeVisible();
  await capture(page, "plan-search");
  await option.click();
  await review(page);
  await capture(page, "review", 3);
  await submit(page, "59.00");
  const result = page.getByRole("dialog", { name: "Recharge successful" });
  await expect(result).toBeVisible();
  await capture(page, "result-success");
  await result.getByRole("button", { name: "Close" }).click();

  await main(page).getByRole("tab", { name: "Today" }).click();
  await expect(page).toHaveURL(/\/recharge\?tab=today$/);
  if (test.info().project.name.startsWith("mobile-")) {
    await main(page)
      .getByRole("listitem")
      .first()
      .getByText("Show fields", { exact: true })
      .click();
  }
  const invoiceButton = main(page)
    .getByTestId(/^recharge-today-invoice-/)
    .first();
  await expect(invoiceButton).toBeVisible();
  await capture(page, "today");
  await invoiceButton.click();
  const invoice = page.getByTestId("payment-receipt-dialog");
  await expect(invoice.getByTestId("payment-receipt")).toContainText("9999001234");
  await capture(page, "invoice");
});

for (const { amount, outcome } of [
  { amount: "125.13", outcome: "failed" },
  { amount: "125.11", outcome: "pending" },
]) {
  test(`recharge result ${outcome}`, async ({ page }) => {
    await main(page)
      .getByRole("tab", { name: "Postpaid" })
      .or(main(page).getByRole("button", { name: "Postpaid" }))
      .click();
    await main(page).getByRole("textbox", { name: "Mobile number" }).fill(number);
    await page.clock.runFor(400);
    await expect(main(page).getByRole("combobox", { name: "Operator" })).toHaveValue("EXAMPLE");
    await next(page).click();
    await expect(main(page).getByRole("heading", { name: "Amount" })).toBeVisible();
    await main(page).getByRole("textbox", { name: "Amount (₹)" }).fill(amount);
    await review(page);
    await submit(page, amount);
    await expect(page.getByRole("dialog", { name: `Recharge ${outcome}` })).toBeVisible();
    await capture(page, `result-${outcome}`);
  });
}
