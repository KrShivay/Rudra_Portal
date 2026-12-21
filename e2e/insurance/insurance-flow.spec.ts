import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";
import { credential, signInAgent, type Credentials } from "../support/session";
import { expectBalance, money, readBalance } from "../support/wallet";

// Needs the `ready` fixture agent (entitlement `insurance`, enabled by deploy/local/fixtures.sh),
// its wallet, and the Core simulator. The simulator picks the outcome from the policy number
// suffix: 01 declined, 02 pending then success, 03 not found, 04 already paid, else success.
// A policy can be paid once, so each run uses fresh numbers.
const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");
const outcomeTimeout = { timeout: 30_000 };
const next = (page: Page) => main(page).getByTestId("insurance-lic-next");
const policyNumber = (suffix: string) => `${Date.now()}${suffix}`;
const PREMIUM = 125_000;
const FEE = 500;

async function openInsurance(page: Page, tab?: string) {
  await page.goto(tab ? `/insurance?tab=${tab}` : "/insurance");
  await expect(main(page).getByTestId("insurance-header-title")).toBeVisible(outcomeTimeout);
}

async function pickStatus(page: Page, status: "overdue" | "due") {
  await main(page).getByTestId("insurance-renewals-status").click();
  await page.getByTestId(`insurance-renewals-status-${status}`).click();
}

// Policy details step through to the result of the fetch.
async function fetchPolicy(page: Page, number: string) {
  await main(page).getByTestId("insurance-lic-policy-number").fill(number);
  await main(page).getByTestId("insurance-lic-email").fill("holder@example.com");
  await main(page).getByTestId("insurance-lic-date-of-birth").fill("1985-04-12");
  await next(page).click();
}

// From the fetched policy through the fee review.
async function review(page: Page, number: string) {
  await fetchPolicy(page, number);
  await expect(main(page).getByTestId("insurance-lic")).toContainText(
    "Simulated LIC customer",
    outcomeTimeout,
  );
  await next(page).click();
  await expect(main(page).getByTestId("insurance-lic-review")).toBeVisible(outcomeTimeout);
}

async function payWithTpin(page: Page, credentials: Credentials) {
  await main(page)
    .getByTestId("insurance-lic-tpin")
    .fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await main(page).getByTestId("insurance-lic-submit").click();
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page, credentials }) => {
  await resetFixtures();
  await signInAgent(page, credentials, fixtures.ready);
});

test("lists and filters insurance renewals for the ready agent", async ({ page }) => {
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Insurance & LIC", exact: true })
    .click();
  await expect(main(page).getByTestId("insurance-header-title")).toBeVisible(outcomeTimeout);

  await main(page).getByTestId("insurance-navigation-tab-renewals").click();
  const table = main(page).getByTestId("insurance-renewals-list");
  await expect(table.getByTestId(/^insurance-renewals-row-/)).toHaveCount(5, outcomeTimeout); // five fixture rows
  await expect(table).toContainText("Two-wheeler");
  await expect(table).toContainText("Hospicash");

  // Search by product.
  await main(page).getByTestId("insurance-renewals-search").fill("hospicash");
  await main(page).getByTestId("insurance-renewals-submit").click();
  await expect(table.getByTestId(/^insurance-renewals-row-/)).toHaveCount(1, outcomeTimeout);
  await expect(table).toContainText("Meera Patel");
  await expect(table).toContainText("₹1,840.00");
  await expect(table).toContainText("Renewed");

  // Search with no match.
  await main(page).getByTestId("insurance-renewals-search").fill("zzz-no-such-policy");
  await main(page).getByTestId("insurance-renewals-submit").click();
  await expect(main(page).getByTestId("insurance-renewals-empty")).toBeVisible(outcomeTimeout);

  // Status filter with the search cleared.
  await main(page).getByTestId("insurance-renewals-search").fill("");
  await main(page).getByTestId("insurance-renewals-submit").click();
  await expect(table.getByTestId(/^insurance-renewals-row-/)).toHaveCount(5, outcomeTimeout);
  await pickStatus(page, "overdue");
  await expect(table.getByTestId(/^insurance-renewals-row-/)).toHaveCount(1, outcomeTimeout);
  await expect(table).toContainText("Shop insurance");
  await pickStatus(page, "due");
  await expect(table.getByTestId(/^insurance-renewals-row-/)).toHaveCount(3, outcomeTimeout);
  await expect(table).not.toContainText("Hospicash");
});

test("pays a LIC premium and shows the invoice and wallet debit", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openInsurance(page);
  const number = policyNumber("07");

  // Validation before any lookup.
  await next(page).click();
  await expect(main(page).getByTestId("insurance-lic-feedback-policy-number")).toBeVisible();
  await expect(main(page).getByTestId("insurance-lic-feedback-email")).toBeVisible();
  await expect(main(page).getByTestId("insurance-lic-feedback-date-of-birth")).toBeVisible();

  await review(page, number);
  await expect(main(page).getByText("₹1,250.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹5.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹1,255.00", { exact: true })).toBeVisible();

  // The TPIN is required, and a wrong one is refused without a debit.
  await main(page).getByTestId("insurance-lic-submit").click();
  await expect(main(page).getByTestId("insurance-lic-tpin-error")).toBeVisible();
  await main(page).getByTestId("insurance-lic-tpin").fill("000000");
  await main(page).getByTestId("insurance-lic-submit").click();
  await expect(
    main(page)
      .getByTestId("insurance-lic-error")
      .or(main(page).getByTestId("insurance-lic-tpin-error"))
      .first(),
  ).toBeVisible(outcomeTimeout);
  await expect(page.getByTestId(/^insurance-outcome-(pending|success|failed)$/)).toHaveCount(0);
  expect(await readBalance(page)).toBe(before);

  await payWithTpin(page, credentials);
  const result = page.getByTestId("insurance-outcome-success");
  await expect(result).toBeVisible(outcomeTimeout);
  await expectBalance(page, before - PREMIUM - FEE);
  await result.getByTestId("insurance-outcome-success-invoice").click();
  const receipt = page.getByTestId("payment-receipt");
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹1,255.00").first()).toBeVisible();
  await expect(receipt.getByText(number)).toBeVisible();
  await expect(receipt.getByText(/^LIC-/)).toBeVisible();
  await receipt.getByTestId("payment-receipt-close").click();
  await expect(receipt).toBeHidden();

  // Statement line.
  await page.goto("/statement");
  await expect(
    main(page)
      .getByText(/LIC premium/)
      .first(),
  ).toBeVisible(outcomeTimeout);

  // Today and the shared Reports page list the payment; the invoice reopens from the row.
  await openInsurance(page, "today");
  const todayRow = main(page)
    .getByTestId("insurance-today-list")
    .getByTestId(/^insurance-today-row-/)
    .filter({ hasText: number });
  await expect(todayRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(todayRow).toContainText("₹5.00");
  await expect(todayRow).toContainText("₹1,255.00");
  await todayRow.getByTestId(/^insurance-today-details-/).click();
  await expect(page.getByTestId("payment-receipt")).toBeVisible();
  await page.getByTestId("payment-receipt-close").click();
  await expect(page.getByTestId("payment-receipt")).toBeHidden();

  await main(page).getByTestId("insurance-reports-link").click();
  await expect(page).toHaveURL(/\/reports\?service=insurance/);
  const reportRow = main(page)
    .getByRole("table", { name: "Report" })
    .getByRole("row")
    .filter({ hasText: number });
  await expect(reportRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(reportRow).toContainText("₹5.00");
  await expect(reportRow).toContainText("₹1,255.00");
  await reportRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByTestId("payment-receipt")).toBeVisible();
  await page.getByTestId("payment-receipt-close").click();
  await expect(page.getByTestId("payment-receipt")).toBeHidden();

  // Paying the same policy again is refused at the lookup.
  await openInsurance(page);
  await fetchPolicy(page, number);
  const duplicateDialog = page.getByTestId("insurance-lic-error");
  await expect(duplicateDialog.getByText("This LIC premium has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
});

test("a pending LIC payment resolves to success and debits once", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openInsurance(page);
  const number = policyNumber("02");
  await review(page, number);
  await payWithTpin(page, credentials);

  const pending = page.getByTestId("insurance-outcome-pending");
  await expect(pending).toBeVisible(outcomeTimeout);
  const result = page.getByTestId("insurance-outcome-success");
  // The available balance may already reflect the hold; assert the settled debit.
  await expect(result).toBeVisible({ timeout: 45_000 });
  await expectBalance(page, before - PREMIUM - FEE);
  await result.getByTestId(/^insurance-outcome-.*-done$/).click();

  // The same policy cannot be paid again.
  await fetchPolicy(page, number);
  const duplicateDialog = page.getByTestId("insurance-lic-error");
  await expect(duplicateDialog.getByText("This LIC premium has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
});

test("shows LIC declines, missing policies and already-paid premiums", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);
  await openInsurance(page);

  // 03: no such policy.
  await fetchPolicy(page, policyNumber("03"));
  const missingDialog = page.getByTestId("insurance-lic-error");
  await expect(
    missingDialog.getByText("No LIC policy matches these details. Check them and try again."),
  ).toBeVisible(outcomeTimeout);
  await page
    .getByRole("alertdialog", { name: "Request failed" })
    .getByRole("button", { name: "Close" })
    .click();

  // 04: already paid, refused at the lookup.
  await main(page).getByTestId("insurance-lic-policy-number").fill(policyNumber("04"));
  await next(page).click();
  const paidDialog = page.getByTestId("insurance-lic-error");
  await expect(paidDialog.getByText("This LIC premium has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
  await page
    .getByRole("alertdialog", { name: "Request failed" })
    .getByRole("button", { name: "Close" })
    .click();

  // 01: LIC declines after the TPIN.
  await main(page).getByTestId("insurance-lic-policy-number").fill(policyNumber("01"));
  await next(page).click();
  await expect(main(page).getByTestId("insurance-lic")).toContainText(
    "Simulated LIC customer",
    outcomeTimeout,
  );
  await next(page).click();
  await expect(main(page).getByTestId("insurance-lic-review")).toBeVisible(outcomeTimeout);
  await payWithTpin(page, credentials);
  const result = page.getByTestId("insurance-outcome-failed");
  await expect(result).toBeVisible(outcomeTimeout);
  await expect(
    result.getByText(
      /LIC declined this payment\.|The partner bank or operator declined this request\./,
    ),
  ).toBeVisible();
  await result.getByTestId(/^insurance-outcome-.*-done$/).click();

  // Today lists successful payments only. The declined premium does not debit the wallet.
  expect(await readBalance(page)).toBe(before);
  await openInsurance(page, "today");
  await expect(main(page).getByTestId("insurance-today-empty")).toBeVisible(outcomeTimeout);
});
