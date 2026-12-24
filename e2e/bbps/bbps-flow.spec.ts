import { expect, test as base, type Page } from "@playwright/test";
import { geoHeader } from "../support/geo";
import { fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { credential, signInAgent, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const account = "1234567890";
const outcomeTimeout = { timeout: 30_000 };
const main = (page: Page) => page.getByRole("main");
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

test.beforeAll(async () => resetFixtures());

test.beforeEach(async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await main(page).getByTestId("home-service-bbps").click();
  await expect(page).toHaveURL(/\/bbps$/);
});

async function choose(page: Page, categoryCode: string, biller: string) {
  await main(page).getByTestId(`bbps-category-${categoryCode}`).click();
  await main(page).getByTestId("bbps-biller-search").fill(biller);
  await main(page)
    .getByRole("option", { name: new RegExp(`^${biller} `) })
    .click();
  await main(page).getByTestId("bbps-param-0-input").fill(account);
}

async function submit(page: Page, credentials: Credentials, amount: number) {
  await main(page).getByTestId("bbps-stepper-next").click();
  const review = main(page).getByTestId("bbps-breakdown");
  await expect(main(page).getByTestId("bbps-summary-account")).toContainText(
    `•••• ${account.slice(-4)}`,
  );
  await expect(review).toContainText(money.format(amount / 100));
  await main(page).getByTestId("bbps-stepper-submit").click();
  const tpin = page.getByTestId("bbps-tpin");
  await tpin.getByTestId("bbps-tpin-input").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
    ),
    tpin.getByTestId("bbps-tpin-confirm").click(),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; state: string; partnerRef: string | null };
}

test("fetches and pays an exact bill, then opens the receipt and history", async ({
  page,
  credentials,
}) => {
  await choose(page, "electricity", "Cedar Power");
  await main(page).getByTestId("bbps-stepper-next").click();
  await expect(main(page).getByTestId("bbps-bill-summary")).toBeVisible();
  // Exact bills are paid at the fetched amount: shown in Bill details, no amount input.
  await expect(main(page).getByTestId("bbps-bill-amount-chip")).toContainText("₹486.00");
  await expect(main(page).getByTestId("bbps-amount-input")).toHaveCount(0);
  const outcome = await submit(page, credentials, 48_600);
  expect(outcome.state).toBe("success");
  const success = page.getByTestId("bbps-receipt");
  await expect(success).toBeVisible();
  await expect(success.getByText(outcome.partnerRef!, { exact: true })).toBeVisible();
  await success.getByTestId("bbps-receipt-invoice").click();
  const invoice = page.getByTestId("payment-receipt-dialog");
  const receipt = invoice.getByTestId("payment-receipt");
  await expect(receipt).toContainText("Cedar Power");
  await expect(receipt).toContainText("Convenience fee");
  await expect(receipt).toContainText("₹491.00");
  await expect(receipt).toContainText("1234567890");
  await expect(receipt).toContainText(outcome.partnerRef!);
  await expect(receipt).toContainText(outcome.id);
  await expect(invoice.getByTestId("payment-receipt-print")).toBeVisible();
  await expect(invoice.getByTestId("payment-receipt-share")).toBeVisible();
  await invoice.getByTestId("payment-receipt-close").click();
  await success.getByTestId("bbps-receipt-close").click();
  await expect(main(page).getByTestId("bbps-stepper-heading")).toHaveText("Confirm");
  await main(page).getByTestId("bbps-tabs-tab-today").click();
  await expect(page).toHaveURL(/\/bbps\?tab=today$/);
  const today = main(page).getByTestId("bbps-today-panel");
  const row = today.getByTestId(`bbps-today-row-${outcome.id}`);
  await expect(row).toContainText(account);
  await row.getByTestId(`bbps-today-invoice-${outcome.id}`).click();
  await expect(receipt).toContainText(outcome.partnerRef!);

  await page.goto("/bbps/history");
  await expect(page).toHaveURL(/\/bbps\?tab=today$/);
  await expect(main(page).getByTestId("bbps-tabs-tab-today")).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("pays a quick-pay biller without fetching", async ({ page, credentials }) => {
  await choose(page, "broadband", "Spruce Fibre");
  await expect(main(page).getByTestId("bbps-stepper-next")).toHaveText("Review payment");
  await main(page).getByTestId("bbps-amount-input").fill("35.00");
  expect((await submit(page, credentials, 3500)).state).toBe("success");
  const success = page.getByTestId("bbps-receipt");
  await expect(success).toBeVisible();
  await success.getByTestId("bbps-receipt-new").click();
  await expect(main(page).getByTestId("bbps-stepper-heading")).toHaveText("Category");
});

test("rejects an amount above the partial-payment bounds in the UI and API", async ({ page }) => {
  await choose(page, "electricity", "Harbour Electric");
  await main(page).getByTestId("bbps-param-1-select").fill("DIV123");
  await page.getByTestId("bbps-param-1-select-option-1").click();
  const [fetched] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/portal/bbps/v1/bills/fetch",
    ),
    main(page).getByTestId("bbps-stepper-next").click(),
  ]);
  expect(fetched.ok()).toBe(true);
  const bill = (await fetched.json()) as { fetchRef: string; maxAmount: number };
  const excessive = bill.maxAmount + 100;
  await main(page)
    .getByTestId("bbps-amount-input")
    .fill((excessive / 100).toFixed(2));
  await main(page).getByTestId("bbps-stepper-next").click();
  await expect(main(page).getByTestId("bbps-amount-input")).toHaveAttribute("aria-invalid", "true");
  await expect(main(page).getByTestId("bbps-stepper-heading")).toHaveText("Details");
  await expect(
    main(page).locator("#bbps-amount-helper-text", { hasText: /Enter an amount from/ }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const result = await page.evaluate(
    async ({ endpoint, amount, fetchRef, accountNumber, geo }) => {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "portal",
          "x-geo": geo,
        },
        body: JSON.stringify({
          billAmount: amount,
          billerId: "harbour-electric",
          params: { accountNumber, division: "DIV123" },
          fetchRef,
        }),
      });
      return { status: response.status, code: (await response.json()).code };
    },
    {
      endpoint: new URL("/portal/bbps/v1/payments/quote", fetched.url()).href,
      amount: excessive,
      fetchRef: bill.fetchRef,
      accountNumber: account,
      geo: geoHeader(),
    },
  );
  expect(result).toEqual({ status: 422, code: "AMOUNT_NOT_ALLOWED" });
});

test("updates a pending quick payment to failure", async ({ page, credentials }) => {
  await choose(page, "broadband", "Spruce Fibre");
  await main(page).getByTestId("bbps-amount-input").fill("35.12");
  expect((await submit(page, credentials, 3512)).state).toBe("pending");
  const receipt = page.getByTestId("bbps-receipt");
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("The biller declined the payment.", { exact: false })).toBeVisible(
    outcomeTimeout,
  );
  await expect(receipt.getByTestId("bbps-receipt-invoice")).toHaveCount(0);
});
