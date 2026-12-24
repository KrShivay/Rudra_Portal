import { expect, test as base, type Page } from "@playwright/test";
import { geoHeaders } from "../support/geo";
import { apiUrl, fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { agentId, credential, signInAgent, simPost, type Credentials } from "../support/session";
import { expectBalance, readBalance } from "../support/wallet";

// Needs the `ready` fixture agent (entitlement `upi`, enabled by deploy/local/fixtures.sh), its
// wallet, and the Core simulator control API on http://127.0.0.1:3201.
const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");
const outcomeTimeout = { timeout: 30_000 };

async function openUpi(page: Page) {
  await page.goto("/upi");
  await expect(
    main(page)
      .getByTestId("upi-header-title")
      .filter({ hasText: /^UPI cash withdrawal$/ }),
  ).toBeVisible();
}

async function review(page: Page, mobile: string, amount: string) {
  await main(page).getByTestId("upi-withdraw-mobile").fill(mobile);
  await main(page).getByTestId("upi-withdraw-amount").fill(amount);
  await main(page).getByTestId("upi-withdraw-next").click();
  await expect(
    main(page)
      .getByTestId("upi-withdraw-heading")
      .filter({ hasText: /^Review withdrawal$/ }),
  ).toBeVisible();
}

async function generate(page: Page, credentials: Credentials) {
  await main(page).getByTestId("upi-withdraw-consent").check();
  await main(page).getByTestId("upi-withdraw-submit").click();
  const tpin = page.getByTestId("upi-withdraw-tpin");
  await tpin
    .getByTestId("upi-withdraw-tpin-input")
    .fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await tpin.getByTestId("upi-withdraw-tpin-confirm").click();
}

async function startQr(page: Page, credentials: Credentials, mobile: string, amount: string) {
  await review(page, mobile, amount);
  await generate(page, credentials);
  const qr = main(page).getByTestId("upi-qr-image");
  await expect(qr).toBeVisible();
  await expect(qr).toHaveAccessibleName(/^UPI QR code for/);
  await expect(main(page).getByTestId("upi-qr-status-pending")).toContainText(
    "Waiting for payment",
  );
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page, credentials }) => {
  await resetFixtures();
  await signInAgent(page, credentials, fixtures.ready);
});

test.afterEach(async ({ page }) => {
  await simPost("/_sim/upi/scenario", {
    agentId: await agentId(page, apiUrl()),
    scenario: "default",
  });
});

test("collects a UPI QR cash withdrawal and credits the wallet", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openUpi(page);
  const limits = main(page).getByRole("region", { name: "Service overview" });
  await expect(limits.getByText("₹100.00", { exact: true })).toBeVisible();
  await expect(limits.getByText("₹5,000.00", { exact: true }).first()).toBeVisible();

  // Validation and quick amounts.
  await main(page).getByTestId("upi-withdraw-next").click();
  await expect(main(page).getByText("Enter a 10-digit mobile number")).toBeVisible();
  await expect(main(page).getByText("Enter withdrawal amount")).toBeVisible();
  // A number starting with 5 stays in the field and shows the 6–9 rule at once.
  await main(page).getByTestId("upi-withdraw-mobile").fill("5123456789");
  await expect(main(page).getByTestId("upi-withdraw-mobile")).toHaveValue("5123456789");
  await expect(
    main(page).getByText("Enter a 10-digit mobile number starting with 6, 7, 8 or 9."),
  ).toBeVisible();
  await main(page).getByTestId("upi-withdraw-mobile").fill("9876543210");
  await main(page).getByTestId("upi-withdraw-amount").fill("150");
  await main(page).getByTestId("upi-withdraw-next").click();
  await expect(main(page).getByText(/^Enter an amount from ₹100\.00/)).toBeVisible();
  const quick = main(page).getByTestId("upi-withdraw-quick-amounts");
  for (const [label, value] of [
    ["₹100", "100"],
    ["₹500", "500"],
    ["₹1,000", "1000"],
    ["₹2,000", "2000"],
    ["₹5,000", "5000"],
  ] as const) {
    await quick.getByRole("button", { name: label, exact: true }).click();
    await expect(main(page).getByTestId("upi-withdraw-amount")).toHaveValue(value);
  }

  // Quote: fee 0.5% (2.50), commission 0.3% (1.50), credit = payable + commission.
  await quick.getByRole("button", { name: "₹500", exact: true }).click();
  await main(page).getByTestId("upi-withdraw-next").click();
  await expect(
    main(page)
      .getByTestId("upi-withdraw-heading")
      .filter({ hasText: /^Review withdrawal$/ }),
  ).toBeVisible();
  await expect(main(page).getByText("₹502.50", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹504.00", { exact: true })).toBeVisible();
  await generate(page, credentials);

  const qr = main(page).getByTestId("upi-qr-image");
  await expect(qr).toBeVisible();
  await expect(qr).toHaveAccessibleName("UPI QR code for ₹502.50");
  await expect(main(page).getByTestId("upi-qr-timer")).toContainText(/^Expires in/);
  await expect(main(page).getByTestId("upi-qr-status-pending")).toContainText(
    "Waiting for payment",
  );
  await expect(
    main(page).getByText("Payment received. Give ₹500.00 cash to the customer.", { exact: false }),
  ).toBeVisible(outcomeTimeout);
  await expect(
    main(page).getByText("UPI collection completed. Your wallet has been credited."),
  ).toBeVisible();
  await expect(main(page).getByText(/UPI[0-9]{12}/)).toBeVisible();
  await expectBalance(page, before + 50_400, outcomeTimeout.timeout);

  await main(page).getByTestId("upi-qr-receipt").click();
  const receipt = page.getByTestId("payment-receipt");
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹500.00", { exact: true })).toBeVisible();
  await receipt.getByTestId("payment-receipt-close").click();
  await expect(receipt).toBeHidden();

  // Statement: two credit lines (collected amount with fee, then commission).
  await page.goto("/statement");
  await expect(main(page).getByText("UPI cash withdrawal", { exact: true }).first()).toBeVisible(
    outcomeTimeout,
  );
  await expect(main(page).getByText("UPI cash withdrawal commission").first()).toBeVisible();

  // History tab: the collection is listed as Paid and the receipt reopens from its row.
  await openUpi(page);
  await main(page).getByTestId("upi-navigation-tab-history").click();
  const table = main(page).getByTestId("upi-history-list");
  const row = table
    .getByTestId(/^upi-history-row-/)
    .filter({ hasText: "9876543210" })
    .first(); // newest first; earlier runs may remain
  await expect(row).toContainText(/UPI[0-9]{12}/);
  await expect(row).toContainText("₹500.00");
  await row.getByTestId(/^upi-history-receipt-/).click();
  const reopened = page.getByTestId("payment-receipt");
  await expect(reopened).toBeVisible();
  await expect(reopened.getByText("₹500.00", { exact: true })).toBeVisible();
});

test("expired, declined, cancelled and late-paid QR", async ({ page, credentials }) => {
  const before = await readBalance(page);
  const id = await agentId(page, apiUrl());
  await openUpi(page);

  // Mobile ending 00 with a short validity: the QR expires and nothing is credited.
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "expire", validitySeconds: 10 });
  await startQr(page, credentials, "9876543200", "100");
  await expect(main(page).getByText("The QR expired. Do not give cash.")).toBeVisible(
    outcomeTimeout,
  );
  await expect(main(page).getByTestId("upi-qr-cancel")).toHaveCount(0);
  await main(page).getByTestId("upi-qr-done").click();
  await expect(main(page).getByTestId("upi-withdraw-mobile")).toBeVisible();

  // Mobile ending 01: the bank declines after about 8 seconds.
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "default" });
  await startQr(page, credentials, "9876543201", "200");
  await expect(main(page).getByText("Payment failed. Do not give cash.")).toBeVisible(
    outcomeTimeout,
  );
  await expect(main(page).getByText("UPI collection failed.")).toBeVisible();
  await main(page).getByTestId("upi-qr-done").click();

  // Late payment (as for mobile ending 02, with a short validity): refunded, wallet untouched.
  await simPost("/_sim/upi/scenario", {
    agentId: id,
    scenario: "late_payment",
    validitySeconds: 8,
  });
  await startQr(page, credentials, "9876543202", "300");
  await expect(main(page).getByText("Paid after the QR expired. Do not give cash.")).toBeVisible({
    timeout: 45_000,
  });
  await expect(
    main(page).getByText("Payment arrived after the QR expired and was refunded to the customer."),
  ).toBeVisible();
  await main(page).getByTestId("upi-qr-done").click();

  // Late payment credited to the wallet.
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "late_credit", validitySeconds: 8 });
  await startQr(page, credentials, "9876543203", "100");
  await expect(main(page).getByText("Paid after the QR expired.", { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(
    main(page).getByText("Payment arrived after the QR expired and was credited to your wallet."),
  ).toBeVisible();
  await expectBalance(page, before + 10_050, outcomeTimeout.timeout);
  await main(page).getByTestId("upi-qr-done").click();

  // Cancel a pending QR; a second QR for the same mobile and amount is refused while pending.
  // A fresh mobile, so a QR left pending by an earlier run cannot collide.
  const pendingMobile = `98${String(Date.now()).slice(-6)}55`;
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "expire" });
  await startQr(page, credentials, pendingMobile, "100");
  await main(page).getByTestId("upi-qr-cancel").click();
  await expect(main(page).getByText("The QR was cancelled.")).toBeVisible();
  await main(page).getByTestId("upi-qr-done").click();
  await startQr(page, credentials, pendingMobile, "100");
  // A second screen (same session) tries the same mobile and amount.
  const second = await page.context().newPage();
  await openUpi(second);
  await review(second, pendingMobile, "100");
  await generate(second, credentials);
  await expect(
    main(second)
      .getByTestId("upi-withdraw-error")
      .getByText(
        "A QR for this customer and amount is already waiting for payment. Use the existing QR.",
      ),
  ).toBeVisible();
  await second.close();
  await main(page).getByTestId("upi-qr-cancel").click();
  await expect(main(page).getByText("The QR was cancelled.")).toBeVisible();

  // Service switched off: the page is unavailable and the BFF refuses with 403.
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "disabled" });
  await page.goto("/upi");
  const disabledDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(
    disabledDialog.getByText("UPI cash withdrawal isn't enabled for your account."),
  ).toBeVisible(outcomeTimeout);
  await expect(async () => {
    if (await disabledDialog.isVisible()) {
      await disabledDialog.getByRole("button", { name: "Close" }).click();
    }
    await expect(main(page).getByTestId("upi-withdraw-unavailable")).toBeVisible({
      timeout: 1000,
    });
  }).toPass(outcomeTimeout);
  const refused = await page.request.get(`${apiUrl()}/portal/upi/v1/limits`, {
    headers: geoHeaders(),
  });
  expect(refused.status()).toBe(403);
  expect((await refused.json()).code ?? JSON.stringify(await refused.json())).toContain(
    "UPI_SERVICE_DISABLED",
  );
});
