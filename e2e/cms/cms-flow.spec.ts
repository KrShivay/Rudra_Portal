import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";
import { credential, signInAgent, type Credentials } from "../support/session";
import { expectBalance, money, readBalance } from "../support/wallet";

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
const next = (page: Page) => main(page).getByTestId("cms-collect-next");
const loanRef = (suffix: string) => `LN${Date.now()}${suffix}`;
const mobileRef = (suffix: string) =>
  `9${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}${suffix}`;
const LOAN = 125_000;
const LOAN_FEE = 500;
const COMPANY_FEE = 200;

async function openCms(page: Page, tab?: string) {
  await page.goto(tab ? `/cms?tab=${tab}` : "/cms");
  await expect(main(page).getByTestId("cms-header-title")).toBeVisible(outcomeTimeout);
}

async function pickBiller(page: Page, biller: "loan" | "company") {
  await main(page).getByTestId("cms-collect-biller").click();
  await page.getByTestId(`cms-collect-biller-${biller}`).click();
}

async function fetchLoan(page: Page, reference: string) {
  await pickBiller(page, "loan");
  await main(page).getByTestId("cms-collect-field-loan-ref").fill(reference);
  await main(page).getByTestId("cms-collect-field-mobile").fill("9876543210");
  await next(page).click();
}

async function fetchCompany(page: Page, reference: string) {
  await pickBiller(page, "company");
  await main(page).getByTestId("cms-collect-field-mobile").fill(reference);
  await next(page).click();
}

async function reviewLoan(page: Page, reference: string) {
  await fetchLoan(page, reference);
  await expect(main(page).getByTestId("cms-collect-customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-review")).toBeVisible(outcomeTimeout);
}

async function reviewCompany(page: Page, reference: string, amount: string) {
  await fetchCompany(page, reference);
  await main(page).getByTestId("cms-collect-amount").fill(amount);
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-review")).toBeVisible(outcomeTimeout);
}

async function confirmWithTpin(page: Page, credentials: Credentials) {
  await main(page)
    .getByLabel("TPIN", { exact: true })
    .fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await main(page).getByTestId("cms-collect-submit").click();
}

const resultDialog = (page: Page) => page.getByTestId(/^cms-outcome-(pending|success|failed)$/);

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
  await expect(main(page).getByTestId("cms-header-title")).toBeVisible(outcomeTimeout);

  // The biller list comes from Core; the fields change with the biller.
  await main(page).getByTestId("cms-collect-biller").click();
  await expect(page.getByTestId("cms-collect-biller-loan")).toBeVisible(outcomeTimeout);
  await expect(page.getByTestId("cms-collect-biller-company")).toBeVisible();
  await page.getByTestId("cms-collect-biller-loan").click();
  await expect(main(page).getByTestId("cms-collect-field-loan-ref")).toBeVisible();
  await expect(main(page).getByTestId("cms-collect-field-mobile")).toBeVisible();

  // Field validation runs before any lookup.
  await main(page).getByTestId("cms-collect-field-loan-ref").fill("AB1");
  await main(page).getByTestId("cms-collect-field-mobile").fill("1234567890");
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-feedback-loan-ref")).toBeVisible();
  await expect(main(page).getByTestId("cms-collect-feedback-mobile")).toBeVisible();
  await main(page).getByTestId("cms-collect-field-loan-ref").fill(reference);
  await main(page).getByTestId("cms-collect-field-mobile").fill("9876543210");
  await next(page).click();

  // The fixed amount due is shown, with no amount field.
  await expect(main(page).getByTestId("cms-collect-customer")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText(reference)).toBeVisible();
  await expect(main(page).getByText("₹1,250.00", { exact: true })).toBeVisible();
  await expect(main(page).getByTestId("cms-collect-amount")).toHaveCount(0);
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-review")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("₹5.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹1,255.00", { exact: true })).toBeVisible();

  // The TPIN is required, and a wrong one is refused without a debit.
  await main(page).getByTestId("cms-collect-submit").click();
  await expect(main(page).getByTestId("cms-collect-tpin-error")).toBeVisible();
  await main(page).getByLabel("TPIN", { exact: true }).fill("000000");
  await main(page).getByTestId("cms-collect-submit").click();
  await expect(
    main(page)
      .getByTestId("cms-collect-error")
      .or(main(page).getByTestId("cms-collect-tpin-error"))
      .first(),
  ).toBeVisible(outcomeTimeout);
  await expect(resultDialog(page)).toHaveCount(0);
  expect(await readBalance(page)).toBe(before);

  await confirmWithTpin(page, credentials);
  const result = page.getByTestId("cms-outcome-success");
  await expect(result).toBeVisible(outcomeTimeout);
  await expectBalance(page, before - LOAN - LOAN_FEE);
  await result.getByTestId("cms-outcome-success-invoice").click();
  const receipt = page.getByTestId("payment-receipt");
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹1,255.00").first()).toBeVisible();
  await expect(receipt.getByText(reference.toUpperCase())).toBeVisible();
  await expect(receipt.getByText(/^CMS-/)).toBeVisible();
  await receipt.getByTestId("payment-receipt-close").click();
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
    .getByTestId("cms-today-list")
    .getByTestId(/^cms-today-row-/)
    .filter({ hasText: reference.toUpperCase() });
  await expect(todayRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(todayRow).toContainText("₹5.00");
  await expect(todayRow).toContainText("₹1,255.00");
  await expect(todayRow.getByTestId(/^cms-today-details-/)).toBeVisible();
  await todayRow.getByTestId(/^cms-today-details-/).click();
  await expect(page.getByTestId("payment-receipt")).toBeVisible();
  await page.getByTestId("payment-receipt").getByTestId("payment-receipt-close").click();

  await main(page).getByTestId("cms-reports-link").click();
  await expect(page).toHaveURL(/\/reports\?service=cms/);
  const reportRow = main(page)
    .getByRole("table", { name: "Report" })
    .getByRole("row")
    .filter({ hasText: reference.toUpperCase() });
  await expect(reportRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(reportRow).toContainText("₹5.00");
  await expect(reportRow).toContainText("₹1,255.00");
  await expect(reportRow.getByRole("button", { name: "Invoice" })).toBeVisible();
  await reportRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByTestId("payment-receipt")).toBeVisible();
  await page.getByTestId("payment-receipt").getByTestId("payment-receipt-close").click();

  // The fixed loan cannot be paid again.
  await openCms(page);
  await fetchLoan(page, reference);
  const duplicateDialog = page.getByTestId("cms-collect-error");
  await expect(duplicateDialog.getByText("This collection has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
});

test("a range biller accepts only in-range amounts and debits amount plus fee", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);
  await openCms(page);
  const reference = mobileRef("07");
  await fetchCompany(page, reference);
  await expect(main(page).getByTestId("cms-collect-customer")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("₹1.00 to ₹1,000.00")).toBeVisible();

  // Out-of-range amounts are refused before the review.
  const amount = main(page).getByTestId("cms-collect-amount");
  for (const value of ["0.50", "1000.01"]) {
    await amount.fill(value);
    await next(page).click();
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(main(page).getByTestId("cms-collect-review")).toHaveCount(0);
  }

  await amount.fill("300");
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-review")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("₹300.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹2.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹302.00", { exact: true })).toBeVisible();
  await confirmWithTpin(page, credentials);
  await expect(page.getByTestId("cms-outcome-success")).toBeVisible(outcomeTimeout);
  await expectBalance(page, before - 30_000 - COMPANY_FEE);
  await resultDialog(page)
    .getByTestId(/^cms-outcome-.*-done$/)
    .click();

  await openCms(page, "today");
  const row = main(page)
    .getByTestId("cms-today-list")
    .getByTestId(/^cms-today-row-/)
    .filter({ hasText: reference });
  await expect(row).toContainText("₹300.00", outcomeTimeout);
  await expect(row).toContainText("₹302.00");
  await expect(row.getByTestId(/^cms-today-details-/)).toBeVisible();
});

test("a pending collection resolves to success and debits once", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openCms(page);
  await reviewLoan(page, loanRef("02"));
  await confirmWithTpin(page, credentials);

  const pending = page.getByTestId("cms-outcome-pending");
  await expect(pending).toBeVisible(outcomeTimeout);
  const result = page.getByTestId("cms-outcome-success");
  // Core may hold the amount while pending (the chip shows the available balance), so only
  // the settled result is asserted: exactly one debit of amount + fee.
  await expect(result).toBeVisible({ timeout: 45_000 });
  await expectBalance(page, before - LOAN - LOAN_FEE);
  await result.getByTestId(/^cms-outcome-.*-done$/).click();
});

test("shows declines, missing references and amount mismatches", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openCms(page);

  // 03: no such reference.
  await fetchLoan(page, loanRef("03"));
  const missingDialog = page.getByTestId("cms-collect-error");
  await expect(
    missingDialog.getByText("No collection matches these details. Check them and try again."),
  ).toBeVisible(outcomeTimeout);
  await page
    .getByRole("alertdialog", { name: "Request failed" })
    .getByRole("button", { name: "Close" })
    .click();

  // 04: the biller rejects the amount at the fee review.
  await main(page).getByTestId("cms-collect-field-loan-ref").fill(loanRef("04"));
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  const mismatchDialog = page.getByTestId("cms-collect-error");
  await expect(
    mismatchDialog.getByText(
      "Check the collection details and use the amount shown before paying.",
    ),
  ).toBeVisible(outcomeTimeout);
  await page
    .getByRole("alertdialog", { name: "Request failed" })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(main(page).getByTestId("cms-collect-review")).toHaveCount(0);

  // 01: the biller declines after the TPIN.
  await main(page).getByTestId("cms-collect-back").click();
  await main(page).getByTestId("cms-collect-field-loan-ref").fill(loanRef("01"));
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  await expect(main(page).getByTestId("cms-collect-review")).toBeVisible(outcomeTimeout);
  await confirmWithTpin(page, credentials);
  const result = page.getByTestId("cms-outcome-failed");
  await expect(result).toBeVisible(outcomeTimeout);
  await expect(
    result.getByText(
      /The biller declined this payment\.|The partner bank or operator declined this request\./,
    ),
  ).toBeVisible();
  await result.getByTestId(/^cms-outcome-.*-done$/).click();

  // No wallet debit posts. Today lists successful collections only (SR-1), so no row appears.
  expect(await readBalance(page)).toBe(before);
});
