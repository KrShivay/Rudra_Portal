import { expect, test, type Page } from "@playwright/test";
import { fixtures, solveCaptcha } from "../support/helpers";
import { openServicesMenu } from "../support/navigation";

const mobileNumber = "9876543210";
const outcomeTimeout = { timeout: 30_000 };
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const content = (page: Page) => page.getByRole("main");
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);

async function readBalance(page: Page) {
  const chip = balanceChip(page);
  await expect(chip).toBeVisible();
  const label = await chip.getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error(`Unexpected wallet balance label ${label}`);
  return Number(match[1].replaceAll(",", "")) * 100 + Number(match[2]);
}

function expectBalance(page: Page, amount: number) {
  return expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(amount)}`,
    outcomeTimeout,
  );
}

async function submit(page: Page, amount: number, number: string) {
  const main = content(page);
  await main.getByRole("button", { name: "Next" }).click();
  await expect(main.getByRole("heading", { name: "Confirm" })).toBeVisible();
  const review = main.getByRole("region", { name: "Confirm", exact: true });
  await expect(main.getByText(`•••• ${number.slice(-4)}`, { exact: true })).toBeVisible();
  await expect(review.getByText(money(amount), { exact: true }).first()).toBeVisible();
  await main.getByRole("button", { name: `Pay ${money(amount)}`, exact: true }).click();

  const tpin = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await tpin.getByLabel("TPIN", { exact: true }).fill(process.env.TEST_FIXTURE_TPIN!);
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/v1/transactions",
    ),
    tpin.getByRole("button", { name: "Confirm", exact: true }).click(),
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
  await expect(content(page).getByRole("heading", { name: "Recharge", exact: true })).toBeVisible();
});

test("prepaid lookup and plan purchase update the wallet, receipt and history", async ({
  page,
}) => {
  const openingBalance = await readBalance(page);
  const amount = 20_900;
  await content(page).getByRole("textbox", { name: "Mobile number" }).fill(mobileNumber);
  await expect(content(page).getByRole("combobox", { name: "Operator" })).toHaveValue("EXAMPLE");
  await expect(content(page).getByRole("combobox", { name: "Circle" })).toHaveValue("KA");
  await content(page).getByRole("button", { name: "Next" }).click();
  await content(page).getByRole("button", { name: "Browse plans" }).click();
  const plans = page.getByRole("dialog", { name: "Browse prepaid plans" });
  await plans.getByRole("combobox", { name: "Search plans" }).fill(money(amount));
  await plans
    .getByRole("option")
    .filter({ hasText: money(amount) })
    .click();
  await expect(plans).toBeHidden();
  await expect(content(page).getByText(`${money(amount)} ·`, { exact: false })).toBeVisible();
  await expect(content(page).getByRole("textbox", { name: "Amount (₹)" })).toHaveValue(
    (amount / 100).toFixed(2),
  );

  const transaction = await submit(page, amount, mobileNumber);
  expect(transaction.state).toBe("success");
  const operatorRef = transaction.partnerRef ?? "";
  expect(operatorRef).toMatch(/\S/);
  const success = page.getByRole("dialog", { name: "Recharge successful" });
  await expect(success).toBeVisible();
  await expectBalance(page, openingBalance - amount);

  await expect(success.getByText(operatorRef, { exact: true })).toBeVisible();
  await success.getByRole("button", { name: "View receipt" }).click();
  const invoice = page.getByRole("dialog", { name: "Receipt" });
  const receipt = invoice.getByRole("article", { name: "Recharge receipt" });
  await expect(receipt.locator("header svg")).toBeVisible();
  await expect(receipt.getByText("9876543210", { exact: true })).toBeVisible();
  await expect(receipt.getByRole("definition").filter({ hasText: operatorRef })).toBeVisible();
  await expect(receipt).toContainText(transaction.id);

  await invoice.getByRole("button", { name: "Close" }).click();
  await content(page).getByRole("tab", { name: "Today" }).click();
  await expect(page).toHaveURL(/\/recharge\?tab=today$/);
  // The Today table shortens IDs; the full ID is the cell's title.
  const entry = content(page)
    .getByRole("row")
    .filter({ has: page.locator(`[title="${transaction.id}"]`) });
  await expect(entry).toContainText("Successful");
  await expect(entry).toContainText(money(amount));
  await expect(entry).toContainText(mobileNumber);
  await entry.getByRole("button", { name: "Invoice" }).click();
  await expect(invoice).toContainText(transaction.id);
});

test("postpaid .12 starts pending, fails with an operator reason and restores the wallet", async ({
  page,
}) => {
  const openingBalance = await readBalance(page);
  const amount = 12_512;
  await content(page).getByRole("button", { name: "Postpaid" }).click();
  await content(page).getByRole("textbox", { name: "Mobile number" }).fill(mobileNumber);
  await expect(content(page).getByRole("combobox", { name: "Operator" })).toHaveValue("EXAMPLE");
  await content(page).getByRole("button", { name: "Next" }).click();
  await content(page).getByRole("textbox", { name: "Amount (₹)" }).fill("125.12");

  const transaction = await submit(page, amount, mobileNumber);
  expect(transaction.state).toBe("pending");
  await expect(page.getByRole("dialog", { name: "Recharge pending" })).toBeVisible();
  await expectBalance(page, openingBalance - amount);
  const failed = page.getByRole("dialog", { name: "Recharge failed" });
  await expect(failed).toContainText("The operator declined the recharge.", outcomeTimeout);
  await expectBalance(page, openingBalance);
});

test("DTH succeeds and debits the wallet", async ({ page }) => {
  const openingBalance = await readBalance(page);
  const amount = 12_500;
  await content(page).getByRole("button", { name: "DTH" }).click();
  await content(page).getByRole("textbox", { name: "Subscriber ID" }).fill("DEMO123456");
  await content(page)
    .getByRole("combobox", { name: "Operator" })
    .selectOption({ label: "Demo DTH" });
  await content(page).getByRole("button", { name: "Next" }).click();
  await content(page).getByRole("textbox", { name: "Amount (₹)" }).fill("125.00");

  const transaction = await submit(page, amount, "DEMO123456");
  expect(transaction.state).toBe("success");
  const success = page.getByRole("dialog", { name: "Recharge successful" });
  await expect(success).toBeVisible();
  await expectBalance(page, openingBalance - amount);
});
