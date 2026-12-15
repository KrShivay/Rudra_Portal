import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";
import { credential, signInAgent, type Credentials } from "../support/session";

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
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);
const next = (page: Page) => main(page).getByRole("button", { name: "Next", exact: true });
const policyNumber = (suffix: string) => `${Date.now()}${suffix}`;
const PREMIUM = 125_000;
const FEE = 500;

async function readBalance(page: Page) {
  await expect(balanceChip(page)).toBeVisible(outcomeTimeout);
  const label = await balanceChip(page).getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error("Unexpected wallet balance label");
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

async function openInsurance(page: Page, tab?: string) {
  await page.goto(tab ? `/insurance?tab=${tab}` : "/insurance");
  await expect(main(page).getByRole("heading", { name: "Insurance & LIC" })).toBeVisible(
    outcomeTimeout,
  );
}

async function pick(page: Page, label: string, option: string) {
  await main(page)
    .getByRole("button", { name: new RegExp(`^${label}`) })
    .click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

// Policy details step through to the result of the fetch.
async function fetchPolicy(page: Page, number: string) {
  await main(page).getByLabel("Policy number").fill(number);
  await main(page).getByLabel("Policyholder email").fill("holder@example.com");
  await main(page).getByLabel("Policyholder date of birth").fill("1985-04-12");
  await next(page).click();
}

// From the fetched policy through the fee review.
async function review(page: Page, number: string) {
  await fetchPolicy(page, number);
  await expect(main(page).getByText("Simulated LIC customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
}

async function payWithTpin(page: Page, credentials: Credentials) {
  await main(page).getByLabel("TPIN").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await main(page).getByRole("button", { name: "Pay premium" }).click();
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
  await expect(main(page).getByRole("heading", { name: "Insurance & LIC" })).toBeVisible(
    outcomeTimeout,
  );

  await main(page).getByRole("tab", { name: "Renewals" }).click();
  const table = main(page).getByRole("table", { name: "Insurance renewal report" });
  await expect(table.getByRole("row")).toHaveCount(6, outcomeTimeout); // header + 5 fixtures
  await expect(table).toContainText("Two-wheeler");
  await expect(table).toContainText("Hospicash");

  // Search by product.
  await main(page).getByLabel("Search renewals").fill("hospicash");
  await main(page).getByRole("button", { name: "Search", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(2, outcomeTimeout);
  await expect(table).toContainText("Meera Patel");
  await expect(table).toContainText("₹1,840.00");
  await expect(table).toContainText("Renewed");

  // Search with no match.
  await main(page).getByLabel("Search renewals").fill("zzz-no-such-policy");
  await main(page).getByRole("button", { name: "Search", exact: true }).click();
  await expect(main(page).getByText("No matching renewals")).toBeVisible(outcomeTimeout);

  // Status filter with the search cleared.
  await main(page).getByLabel("Search renewals").fill("");
  await main(page).getByRole("button", { name: "Search", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(6, outcomeTimeout);
  await pick(page, "Status", "Overdue");
  await expect(table.getByRole("row")).toHaveCount(2, outcomeTimeout);
  await expect(table).toContainText("Shop insurance");
  await pick(page, "Status", "Due");
  await expect(table.getByRole("row")).toHaveCount(4, outcomeTimeout);
  await expect(table).not.toContainText("Hospicash");
});

test("pays a LIC premium and shows the invoice and wallet debit", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openInsurance(page);
  const number = policyNumber("07");

  // Validation before any lookup.
  await next(page).click();
  await expect(main(page).getByText("Enter a 1–20 digit policy number.")).toBeVisible();
  await expect(main(page).getByText("Enter the email address on the policy.")).toBeVisible();
  await expect(main(page).getByText("Enter the date of birth on the policy.")).toBeVisible();

  await review(page, number);
  await expect(main(page).getByText("₹1,250.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹5.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹1,255.00", { exact: true })).toBeVisible();

  // The TPIN is required, and a wrong one is refused without a debit.
  await main(page).getByRole("button", { name: "Pay premium" }).click();
  await expect(main(page).getByText("Enter your six-digit TPIN.")).toBeVisible();
  await main(page).getByLabel("TPIN").fill("000000");
  await main(page).getByRole("button", { name: "Pay premium" }).click();
  await expect(main(page).getByRole("alert")).toBeVisible(outcomeTimeout);
  await expect(page.getByRole("dialog", { name: "LIC premium payment" })).toHaveCount(0);
  expect(await readBalance(page)).toBe(before);

  await payWithTpin(page, credentials);
  const result = page.getByRole("dialog", { name: "LIC premium payment" });
  await expect(result.getByRole("status")).toContainText("Success", outcomeTimeout);
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before - PREMIUM - FEE)}`,
    outcomeTimeout,
  );
  await result.getByRole("button", { name: "Invoice" }).click();
  const receipt = page.getByRole("dialog", { name: "LIC premium receipt" });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹1,255.00").first()).toBeVisible();
  await expect(receipt.getByText(number)).toBeVisible();
  await expect(receipt.getByText(/^LIC-/)).toBeVisible();
  await receipt.getByRole("button", { name: "Close" }).click();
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
    .getByRole("table", { name: "LIC payment reports" })
    .getByRole("row")
    .filter({ hasText: number });
  await expect(todayRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(todayRow).toContainText("₹5.00");
  await expect(todayRow).toContainText("₹1,255.00");
  await expect(todayRow).toContainText("Successful");
  await todayRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("dialog", { name: "LIC premium receipt" })).toBeVisible();
  await page.keyboard.press("Escape");

  await main(page).getByRole("link", { name: "All reports" }).click();
  await expect(page).toHaveURL(/\/reports\?service=insurance/);
  const reportRow = main(page)
    .getByRole("table", { name: "Report" })
    .getByRole("row")
    .filter({ hasText: number });
  await expect(reportRow).toContainText("₹1,250.00", outcomeTimeout);
  await expect(reportRow).toContainText("₹5.00");
  await expect(reportRow).toContainText("₹1,255.00");
  await expect(reportRow).toContainText("Successful");
  await reportRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("dialog", { name: "LIC premium receipt" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Paying the same policy again is refused at the lookup.
  await openInsurance(page);
  await fetchPolicy(page, number);
  const duplicateDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(duplicateDialog.getByText("This LIC premium has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
  await duplicateDialog.getByRole("button", { name: "Close" }).click();
});

test("a pending LIC payment resolves to success and debits once", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openInsurance(page);
  const number = policyNumber("02");
  await review(page, number);
  await payWithTpin(page, credentials);

  const result = page.getByRole("dialog", { name: "LIC premium payment" });
  await expect(result.getByText("Payment is processing.")).toBeVisible(outcomeTimeout);
  // The available balance may already reflect the hold; assert the settled debit.
  await expect(result.getByRole("status")).toContainText("Success", { timeout: 45_000 });
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before - PREMIUM - FEE)}`,
    outcomeTimeout,
  );
  await result.getByRole("button", { name: "Done" }).click();

  // The same policy cannot be paid again.
  await fetchPolicy(page, number);
  const duplicateDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(duplicateDialog.getByText("This LIC premium has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
  await duplicateDialog.getByRole("button", { name: "Close" }).click();
});

test("shows LIC declines, missing policies and already-paid premiums", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);
  await openInsurance(page);

  // 03: no such policy.
  await fetchPolicy(page, policyNumber("03"));
  const missingDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(
    missingDialog.getByText("No LIC policy matches these details. Check them and try again."),
  ).toBeVisible(outcomeTimeout);
  await missingDialog.getByRole("button", { name: "Close" }).click();

  // 04: already paid, refused at the lookup.
  await main(page).getByLabel("Policy number").fill(policyNumber("04"));
  await next(page).click();
  const paidDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(paidDialog.getByText("This LIC premium has already been paid.")).toBeVisible(
    outcomeTimeout,
  );
  await paidDialog.getByRole("button", { name: "Close" }).click();

  // 01: LIC declines after the TPIN.
  await main(page).getByLabel("Policy number").fill(policyNumber("01"));
  await next(page).click();
  await expect(main(page).getByText("Simulated LIC customer")).toBeVisible(outcomeTimeout);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
  await payWithTpin(page, credentials);
  const result = page.getByRole("dialog", { name: "LIC premium payment" });
  await expect(result.getByRole("status")).toContainText("Failed", outcomeTimeout);
  await expect(
    result.getByText(
      /LIC declined this payment\.|The partner bank or operator declined this request\./,
    ),
  ).toBeVisible();
  await result.getByRole("button", { name: "Done" }).click();

  // No wallet debit posts, and the failed payment is listed.
  expect(await readBalance(page)).toBe(before);
  await openInsurance(page, "today");
  await pick(page, "Status", "Failed");
  const rows = main(page).getByRole("table", { name: "LIC payment reports" }).getByRole("row");
  await expect(rows.nth(1)).toContainText("Failed", outcomeTimeout);
  await expect(rows.nth(1)).toContainText("₹1,255.00");
  expect(await readBalance(page)).toBe(before);
});
