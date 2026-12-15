import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { credential, signInAgent, type Credentials } from "../support/session";

// Needs the `ready` fixture agent (entitlement `pg`, enabled by deploy/local/fixtures.sh), its
// wallet, and the Core simulator hosted test page on http://127.0.0.1:3201.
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

async function readBalance(page: Page) {
  await expect(balanceChip(page)).toBeVisible(outcomeTimeout);
  const label = await balanceChip(page).getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error("Unexpected wallet balance label");
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

async function openPg(page: Page, tab?: string) {
  await page.goto(tab ? `/pg?tab=${tab}` : "/pg");
  await expect(main(page).getByRole("heading", { name: "Card payments" })).toBeVisible(
    outcomeTimeout,
  );
}

async function pick(page: Page, label: string, option: string) {
  await main(page)
    .getByRole("button", { name: new RegExp(`^${label}`) })
    .click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function addAccount(page: Page, name: string, number: string) {
  await openPg(page, "accounts");
  await main(page).getByLabel("Account holder name").fill(name);
  await main(page).getByLabel("Account number").fill(number);
  await main(page).getByLabel("IFSC").fill("HDFC0001234");
  await main(page).getByRole("button", { name: "Request verification OTP" }).click();
  await expect(main(page).getByRole("heading", { name: "Verify beneficiary" })).toBeVisible();
}

async function verifyAccount(page: Page, otp: string) {
  await main(page).getByLabel("Beneficiary OTP").fill(otp);
  await main(page).getByRole("button", { name: "Confirm", exact: true }).click();
}

// Walks the Collect steps to the review page. `destination` is the option label.
async function collect(
  page: Page,
  options: {
    amount: string;
    method?: "Card" | "Net banking";
    bin?: string;
    destination: "Agent wallet" | "Bank account";
    account?: string;
  },
) {
  await openPg(page);
  await expect(main(page).getByRole("heading", { name: "Payment method" })).toBeVisible();
  if (options.method === "Net banking") await pick(page, "Method", "Net banking");
  else
    await main(page)
      .getByLabel("First 6–8 digits of the card")
      .fill(options.bin ?? "400000");
  await next(page).click();
  await main(page).getByLabel("Amount (₹)").fill(options.amount);
  await pick(page, "Settlement destination", options.destination);
  if (options.account) {
    await main(page).getByLabel("Settlement account").click();
    await page.getByRole("option", { name: options.account }).click();
  }
  await next(page).click();
  await expect(main(page).getByRole("heading", { name: "Review and confirm" })).toBeVisible();
}

// Submits the TPIN and lands on the simulator hosted page. Returns the payment id.
async function pay(page: Page, credentials: Credentials) {
  await main(page).getByLabel("TPIN").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  let id = "";
  await page.route("**/v1/pg/sessions", async (route) => {
    const response = await route.fetch();
    id = ((await response.json()) as { id: string }).id;
    await route.fulfill({ response });
  });
  await main(page).getByRole("button", { name: "Open payment gateway" }).click();
  await page.waitForURL(/\/_sim\/pg\/hosted\//, outcomeTimeout);
  await expect(page.getByRole("heading", { name: "Simulated payment gateway" })).toBeVisible();
  await page.unroute("**/v1/pg/sessions");
  expect(id).not.toBe("");
  return id;
}

// Confirms on the hosted page and opens the return page. The hosted page's own redirect is
// blocked by its CSP (see the fixme test below), so the return page is opened directly.
async function confirmHosted(page: Page, id: string) {
  const sent = page.waitForRequest(
    (request) => request.url().includes("/_sim/pg/hosted/") && request.method() === "POST",
    outcomeTimeout,
  );
  await page.getByRole("button", { name: "Confirm test payment" }).click();
  await sent;
  // The blocked redirect gives no response event; the local simulator answers within milliseconds.
  await page.waitForTimeout(1000);
  await page.goto(`/pg/return?id=${id}`);
  await expect(main(page).getByRole("heading", { name: "Card payments" })).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page, credentials }) => {
  await resetFixtures();
  await signInAgent(page, credentials, fixtures.ready);
});

test("collects a card payment through the hosted gateway and invoices it", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);

  // The dashboard offers the service.
  await expect(main(page).getByText("Card payments").first()).toBeVisible();
  await openPg(page);

  // Limits and fee slabs come from the gateway config.
  const limits = main(page).getByRole("region", { name: "Service overview" });
  await expect(limits.getByText("₹100.00 to ₹50,000.00").first()).toBeVisible();
  await expect(limits.getByText("180 seconds")).toBeVisible();
  await expect(limits.getByText("0.5%")).toBeVisible();
  await expect(limits.getByText("2%")).toBeVisible();

  // BIN lookup accepts 6 to 8 digits only; the field stops at 8.
  await next(page).click();
  await expect(main(page).getByText("Enter the first 6–8 digits of the card.")).toBeVisible();
  await main(page).getByLabel("First 6–8 digits of the card").fill("40000");
  await next(page).click();
  await expect(main(page).getByText("Enter the first 6–8 digits of the card.")).toBeVisible();
  await main(page).getByLabel("First 6–8 digits of the card").fill("1234567890");
  await expect(main(page).getByLabel("First 6–8 digits of the card")).toHaveValue("12345678");
  await next(page).click();
  const binError = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(binError.getByText("This card isn't supported. Try another card.")).toBeVisible(
    outcomeTimeout,
  );
  await binError.getByRole("button", { name: "Close" }).click();
  await main(page).getByLabel("First 6–8 digits of the card").fill("400000");
  await next(page).click();
  await expect(main(page).getByText("Visa debit card")).toBeVisible(outcomeTimeout);

  // Amount validation, then the quote: debit card up to Rs 2,000 pays 0.5% (Rs 2.50 on Rs 500).
  await main(page).getByLabel("Amount (₹)").fill("50");
  await pick(page, "Settlement destination", "Agent wallet");
  await next(page).click();
  await expect(
    main(page).getByText("Enter an amount between ₹100.00 and ₹50,000.00."),
  ).toBeVisible();
  await main(page).getByLabel("Amount (₹)").fill("500");
  await next(page).click();
  await expect(main(page).getByRole("heading", { name: "Review and confirm" })).toBeVisible();
  await expect(main(page).getByText("Visa debit", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹500.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹2.50", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹497.50", { exact: true }).first()).toBeVisible();

  // The TPIN is required before the gateway opens.
  await main(page).getByRole("button", { name: "Open payment gateway" }).click();
  await expect(main(page).getByText("Enter your six-digit TPIN.")).toBeVisible();
  await confirmHosted(page, await pay(page, credentials));

  await expect(main(page).getByText("Payment successful")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("Agent wallet", { exact: true })).toBeVisible();
  await expect(main(page).getByText(/^PG-/)).toBeVisible();
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before + 49_750)}`,
    outcomeTimeout,
  );
  await main(page).getByRole("button", { name: "View receipt" }).click();
  const receipt = page.getByRole("dialog", { name: "Card payments receipt" });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹497.50").first()).toBeVisible();
  await receipt.getByRole("button", { name: "Close" }).click();
  await expect(receipt).toBeHidden();

  // Statement line.
  await page.goto("/statement");
  await expect(main(page).getByText("Card payments").first()).toBeVisible(outcomeTimeout);

  // Today and the shared Reports page list the payment; the invoice reopens from the row.
  await openPg(page, "today");
  const todayRow = main(page)
    .getByRole("table", { name: "Card payment reports" })
    .getByRole("row")
    .filter({ hasText: "Payment successful" })
    .first();
  await expect(todayRow).toContainText("Visa debit");
  await expect(todayRow).toContainText("₹500.00");
  await expect(todayRow).toContainText("₹2.50");
  await todayRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("dialog", { name: "Card payments receipt" })).toBeVisible();
  await page.keyboard.press("Escape");

  await main(page).getByRole("link", { name: "All reports" }).click();
  await expect(page).toHaveURL(/\/reports\?service=pg/);
  const reportRow = main(page)
    .getByRole("table", { name: "Report" })
    .getByRole("row")
    .filter({ hasText: "Successful" })
    .first();
  await expect(reportRow).toContainText("₹500.00", outcomeTimeout);
  await expect(reportRow).toContainText("₹2.50");
  await reportRow.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("dialog", { name: "Card payments receipt" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("the hosted page returns the browser to the portal after confirming", async ({
  page,
  credentials,
}) => {
  await collect(page, { amount: "500", destination: "Agent wallet" });
  await pay(page, credentials);
  await page.getByRole("button", { name: "Confirm test payment" }).click();
  await page.waitForURL(/\/pg\/return\?id=/, outcomeTimeout);
  await expect(main(page).getByText("Payment successful")).toBeVisible(outcomeTimeout);
});

test("net banking pending result, decline and expiry settle nothing wrongly", async ({
  page,
  credentials,
}) => {
  const before = await readBalance(page);

  // Pending (Rs 502): the hosted page confirms, the result turns successful after about 8 seconds.
  await collect(page, { amount: "502", method: "Net banking", destination: "Agent wallet" });
  await expect(
    main(page)
      .getByRole("region", { name: "Payment method" })
      .getByText("Net banking", { exact: true }),
  ).toBeVisible();
  await expect(main(page).getByText("₹5.02", { exact: true })).toBeVisible(); // 1% fee
  await confirmHosted(page, await pay(page, credentials));
  await expect(main(page).getByText("Payment pending")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("Payment successful")).toBeVisible({ timeout: 45_000 });
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before + 49_698)}`,
    outcomeTimeout,
  );

  // Declined (Rs 501): no credit.
  await collect(page, { amount: "501", method: "Net banking", destination: "Agent wallet" });
  await confirmHosted(page, await pay(page, credentials));
  await expect(main(page).getByText("Payment declined")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByRole("button", { name: "View receipt" })).toHaveCount(0);

  // Expired (Rs 503): the hosted page confirms nothing and the session lapses.
  await collect(page, { amount: "503", method: "Net banking", destination: "Agent wallet" });
  await confirmHosted(page, await pay(page, credentials));
  await expect(main(page).getByText("Session expired", { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(main(page).getByRole("button", { name: "View receipt" })).toHaveCount(0);

  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before + 49_698)}`,
  );
});

test("verifies a beneficiary, settles to it, and deactivates it", async ({ page, credentials }) => {
  const before = await readBalance(page);
  await openPg(page, "accounts");
  await expect(main(page).getByText("No settlement accounts")).toBeVisible(outcomeTimeout);

  // Validation, then a wrong OTP, then the right one.
  await main(page).getByRole("button", { name: "Request verification OTP" }).click();
  await expect(
    main(page).getByText("Enter the account holder name, a valid account number and IFSC."),
  ).toBeVisible();
  await addAccount(page, "Asha Verma", "123456789012");
  await verifyAccount(page, "000000");
  await expect(
    main(page).getByText("The OTP is incorrect or has expired. Check it or request a new one."),
  ).toBeVisible();
  await verifyAccount(page, "123456");
  await expect(main(page).getByText("Beneficiary verified.")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("Asha Verma · •••• 9012 · HDFC0001234")).toBeVisible();

  // Net banking Rs 500 settles to the bank account: the wallet is not credited.
  const label = "Asha Verma · •••• 9012";
  await collect(page, {
    amount: "500",
    method: "Net banking",
    destination: "Bank account",
    account: label,
  });
  await expect(main(page).getByText(label).first()).toBeVisible();
  await confirmHosted(page, await pay(page, credentials));
  await expect(main(page).getByText("Payment successful")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("Bank account ending in 9012")).toBeVisible();
  await expect(balanceChip(page)).toHaveAttribute("aria-label", `Balance: ${money(before)}`);

  // Deactivate with the TPIN: Collect no longer offers the account.
  await openPg(page, "accounts");
  await main(page).getByRole("button", { name: "Deactivate" }).click();
  await main(page).getByLabel("TPIN").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await main(page).getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(main(page).getByText("Beneficiary deactivated.")).toBeVisible(outcomeTimeout);
  await expect(main(page).getByText("inactive")).toBeVisible();
  await openPg(page);
  await next(page).click(); // card BIN step: use net banking instead
  await openPg(page);
  await pick(page, "Method", "Net banking");
  await next(page).click();
  await main(page).getByLabel("Amount (₹)").fill("500");
  await pick(page, "Settlement destination", "Bank account");
  await main(page).getByLabel("Settlement account").click();
  await expect(page.getByRole("option", { name: /Asha Verma/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(
    main(page).getByRole("link", { name: "Add and verify a beneficiary" }),
  ).toBeVisible();

  // Activate again with the TPIN.
  await openPg(page, "accounts");
  await main(page).getByRole("button", { name: "Activate" }).click();
  await main(page).getByLabel("TPIN").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await main(page).getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(main(page).getByText("Beneficiary activated.")).toBeVisible(outcomeTimeout);
});
