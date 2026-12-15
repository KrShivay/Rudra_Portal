import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";
import { credential, signInAgent, type Credentials } from "../support/session";

// Needs the `ready` fixture agent (entitlement `cms`, enabled by deploy/local/fixtures.sh),
// its wallet, and the Core simulator. The simulator picks the outcome from the reference
// suffix: 01 declined, 02 pending then success, 03 not found, 04 amount mismatch, else success.
// A fixed-amount loan can be paid once, so each run uses fresh references.
const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");
const outcomeTimeout = { timeout: 30_000 };
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);
const next = (page: Page) => main(page).getByRole("button", { name: "Next", exact: true });
const loanRef = (suffix: string) => `LN${Date.now()}${suffix}`;
const mobileRef = (suffix: string) =>
  `9${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}${suffix}`;
const LOAN = 125_000;
const LOAN_FEE = 500;
const COMPANY_FEE = 200;

async function readBalance(page: Page) {
  await expect(balanceChip(page)).toBeVisible(outcomeTimeout);
  const label = await balanceChip(page).getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error("Unexpected wallet balance label");
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

async function openCms(page: Page, tab?: string) {
  await page.goto(tab ? `/cms?tab=${tab}` : "/cms");
  await expect(
    main(page).getByRole("heading", { name: "Cash collection", exact: true }),
  ).toBeVisible(outcomeTimeout);
}

async function pickBiller(page: Page, name: string) {
  await main(page).getByRole("combobox", { name: "Biller" }).click();
  await page.getByRole("option", { name, exact: true }).click();
}

async function pickStatus(page: Page, option: string) {
  await main(page)
    .getByRole("button", { name: /^Status/ })
    .click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function fetchLoan(page: Page, reference: string) {
  await pickBiller(page, "Example Finance");
  await main(page).getByLabel("Loan reference").fill(reference);
  await main(page).getByLabel("Registered mobile").fill("9876543210");
  await next(page).click();
}

async function fetchCompany(page: Page, reference: string) {
  await pickBiller(page, "Example Company");
  await main(page).getByLabel("Customer mobile").fill(reference);
  await next(page).click();
}

async function reviewLoan(page: Page, reference: string) {
  await fetchLoan(page, reference);
  await expect(main(page).getByText("Simulated CMS customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
}

async function reviewCompany(page: Page, reference: string, amount: string) {
  await fetchCompany(page, reference);
  await main(page).getByLabel("Cash collected (₹)").fill(amount);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
}

async function confirmWithTpin(page: Page, credentials: Credentials) {
  await main(page).getByLabel("TPIN").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await main(page).getByRole("button", { name: "Confirm collection" }).click();
}

const resultDialog = (page: Page) => page.getByRole("dialog", { name: "Cash collection payment" });

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page, credentials }) => {
  await resetFixtures();
  await signInAgent(page, credentials, fixtures.ready);
});

test("collects a loan payment with TPIN and shows the receipt and statement debit", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);
  const reference = loanRef("07");

  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Cash collection", exact: true })
    .click();
  await expect(
    main(page).getByRole("heading", { name: "Cash collection", exact: true }),
  ).toBeVisible(outcomeTimeout);

  // The biller list comes from Core; the fields change with the biller.
  await main(page).getByRole("combobox", { name: "Biller" }).click();
  await expect(page.getByRole("option", { name: "Example Finance", exact: true })).toBeVisible(
    outcomeTimeout,
  );
  await expect(page.getByRole("option", { name: "Example Company", exact: true })).toBeVisible();
  await page.getByRole("option", { name: "Example Finance", exact: true }).click();
  await expect(main(page).getByLabel("Loan reference")).toBeVisible();
  await expect(main(page).getByLabel("Registered mobile")).toBeVisible();

  // Field validation runs before any lookup.
  await main(page).getByLabel("Loan reference").fill("AB1");
  await main(page).getByLabel("Registered mobile").fill("1234567890");
  await next(page).click();
  await expect(main(page).getByText("Enter 6–20 letters or digits.")).toBeVisible();
  await expect(main(page).getByText("Enter 10 digits, starting with 6–9.")).toBeVisible();
  await main(page).getByLabel("Loan reference").fill(reference);
  await main(page).getByLabel("Registered mobile").fill("9876543210");
  await next(page).click();

  // The fixed amount due is shown, with no amount field.
  await expect(main(page).getByText("Simulated CMS customer")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText(reference)).toBeVisible();
  await expect(main(page).getByText("₹1,250.00", { exact: true })).toBeVisible();
  await expect(main(page).getByLabel("Cash collected (₹)")).toHaveCount(0);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("₹5.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹1,255.00", { exact: true })).toBeVisible();

  // The TPIN is required, and a wrong one is refused without a debit.
  await main(page).getByRole("button", { name: "Confirm collection" }).click();
  await expect(main(page).getByText("Enter your six-digit TPIN.")).toBeVisible();
  await main(page).getByLabel("TPIN").fill("000000");
  await main(page).getByRole("button", { name: "Confirm collection" }).click();
  await expect(main(page).getByRole("alert")).toBeVisible(outcomeTimeout);
  await expect(resultDialog(page)).toHaveCount(0);
  expect(await readBalance(page)).toBe(before);

  await confirmWithTpin(page, credentials);
  const result = resultDialog(page);
  await expect(result.getByRole("status")).toContainText("Success", outcomeTimeout);
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before - LOAN - LOAN_FEE)}`,
    outcomeTimeout,
  );
  await result.getByRole("button", { name: "Invoice" }).click();
  const receipt = page.getByRole("dialog", { name: "Cash collection receipt" });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹1,255.00").first()).toBeVisible();
  await expect(receipt.getByText(reference.toUpperCase())).toBeVisible();
  await expect(receipt.getByText(/^CMS-/)).toBeVisible();
  await receipt.getByRole("button", { name: "Close" }).click();
  await expect(receipt).toBeHidden();

  // Statement line.
  await page.goto("/statement");
  await expect(
    main(page)
      .getByText(/Cash collection/)
      .first(),
  ).toBeVisible(outcomeTimeout);

  // Today and the shared Reports page list the payment; the invoice reopens from the row.
  await openCms(page, "today");
  const todayRow = main(page)
    .getByRole("table", { name: "Cash collection reports" })
    .getByRole("row")
    .filter({ hasText: reference.toUpperCase() });
  await expect(todayRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(todayRow).toContainText("₹5.00");
  await expect(todayRow).toContainText("₹1,255.00");
  await expect(todayRow).toContainText("Successful");
  await todayRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("dialog", { name: "Cash collection receipt" })).toBeVisible();
  await page.keyboard.press("Escape");

  await main(page).getByRole("link", { name: "All reports" }).click();
  await expect(page).toHaveURL(/\/reports\?service=cms/);
  const reportRow = main(page)
    .getByRole("table", { name: "Report" })
    .getByRole("row")
    .filter({ hasText: reference.toUpperCase() });
  await expect(reportRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(reportRow).toContainText("₹5.00");
  await expect(reportRow).toContainText("₹1,255.00");
  await expect(reportRow).toContainText("Successful");
  await reportRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("dialog", { name: "Cash collection receipt" })).toBeVisible();
  await page.keyboard.press("Escape");

  // The fixed loan cannot be paid again.
  await openCms(page);
  await fetchLoan(page, reference);
  const duplicateDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(duplicateDialog.getByText("This collection has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
  await duplicateDialog.getByRole("button", { name: "Close" }).click();
});

test("a range biller accepts only in-range amounts and debits amount plus fee", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);
  await openCms(page);
  const reference = mobileRef("07");
  await fetchCompany(page, reference);
  await expect(main(page).getByText("Simulated CMS customer")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("₹1.00 to ₹1,000.00")).toBeVisible();

  // Out-of-range amounts are refused before the review.
  const amount = main(page).getByLabel("Cash collected (₹)");
  for (const value of ["0.50", "1000.01"]) {
    await amount.fill(value);
    await next(page).click();
    await expect(main(page).getByText("Enter an amount from ₹1.00 to ₹1,000.00.")).toBeVisible();
    await expect(main(page).getByText("Total wallet debit")).toHaveCount(0);
  }

  await amount.fill("300");
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("₹300.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹2.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹302.00", { exact: true })).toBeVisible();
  await confirmWithTpin(page, credentials);
  await expect(resultDialog(page).getByRole("status")).toContainText("Success", outcomeTimeout);
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before - 30_000 - COMPANY_FEE)}`,
    outcomeTimeout,
  );
  await resultDialog(page).getByRole("button", { name: "Done" }).click();

  await openCms(page, "today");
  const row = main(page)
    .getByRole("table", { name: "Cash collection reports" })
    .getByRole("row")
    .filter({ hasText: reference });
  await expect(row).toContainText("₹300.00", outcomeTimeout);
  await expect(row).toContainText("₹302.00");
  await expect(row).toContainText("Successful");
});

test("a pending collection resolves to success and debits once", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openCms(page);
  await reviewLoan(page, loanRef("02"));
  await confirmWithTpin(page, credentials);

  const result = resultDialog(page);
  await expect(result.getByText("Payment is processing.")).toBeVisible(outcomeTimeout);
  // Core may hold the amount while pending (the chip shows the available balance), so only
  // the settled result is asserted: exactly one debit of amount + fee.
  await expect(result.getByRole("status")).toContainText("Success", { timeout: 45_000 });
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before - LOAN - LOAN_FEE)}`,
    outcomeTimeout,
  );
  await result.getByRole("button", { name: "Done" }).click();
});

test("shows declines, missing references and amount mismatches", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openCms(page);

  // 03: no such reference.
  await fetchLoan(page, loanRef("03"));
  const missingDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(
    missingDialog.getByText("No collection matches these details. Check them and try again."),
  ).toBeVisible(outcomeTimeout);
  await missingDialog.getByRole("button", { name: "Close" }).click();

  // 04: the biller rejects the amount at the fee review.
  await main(page).getByLabel("Loan reference").fill(loanRef("04"));
  await next(page).click();
  await expect(main(page).getByText("Simulated CMS customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  const mismatchDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(
    mismatchDialog.getByText(
      "Check the collection details and use the amount shown before paying.",
    ),
  ).toBeVisible(outcomeTimeout);
  await mismatchDialog.getByRole("button", { name: "Close" }).click();
  await expect(main(page).getByText("Total wallet debit")).toHaveCount(0);

  // 01: the biller declines after the TPIN.
  await main(page).getByRole("button", { name: "Back" }).click();
  await main(page).getByLabel("Loan reference").fill(loanRef("01"));
  await next(page).click();
  await expect(main(page).getByText("Simulated CMS customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
  await confirmWithTpin(page, credentials);
  const result = resultDialog(page);
  await expect(result.getByRole("status")).toContainText("Failed", outcomeTimeout);
  await expect(
    result.getByText(
      /The biller declined this payment\.|The partner bank or operator declined this request\./,
    ),
  ).toBeVisible();
  await result.getByRole("button", { name: "Done" }).click();

  // No wallet debit posts, and the failed payment is listed.
  expect(await readBalance(page)).toBe(before);
  await openCms(page, "today");
  await pickStatus(page, "Failed");
  const rows = main(page).getByRole("table", { name: "Cash collection reports" }).getByRole("row");
  await expect(rows.nth(1)).toContainText("Failed", outcomeTimeout);
  await expect(rows.nth(1)).toContainText("₹1,255.00");
  expect(await readBalance(page)).toBe(before);
});
