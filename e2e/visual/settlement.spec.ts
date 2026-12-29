import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import {
  accountItem,
  amountField,
  button,
  dialog,
  fillAccount,
  main,
  openDeleteTpin,
  openSettlement,
  pickAccount,
  submitTpin,
  tab,
} from "../support/settlement";

const readyAccount = "700012340001";
const coolingAccount = "700012340002";
const newAccount = "700012340003";
const tpin = "135790";

async function open(page: Page) {
  await page.goto("/login?apiMockScenario=success");
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await button(page, "Sign in").click();
  await expect(
    main(page).getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
  await openSettlement(page);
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
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `settlement-${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

async function enterTpin(page: Page) {
  await button(main(page), "Continue to TPIN").click();
  await submitTpin(dialog(page, "Confirm with TPIN"), tpin);
}

async function fillPayout(page: Page, amount: string) {
  await pickAccount(page, readyAccount);
  await amountField(page).fill(amount);
  await expect(main(page).getByText(/^Available to spend /)).toBeVisible();
}

test("Settlement payout empty state", async ({ page }) => {
  await open(page);
  await tab(page, "Accounts").click();
  for (const account of [readyAccount, coolingAccount]) {
    const deletion = await openDeleteTpin(page, account);
    await submitTpin(deletion, tpin);
    await expect(deletion).toBeHidden();
  }
  await button(main(page), "Cancel").click();
  await expect(main(page).getByText("No active accounts", { exact: true })).toBeVisible();
  await tab(page, "Payout").click();
  await expect(main(page).getByText("Add a bank account to receive payouts.")).toBeVisible();
  await capture(page, "payout-empty");
});

test("Settlement payout filled, review and success", async ({ page }) => {
  await open(page);
  await fillPayout(page, "200");
  await capture(page, "payout-filled");
  await button(main(page), "Next").click();
  await expect(main(page).getByRole("region", { name: "Review payout" })).toContainText("₹207.08");
  await capture(page, "payout-review");
  await enterTpin(page);
  const result = dialog(page, "Payout successful");
  await expect(result.getByText(/^UTR-SET-/)).toBeVisible();
  await capture(page, "payout-success");
});

for (const [status, amount] of [
  ["pending", "200.11"],
  ["failed", "200.13"],
] as const) {
  test(`Settlement payout ${status} result`, async ({ page }) => {
    // MSW determines the final state from Date.now(). Hold the pending frame for capture.
    if (status === "pending") await page.clock.setFixedTime(new Date());
    await open(page);
    await fillPayout(page, amount);
    await button(main(page), "Next").click();
    await enterTpin(page);
    await expect(dialog(page, `Payout ${status}`)).toBeVisible();
    await capture(page, `payout-${status}`);
  });
}

test("Settlement Accounts list, add steps, limit and delete TPIN", async ({ page }) => {
  await open(page);
  await tab(page, "Accounts").click();
  await expect(accountItem(page, coolingAccount).getByText(/^Available from /)).toBeVisible();
  await capture(page, "accounts-list");

  await button(main(page), "Add account").click();
  await fillAccount(page, newAccount);
  await capture(page, "add-details");
  await button(main(page), "Next").click();
  await expect(main(page).getByRole("region", { name: "Review verification" })).toContainText(
    "₹3.54",
  );
  await capture(page, "add-review");
  await button(main(page), "Continue to TPIN").click();
  const verify = dialog(page, "Confirm with TPIN");
  await expect(verify).toBeVisible();
  await capture(page, "add-tpin");
  await submitTpin(verify, tpin);

  const confirmed = dialog(page, "Verification successful");
  await expect(confirmed).toContainText("Name at bank: Fictional Agent");
  await capture(page, "add-confirm");
  await confirmed.getByLabel("Account holder name").fill("Fictional Agent");
  await button(confirmed, "Confirm & add").click();
  await expect(accountItem(page, newAccount)).toBeVisible();
  await expect(button(main(page), "Add account")).toBeDisabled();
  await capture(page, "accounts-limit");

  const deletion = await openDeleteTpin(page, newAccount);
  await expect(deletion.getByLabel("TPIN", { exact: true })).toBeVisible();
  await capture(page, "delete-tpin");
});

test("Settlement Today with payout and verification rows", async ({ page }) => {
  await page.clock.setFixedTime(new Date());
  await open(page);
  await fillPayout(page, "200");
  await button(main(page), "Next").click();
  await enterTpin(page);
  await button(dialog(page, "Payout successful"), "Close").click();
  await tab(page, "Accounts").click();
  await button(main(page), "Add account").click();
  await fillAccount(page, newAccount);
  await button(main(page), "Next").click();
  await enterTpin(page);
  const confirmed = dialog(page, "Verification successful");
  await confirmed.getByLabel("Account holder name").fill("Fictional Agent");
  await button(confirmed, "Confirm & add").click();
  await expect(accountItem(page, newAccount)).toBeVisible();

  await tab(page, "Today").click();
  await expect(page).toHaveURL(/\/settlement\?tab=today$/);
  const report = main(page).getByRole(
    test.info().project.name.startsWith("mobile") ? "list" : "table",
    { name: "Report" },
  );
  if (test.info().project.name.startsWith("mobile")) {
    await expect(report.getByRole("listitem")).toHaveCount(2);
    for (const item of await report.getByRole("listitem").all()) {
      await item.getByText("Show fields", { exact: true }).click();
    }
  }
  await expect(report.getByText("Account verification", { exact: true })).toBeVisible();
  await expect(report.getByText("Payout", { exact: true })).toBeVisible();
  await capture(page, "today");
});
