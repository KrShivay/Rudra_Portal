import { expect, test as base, type Page } from "@playwright/test";
import { apiUrl, fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { agentId, signInAgent, simPost, type Credentials } from "../support/session";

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
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);

async function readBalance(page: Page) {
  await expect(balanceChip(page)).toBeVisible(outcomeTimeout);
  const label = await balanceChip(page).getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error("Unexpected wallet balance label");
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

async function openUpi(page: Page) {
  await page.goto("/upi");
  await expect(main(page).getByRole("heading", { name: "UPI cash withdrawal" })).toBeVisible();
}

async function review(page: Page, mobile: string, amount: string) {
  await main(page).getByLabel("Customer mobile number").fill(mobile);
  await main(page).getByLabel("Amount (₹)").fill(amount);
  await main(page).getByRole("button", { name: "Review", exact: true }).click();
  await expect(main(page).getByRole("heading", { name: "Review withdrawal" })).toBeVisible();
}

async function generate(page: Page) {
  await main(page)
    .getByLabel(/^The customer agrees to withdraw/)
    .check();
  await main(page).getByRole("button", { name: "Generate QR", exact: true }).click();
}

async function startQr(page: Page, mobile: string, amount: string) {
  await review(page, mobile, amount);
  await generate(page);
  await expect(main(page).getByRole("img", { name: /^UPI QR code for/ })).toBeVisible();
  await expect(main(page).getByText("Waiting for payment").first()).toBeVisible();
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

test("collects a UPI QR cash withdrawal and credits the wallet", async ({ page }) => {
  const before = await readBalance(page);
  await openUpi(page);
  const limits = main(page).getByRole("region", { name: "Service overview" });
  await expect(limits.getByText("₹100.00", { exact: true })).toBeVisible();
  await expect(limits.getByText("₹5,000.00", { exact: true }).first()).toBeVisible();

  // Validation and quick amounts.
  await main(page).getByRole("button", { name: "Review", exact: true }).click();
  await expect(
    main(page).getByText("Enter a 10-digit mobile number starting with 6, 7, 8 or 9."),
  ).toBeVisible();
  await expect(main(page).getByText(/^Enter an amount from ₹100\.00 to ₹5,000\.00/)).toBeVisible();
  // A number starting with 5 is not accepted into the field.
  await main(page).getByLabel("Customer mobile number").fill("5123456789");
  await expect(main(page).getByLabel("Customer mobile number")).toHaveValue("");
  await main(page).getByLabel("Customer mobile number").fill("9876543210");
  await main(page).getByLabel("Amount (₹)").fill("150");
  await main(page).getByRole("button", { name: "Review", exact: true }).click();
  await expect(main(page).getByText(/^Enter an amount from ₹100\.00/)).toBeVisible();
  const quick = main(page).getByRole("group", { name: "Quick amounts" });
  for (const [label, value] of [
    ["₹100.00", "100"],
    ["₹500.00", "500"],
    ["₹1,000.00", "1000"],
    ["₹2,000.00", "2000"],
    ["₹5,000.00", "5000"],
  ] as const) {
    await quick.getByRole("button", { name: label, exact: true }).click();
    await expect(main(page).getByLabel("Amount (₹)")).toHaveValue(value);
  }

  // Quote: fee 0.5% (2.50), commission 0.3% (1.50), credit = payable + commission.
  await quick.getByRole("button", { name: "₹500.00", exact: true }).click();
  await main(page).getByRole("button", { name: "Review", exact: true }).click();
  await expect(main(page).getByRole("heading", { name: "Review withdrawal" })).toBeVisible();
  await expect(main(page).getByText("₹502.50", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹504.00", { exact: true })).toBeVisible();
  const generateButton = main(page).getByRole("button", { name: "Generate QR", exact: true });
  await expect(generateButton).toBeDisabled();
  await generate(page);

  await expect(main(page).getByRole("img", { name: "UPI QR code for ₹502.50" })).toBeVisible();
  await expect(main(page).getByRole("timer")).toContainText(/^Expires in/);
  await expect(main(page).getByText("Waiting for payment").first()).toBeVisible();
  await expect(
    main(page).getByText("Payment received. Give ₹500.00 cash to the customer.", { exact: false }),
  ).toBeVisible(outcomeTimeout);
  await expect(
    main(page).getByText("UPI collection completed. Your wallet has been credited."),
  ).toBeVisible();
  await expect(main(page).getByText(/UPI[0-9]{12}/)).toBeVisible();
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before + 50_400)}`,
    outcomeTimeout,
  );

  await main(page).getByRole("button", { name: "View receipt" }).click();
  const receipt = page.getByRole("dialog", { name: "UPI cash withdrawal" });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹504.00", { exact: true })).toBeVisible();
  await receipt.getByRole("button", { name: "Close" }).click();
  await expect(receipt).toBeHidden();

  // Statement: two credit lines (collected amount with fee, then commission).
  await page.goto("/statement");
  await expect(main(page).getByText("UPI cash withdrawal", { exact: true }).first()).toBeVisible(
    outcomeTimeout,
  );
  await expect(main(page).getByText("UPI cash withdrawal commission").first()).toBeVisible();

  // History tab: the collection is listed as Paid and the receipt reopens from its row.
  await openUpi(page);
  await main(page).getByRole("tab", { name: "History" }).click();
  const table = main(page).getByRole("table", { name: "UPI withdrawal history" });
  const row = table.getByRole("row").filter({ hasText: "9876543210" }).first(); // newest first; earlier runs may remain
  await expect(row).toContainText("Paid");
  await expect(row).toContainText("₹500.00");
  await row.getByRole("button", { name: "Receipt" }).click();
  await expect(main(page).getByText("Payment received. Give ₹500.00 cash")).toBeVisible();
  await main(page).getByRole("button", { name: "View receipt" }).click();
  await expect(page.getByRole("dialog", { name: "UPI cash withdrawal" })).toBeVisible();
});

test("expired, declined, cancelled and late-paid QR", async ({ page }) => {
  const before = await readBalance(page);
  const id = await agentId(page, apiUrl());
  await openUpi(page);

  // Mobile ending 00 with a short validity: the QR expires and nothing is credited.
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "expire", validitySeconds: 10 });
  await startQr(page, "9876543200", "100");
  await expect(main(page).getByText("The QR expired. Do not give cash.")).toBeVisible(
    outcomeTimeout,
  );
  await expect(main(page).getByRole("button", { name: "Cancel QR" })).toHaveCount(0);
  await main(page).getByRole("button", { name: "Start again" }).click();
  await expect(main(page).getByLabel("Customer mobile number")).toBeVisible();

  // Mobile ending 01: the bank declines after about 8 seconds.
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "default" });
  await startQr(page, "9876543201", "200");
  await expect(main(page).getByText("Payment failed. Do not give cash.")).toBeVisible(
    outcomeTimeout,
  );
  await expect(main(page).getByText("UPI collection failed.")).toBeVisible();
  await main(page).getByRole("button", { name: "Start again" }).click();

  // Late payment (as for mobile ending 02, with a short validity): refunded, wallet untouched.
  await simPost("/_sim/upi/scenario", {
    agentId: id,
    scenario: "late_payment",
    validitySeconds: 8,
  });
  await startQr(page, "9876543202", "300");
  await expect(main(page).getByText("Paid after the QR expired. Do not give cash.")).toBeVisible({
    timeout: 45_000,
  });
  await expect(
    main(page).getByText("Payment arrived after the QR expired and was refunded to the customer."),
  ).toBeVisible();
  await main(page).getByRole("button", { name: "Start again" }).click();

  // Late payment credited to the wallet.
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "late_credit", validitySeconds: 8 });
  await startQr(page, "9876543203", "100");
  await expect(main(page).getByText("Paid after the QR expired.", { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(
    main(page).getByText("Payment arrived after the QR expired and was credited to your wallet."),
  ).toBeVisible();
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before + 10_050)}`,
    outcomeTimeout,
  );
  await main(page).getByRole("button", { name: "Start again" }).click();

  // Cancel a pending QR; a second QR for the same mobile and amount is refused while pending.
  // A fresh mobile, so a QR left pending by an earlier run cannot collide.
  const pendingMobile = `98${String(Date.now()).slice(-6)}55`;
  await simPost("/_sim/upi/scenario", { agentId: id, scenario: "expire" });
  await startQr(page, pendingMobile, "100");
  await main(page).getByRole("button", { name: "Cancel QR" }).click();
  await expect(main(page).getByText("The QR was cancelled.")).toBeVisible();
  await main(page).getByRole("button", { name: "Start again" }).click();
  await startQr(page, pendingMobile, "100");
  // A second screen (same session) tries the same mobile and amount.
  const second = await page.context().newPage();
  await openUpi(second);
  await review(second, pendingMobile, "100");
  await generate(second);
  const duplicateDialog = second.getByRole("alertdialog", { name: "Request failed" });
  await expect(
    duplicateDialog.getByText(
      "A QR for this customer and amount is already waiting for payment. Use the existing QR.",
    ),
  ).toBeVisible();
  await duplicateDialog.getByRole("button", { name: "Close" }).click();
  await second.close();
  await main(page).getByRole("button", { name: "Cancel QR" }).click();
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
    await expect(main(page).getByText("UPI cash withdrawal unavailable")).toBeVisible({
      timeout: 1000,
    });
  }).toPass(outcomeTimeout);
  const refused = await page.request.get(`${apiUrl()}/v1/upi/limits`);
  expect(refused.status()).toBe(403);
  expect((await refused.json()).code ?? JSON.stringify(await refused.json())).toContain(
    "UPI_SERVICE_DISABLED",
  );
});
