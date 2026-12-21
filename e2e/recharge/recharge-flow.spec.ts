import { expect, test, type Page } from "@playwright/test";
import { fixtures, solveCaptcha } from "../support/helpers";
import { openServicesMenu } from "../support/navigation";
import { expectBalance, money, readBalance } from "../support/wallet";

const mobileNumber = "9876543210";
const outcomeTimeout = { timeout: 30_000 };
const content = (page: Page) => page.getByRole("main");

async function submit(page: Page, amount: number, number: string) {
  const main = content(page);
  await main.getByTestId("recharge-stepper-next").click();
  await expect(main.getByTestId("recharge-breakdown")).toBeVisible();
  const review = main.getByTestId("recharge-breakdown");
  await expect(main.getByText(`•••• ${number.slice(-4)}`, { exact: true })).toBeVisible();
  await expect(review.getByText(money(amount), { exact: true }).first()).toBeVisible();
  await main.getByTestId("recharge-stepper-submit").click();

  const tpin = page.getByTestId("recharge-tpin");
  await tpin.getByLabel("TPIN", { exact: true }).fill(process.env.TEST_FIXTURE_TPIN!);
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/v1/transactions",
    ),
    tpin.getByTestId("recharge-tpin-confirm").click(),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; state: string; partnerRef: string | null };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(process.env.TEST_FIXTURE_PASSWORD!);
  const question = page.getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await page.getByLabel(/^Sign-in PIN\b/).fill(process.env.TEST_FIXTURE_PIN!);
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Recharge", exact: true })
    .click();
  await expect(content(page).getByTestId("recharge-header-title")).toBeVisible();
});

test("prepaid lookup and plan purchase update the wallet, receipt and history", async ({
  page,
}) => {
  const openingBalance = await readBalance(page);
  const amount = 20_900;
  await content(page).getByTestId("recharge-number-input").fill(mobileNumber);
  await expect(content(page).getByTestId("recharge-operator-select")).toHaveValue("EXAMPLE");
  await expect(content(page).getByTestId("recharge-circle-select")).toHaveValue("KA");
  await content(page).getByTestId("recharge-stepper-next").click();
  await content(page).getByTestId("recharge-browse-plans-button").click();
  const plans = page.getByTestId("recharge-plans-dialog");
  await plans.getByTestId("recharge-plans-search").fill(money(amount));
  await plans
    .getByRole("option")
    .filter({ hasText: money(amount) })
    .click();
  await expect(plans).toBeHidden();
  await expect(content(page).getByTestId("recharge-selected-plan")).toBeVisible();
  await expect(content(page).getByTestId("recharge-amount-input")).toHaveValue(
    (amount / 100).toFixed(2),
  );

  const transaction = await submit(page, amount, mobileNumber);
  expect(transaction.state).toBe("success");
  const operatorRef = transaction.partnerRef ?? "";
  expect(operatorRef).toMatch(/\S/);
  const success = page.getByTestId("recharge-receipt");
  await expect(success).toBeVisible();
  await expectBalance(page, openingBalance - amount);

  await expect(success.getByText(operatorRef, { exact: true })).toBeVisible();
  await success.getByTestId("recharge-receipt-invoice").click();
  const invoice = page.getByTestId("payment-receipt-dialog");
  const receipt = invoice.getByTestId("payment-receipt");
  await expect(receipt.locator("header svg")).toBeVisible();
  await expect(receipt.getByText("9876543210", { exact: true })).toBeVisible();
  await expect(receipt.getByText(operatorRef, { exact: true })).toBeVisible();
  await expect(receipt).toContainText(transaction.id);

  await invoice.getByTestId("payment-receipt-close").click();
  await content(page).getByTestId("recharge-tabs-tab-today").click();
  await expect(page).toHaveURL(/\/recharge\?tab=today$/);
  const entry = content(page).getByTestId(`recharge-today-row-${transaction.id}`);
  await expect(entry).toHaveAttribute("data-status", "success");
  await expect(entry).toContainText(money(amount));
  await expect(entry).toContainText(mobileNumber);
  await entry.getByTestId(`recharge-today-invoice-${transaction.id}`).click();
  await expect(invoice).toContainText(transaction.id);
});

test("postpaid .12 starts pending, fails with an operator reason and restores the wallet", async ({
  page,
}) => {
  const openingBalance = await readBalance(page);
  const amount = 12_512;
  await content(page).getByTestId("recharge-kind-tabs-tab-postpaid").click();
  await content(page).getByTestId("recharge-number-input").fill(mobileNumber);
  await expect(content(page).getByTestId("recharge-operator-select")).toHaveValue("EXAMPLE");
  await content(page).getByTestId("recharge-stepper-next").click();
  await content(page).getByTestId("recharge-amount-input").fill("125.12");

  const transaction = await submit(page, amount, mobileNumber);
  expect(transaction.state).toBe("pending");
  await expect(page.getByTestId("recharge-check-status-button")).toBeVisible();
  await expectBalance(page, openingBalance - amount);
  const failed = page.getByTestId("recharge-receipt");
  await expect(failed).toContainText("The operator declined the recharge.", outcomeTimeout);
  await expectBalance(page, openingBalance);
});

test("DTH succeeds and debits the wallet", async ({ page }) => {
  const openingBalance = await readBalance(page);
  const amount = 12_500;
  await content(page).getByTestId("recharge-kind-tabs-tab-dth").click();
  await content(page).getByTestId("recharge-number-input").fill("DEMO123456");
  await content(page).getByTestId("recharge-operator-select").selectOption("DEMO_DTH");
  await content(page).getByTestId("recharge-stepper-next").click();
  await content(page).getByTestId("recharge-amount-input").fill("125.00");

  const transaction = await submit(page, amount, "DEMO123456");
  expect(transaction.state).toBe("success");
  const success = page.getByTestId("recharge-receipt");
  await expect(success).toBeVisible();
  await expectBalance(page, openingBalance - amount);
});
