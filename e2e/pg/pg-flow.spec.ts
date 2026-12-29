import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { credential, signInAgent, type Credentials } from "../support/session";
import { expectBalance, money, readBalance } from "../support/wallet";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const outcomeTimeout = { timeout: 30_000 };
const collect = (page: Page) => page.getByTestId("pg-collect-panel");
const hostedConfirm = (page: Page) => page.locator('form[method="post"] button');
const outcome = (page: Page, state: string) => page.getByTestId(`pg-payment-outcome-${state}`);

async function openPg(page: Page, tab: string) {
  await page.goto(`/pg?tab=${tab}`);
  await expect(page.getByTestId("pg-header-title")).toBeVisible(outcomeTimeout);
}

async function fillPayment(page: Page, amount: string, method: "card" | "net-banking") {
  await openPg(page, "later");
  const panel = collect(page);
  await panel.getByTestId("pg-collect-mobile").fill("9876543210");
  if (method === "card") {
    await panel.getByTestId("pg-collect-bin").fill("400000");
    await panel.getByTestId("pg-collect-biller").click();
    await page.getByTestId("pg-collect-biller-other").click();
    await panel.getByTestId("pg-collect-last-four").fill("1234");
  } else {
    await panel.getByTestId("pg-collect-method").click();
    await page.getByTestId("pg-collect-method-net-banking").click();
  }
  await panel.getByTestId("pg-collect-category").click();
  await page.getByTestId("pg-collect-category-travel").click();
  await panel.getByTestId("pg-collect-amount").fill(amount);
}

async function quotePayment(page: Page) {
  await collect(page).getByTestId("pg-collect-review").click();
  await expect(collect(page).getByTestId("pg-collect-quote")).toBeVisible(outcomeTimeout);
}

async function confirmPin(page: Page, id: string, credentials: Credentials) {
  await page.getByTestId(`${id}-input`).fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await page.getByTestId(`${id}-confirm`).click();
}

async function openHosted(page: Page, credentials: Credentials) {
  await collect(page).getByTestId("pg-collect-checkout").click();
  const response = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" && new URL(res.url()).pathname === "/portal/pg/v1/sessions",
    outcomeTimeout,
  );
  await confirmPin(page, "pg-collect-tpin", credentials);
  const session = await response;
  expect(session.ok()).toBe(true);
  const { id } = (await session.json()) as { id: string };
  await page.waitForURL(/\/_sim\/pg\/hosted\//, outcomeTimeout);
  await expect(hostedConfirm(page)).toBeVisible();
  return id;
}

async function confirmHosted(page: Page) {
  await hostedConfirm(page).click();
  await page.waitForURL(/\/pg\/return\?id=/, outcomeTimeout);
}

async function readPgBalance(page: Page) {
  await openPg(page, "wallet");
  await page.getByTestId("pg-wallet-balance-toggle").click();
  const text =
    (await page.getByTestId("pg-wallet-balance-amount").textContent(outcomeTimeout))?.trim() ?? "";
  const match = /^₹([\d,]+)\.(\d{2})$/.exec(text);
  if (!match) throw new Error(`Unexpected PG wallet balance text: ${text}`);
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

async function expectPgBalance(page: Page, amount: number) {
  await openPg(page, "wallet");
  await page.getByTestId("pg-wallet-balance-toggle").click();
  await expect(page.getByTestId("pg-wallet-balance-amount")).toHaveText(
    money(amount),
    outcomeTimeout,
  );
}

test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ page, credentials }) => {
  await resetFixtures();
  await signInAgent(page, credentials, fixtures.ready);
});

test("collects a card payment, credits the PG wallet, and reopens the receipt", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);
  const pgBefore = await readPgBalance(page);
  await fillPayment(page, "999", "card");
  const panel = collect(page);
  const bin = panel.getByTestId("pg-collect-bin");
  const review = panel.getByTestId("pg-collect-review");
  await expect(panel.getByTestId("pg-collect-category")).toHaveAccessibleDescription(
    `${money(100_000)} – ${money(1_500_000)}`,
  );

  await bin.fill("40000");
  await review.click();
  await expect(panel.getByTestId("pg-collect-bin-error")).toBeVisible();
  await bin.fill("40000099");
  await expect(bin).toHaveValue("400000");
  await review.click();
  await expect(panel.getByTestId("pg-collect-amount-error")).toBeVisible();

  await panel.getByTestId("pg-collect-amount").fill("1000");
  await bin.fill("123456");
  await review.click();
  await expect(panel.getByTestId("pg-collect-bin-error")).toBeVisible(outcomeTimeout);
  await bin.fill("400000");
  await quotePayment(page);
  const quote = panel.getByTestId("pg-collect-quote");
  await expect(quote).toContainText(money(100_000));
  await expect(quote).toContainText(money(500));
  await expect(quote).toContainText(money(99_500));

  const id = await openHosted(page, credentials);
  await confirmHosted(page);
  const success = outcome(page, "success");
  await expect(success).toContainText(id, outcomeTimeout);
  await success.getByTestId("pg-payment-outcome-success-receipt").click();
  const receipt = page.getByTestId("payment-receipt");
  await expect(receipt).toContainText(money(100_000));
  await receipt.getByTestId("payment-receipt-close").click();
  await expect(receipt).toBeHidden();
  await success.getByTestId("pg-payment-outcome-success-close").click();
  const row = page.getByTestId(`pg-today-row-${id}`);
  await expect(row).toContainText(money(100_000), outcomeTimeout);
  await row.getByTestId(`pg-today-receipt-${id}`).click();
  await expect(receipt).toContainText(id);
  await receipt.getByTestId("payment-receipt-close").click();

  await page.goto("/reports?service=pg");
  await expect(page).toHaveURL(/\/reports\?service=pg/);
  const report = page.getByRole("row").filter({ has: page.getByTitle(id, { exact: true }) });
  await expect(report).toContainText(money(100_000), outcomeTimeout);
  await report.getByRole("button", { name: "Invoice", exact: true }).click();
  await expect(receipt).toContainText(id);
  await receipt.getByTestId("payment-receipt-close").click();
  await expectBalance(page, before);
  await expectPgBalance(page, pgBefore + 99_500);
});

test("the hosted page returns the browser to the portal after confirming", async ({
  page,
  credentials,
}) => {
  await fillPayment(page, "1000", "card");
  await quotePayment(page);
  const id = await openHosted(page, credentials);
  await confirmHosted(page);
  await expect(outcome(page, "success")).toContainText(id, outcomeTimeout);
});

test("net banking progresses from pending and leaves declined and expired payments uncredited", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);
  const pgBefore = await readPgBalance(page);
  await fillPayment(page, "1002", "net-banking");
  await quotePayment(page);
  await expect(collect(page).getByTestId("pg-collect-quote")).toContainText(money(100_200));
  await openHosted(page, credentials);
  await confirmHosted(page);
  await expect(outcome(page, "pending")).toBeVisible(outcomeTimeout);
  await expect(outcome(page, "success")).toBeVisible({ timeout: 45_000 });

  for (const [amount, state] of [
    ["1001", "failed"],
    ["1003", "expired"],
  ] as const) {
    await fillPayment(page, amount, "net-banking");
    await quotePayment(page);
    await openHosted(page, credentials);
    await confirmHosted(page);
    await expect(outcome(page, state)).toBeVisible({ timeout: 45_000 });
    await expect(
      outcome(page, state).getByTestId(`pg-payment-outcome-${state}-receipt`),
    ).toHaveCount(0);
  }

  await expectBalance(page, before);
  await expectPgBalance(page, pgBefore + 99_198);
});

test("verifies a bank account and settles PG wallet funds to it", async ({ page, credentials }) => {
  const before = await readBalance(page);
  const pgBefore = await readPgBalance(page);
  await fillPayment(page, "1000", "card");
  await quotePayment(page);
  await openHosted(page, credentials);
  await confirmHosted(page);
  await expect(outcome(page, "success")).toBeVisible(outcomeTimeout);

  await openPg(page, "settle");
  await expect(page.getByTestId("pg-settlement-empty")).toBeVisible(outcomeTimeout);
  await page.getByTestId("pg-settlement-add-account").click();
  await page.getByTestId("pg-account-ifsc").fill("FICT0000001");
  await page.getByTestId("pg-account-lookup").click();
  await expect(page.getByTestId("pg-account-bank")).toBeVisible(outcomeTimeout);
  await page.getByTestId("pg-account-number").fill("730012340001");
  await page.getByTestId("pg-account-type").click();
  await page.getByTestId("pg-account-type-savings").click();
  await page.getByTestId("pg-account-verify").click();
  await page.getByTestId("pg-account-confirm").click();
  await confirmPin(page, "pg-account-tpin", credentials);
  await expect(page.getByTestId("pg-account-tpin")).toBeHidden(outcomeTimeout);

  await openPg(page, "settle");
  await page.getByTestId("pg-settlement-account").click();
  await page.getByTestId("pg-settlement-account-option-1").click();
  await page.getByTestId("pg-settlement-amount").fill("100");
  await page.getByTestId("pg-settlement-review").click();
  await page.getByTestId("pg-settlement-confirm").click();
  await confirmPin(page, "pg-settlement-tpin", credentials);
  const settled = page.getByTestId("pg-settlement-outcome");
  await expect(settled).toContainText("730012340001", outcomeTimeout);
  await settled.getByTestId("pg-settlement-outcome-action-0").click();
  await expectBalance(page, before);
  await expectPgBalance(page, pgBefore + 89_382);
});
