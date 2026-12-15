import { expect, test as base, type Browser, type Page } from "@playwright/test";
import { apiUrl, baseUrl, fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";
import { agentId, credential, signInAgent, simPost, type Credentials } from "../support/session";

// Needs the `distributor` fixture (sender, four FOS sub-agents, entitlement `network`) and the
// `ready` fixture (a consenting-capable network member, mobile 9999000002), plus the Core
// simulator. Outcomes: recipient mobile ending 01 declined, 02 pending then success; credit
// amounts 99.01 declined, 99.02 pending. Fixture reset clears consent and simulator
// transfers and restores wallets, so every test starts clean. Scenario wallets are seeded through /_sim/wallets.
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
const table = (page: Page) => main(page).getByRole("table", { name: "Network transfers" });

// A second network for inter-network transfers. The simulator derives sub-agent mobiles from the
// manager id; the fixed fixture member is the active recipient that completes normally.
const otherManager = "00000a00-0000-4000-8000-0000000000a1";
const otherMobile = (index: number) =>
  `9${String(parseInt(otherManager.replaceAll("-", "").slice(0, 6), 16) % 90_000).padStart(5, "0")}${String(index + 1).padStart(4, "0")}`;
const otherMember = { id: "00000a00-0000-4000-8000-0000000000a2", mobile: "9876501234" };
const asha = () => otherMobile(0); // ends 01: declined
const bharat = () => otherMobile(1); // ends 02: pending then success

async function readBalance(page: Page) {
  await expect(balanceChip(page)).toBeVisible(outcomeTimeout);
  const label = await balanceChip(page).getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error("Unexpected wallet balance label");
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

async function newAgentPage(browser: Browser, credentials: Credentials, mobile: string) {
  const context = await browser.newContext({
    baseURL: baseUrl(),
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await signInAgent(page, credentials, mobile);
  return { page, id: await agentId(page, apiUrl()) };
}

async function seedWallet(id: string, balance: number) {
  await simPost("/_sim/wallets", { agentId: id, balance });
}

async function seedOtherNetwork() {
  await simPost("/_sim/subagents/seed", { agentId: otherManager, networkFixture: otherMember });
}

async function openNetwork(page: Page, tab?: "inter_network") {
  await page.goto(tab ? `/network?tab=${tab}` : "/network");
  await expect(main(page).getByRole("heading", { name: "Network transfers" })).toBeVisible(
    outcomeTimeout,
  );
}

async function setConsent(page: Page, action: "Accept consent" | "Withdraw consent") {
  await page.goto("/profile");
  const panel = page.locator("#network-credit-consent");
  await expect(panel.getByText("Network credit consent")).toBeVisible(outcomeTimeout);
  await panel.getByRole("button", { name: action }).click();
  await expect(
    panel.getByText(
      action === "Accept consent" ? "Credit consent accepted." : "Credit consent withdrawn.",
    ),
  ).toBeVisible(outcomeTimeout);
}

async function pickMember(page: Page) {
  await main(page).getByRole("combobox", { name: "Network agent" }).click();
  await page.getByRole("option", { name: /Ready Agent/ }).click();
}

async function creditToReady(page: Page, amount: string, remarks = "") {
  await openNetwork(page);
  await pickMember(page);
  await expect(main(page).getByText("Consent accepted", { exact: true })).toBeVisible();
  await next(page).click();
  await main(page).getByLabel("Amount (₹)").fill(amount);
  if (remarks) await main(page).getByLabel("Remarks (optional)").fill(remarks);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
}

async function toInterReview(page: Page, mobile: string, amount: string) {
  await openNetwork(page, "inter_network");
  await main(page).getByLabel("Agent ID or mobile number").fill(mobile);
  await next(page).click();
  await main(page).getByLabel("Amount (₹)").fill(amount);
  await next(page).click();
  await expect(main(page).getByText("Total wallet debit")).toBeVisible(outcomeTimeout);
}

async function confirm(page: Page, credentials: Credentials) {
  await main(page).getByLabel("TPIN").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await main(page).getByRole("button", { name: "Confirm transfer" }).click();
}

const credit = "Credit to network";
const inter = "Inter-network transfer";
const result = (page: Page, title: string) =>
  page.getByRole("dialog", { name: title, exact: true });

test.describe.configure({ mode: "serial" });

test.beforeEach(async () => {
  await resetFixtures();
});

test("credit is refused without consent, then succeeds with TPIN after the member accepts", async ({
  browser,
  credentials,
}) => {
  const ready = await newAgentPage(browser, credentials, fixtures.ready);
  const sender = await newAgentPage(browser, credentials, fixtures.distributor);
  await seedWallet(sender.id, 1_000_000);
  const page = sender.page;

  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Network transfers", exact: true })
    .click();
  await expect(main(page).getByRole("heading", { name: "Network transfers" })).toBeVisible(
    outcomeTimeout,
  );

  // No consent yet: the member is listed but cannot be selected for credit.
  await main(page).getByRole("combobox", { name: "Network agent" }).click();
  await expect(page.getByRole("option", { name: /Ready Agent.*Consent required/ })).toBeVisible(
    outcomeTimeout,
  );
  await page.getByRole("option", { name: /Ready Agent/ }).click();
  await next(page).click();
  await expect(main(page).getByRole("alert")).toHaveText("Consent required");
  await expect(main(page).getByLabel("Amount (₹)")).toHaveCount(0);

  // The member accepts in Profile.
  await setConsent(ready.page, "Accept consent");

  const before = await readBalance(page);
  const readyBefore = (await ready.page.goto("/"), await readBalance(ready.page));
  await creditToReady(page, "100", "E2E credit");
  await expect(main(page).getByText("₹100.00", { exact: true }).first()).toBeVisible();
  await expect(main(page).getByText("₹0.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("E2E credit")).toBeVisible();

  // TPIN is required; a wrong TPIN is refused without a debit.
  await main(page).getByRole("button", { name: "Confirm transfer" }).click();
  await expect(main(page).getByText("Enter your six-digit TPIN.")).toBeVisible();
  await main(page).getByLabel("TPIN").fill("000000");
  await main(page).getByRole("button", { name: "Confirm transfer" }).click();
  await expect(main(page).getByRole("alert")).toBeVisible(outcomeTimeout);
  await expect(result(page, credit)).toHaveCount(0);
  expect(await readBalance(page)).toBe(before);

  await confirm(page, credentials);
  const done = result(page, credit);
  await expect(done.getByRole("status")).toContainText("Success", outcomeTimeout);
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(before - 10_000)}`,
    outcomeTimeout,
  );
  await done.getByRole("button", { name: "Invoice" }).click();
  const receipt = page.getByRole("dialog", { name: /receipt/i });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("₹100.00").first()).toBeVisible();
  await expect(receipt.getByText("Ready Agent")).toBeVisible();
  await expect(receipt.getByText("E2E credit")).toBeVisible();
  await receipt.getByRole("button", { name: "Close" }).click();
  await expect(receipt).toBeHidden();

  // Sender history and statement (earlier runs may leave older rows; the newest is first).
  await openNetwork(page);
  const sentRow = table(page).getByRole("row").filter({ hasText: "Ready Agent" }).first();
  await expect(sentRow).toContainText("−₹100.00", outcomeTimeout);
  await expect(sentRow).toContainText("Successful");
  await page.goto("/statement");
  await expect(main(page).getByText(credit).first()).toBeVisible(outcomeTimeout);

  // Receiver: wallet credit, received-credits list, receipt, statement.
  await expect(async () => {
    await ready.page.goto("/");
    expect(await readBalance(ready.page)).toBe(readyBefore + 10_000);
  }).toPass({ timeout: 30_000 });
  await openNetwork(ready.page);
  const received = table(ready.page).getByRole("row").filter({ hasText: sender.id }).first();
  await expect(received).toContainText("+₹100.00", outcomeTimeout);
  await received.getByRole("button", { name: "Invoice" }).click();
  const receivedReceipt = ready.page.getByRole("dialog", { name: /receipt/i });
  await expect(receivedReceipt.getByText("Sender", { exact: true })).toBeVisible();
  await expect(receivedReceipt.getByText("₹100.00").first()).toBeVisible();
  await ready.page.keyboard.press("Escape");
  await ready.page.goto("/statement");
  await expect(main(ready.page).getByText(credit).first()).toBeVisible(outcomeTimeout);
});

test("the member can withdraw consent in Profile and block new credits", async ({
  browser,
  credentials,
}) => {
  const ready = await newAgentPage(browser, credentials, fixtures.ready);
  const sender = await newAgentPage(browser, credentials, fixtures.distributor);
  await seedWallet(sender.id, 1_000_000);
  const page = sender.page;

  await setConsent(ready.page, "Accept consent");
  await openNetwork(page);
  await pickMember(page);
  await expect(main(page).getByText("Consent accepted", { exact: true })).toBeVisible();

  await setConsent(ready.page, "Withdraw consent");
  await ready.page.reload();
  await expect(ready.page.getByText("Consent not accepted")).toBeVisible(outcomeTimeout);

  // A fresh member list shows the withdrawal and credit is refused again.
  await openNetwork(page);
  await pickMember(page);
  await expect(main(page).getByText("Consent required", { exact: true })).toBeVisible(
    outcomeTimeout,
  );
  await next(page).click();
  await expect(main(page).getByRole("alert")).toHaveText("Consent required");
  await expect(main(page).getByLabel("Amount (₹)")).toHaveCount(0);
});

test("credit shows declined, insufficient balance and pending outcomes", async ({
  browser,
  credentials,
}) => {
  const ready = await newAgentPage(browser, credentials, fixtures.ready);
  const sender = await newAgentPage(browser, credentials, fixtures.distributor);
  await seedWallet(sender.id, 1_000_000);
  const page = sender.page;
  await setConsent(ready.page, "Accept consent");
  await ready.page.goto("/");
  const readyBefore = await readBalance(ready.page);

  // 99.01 is declined: no debit.
  await creditToReady(page, "99.01");
  await confirm(page, credentials);
  const declined = result(page, credit);
  await expect(declined.getByRole("status")).toContainText("Failed", outcomeTimeout);
  await expect(
    declined.getByText(
      "The partner bank or operator declined this request. Check the details or try again later.",
    ),
  ).toBeVisible();
  await declined.getByRole("button", { name: "Done" }).click();
  expect(await readBalance(page)).toBe(1_000_000);

  // Not enough balance: failed, no debit.
  await seedWallet(sender.id, 5_000);
  await creditToReady(page, "100");
  await confirm(page, credentials);
  const short = result(page, credit);
  await expect(short.getByRole("status")).toContainText("Failed", outcomeTimeout);
  await expect(
    short.getByText(
      "Your wallet balance is too low for this transaction. Add funds and try again.",
    ),
  ).toBeVisible();
  await short.getByRole("button", { name: "Done" }).click();
  expect(await readBalance(page)).toBe(5_000);

  // 99.02 stays pending, then succeeds and debits once.
  await seedWallet(sender.id, 1_000_000);
  await creditToReady(page, "99.02");
  await confirm(page, credentials);
  const pending = result(page, credit);
  await expect(
    pending.getByText("Network transfer is processing. Check Today for the latest status."),
  ).toBeVisible(outcomeTimeout);
  await expect(pending.getByRole("status")).toContainText("Success", { timeout: 45_000 });
  await pending.getByRole("button", { name: "Done" }).click();
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(1_000_000 - 9_902)}`,
    outcomeTimeout,
  );
  await expect(async () => {
    await ready.page.goto("/");
    expect(await readBalance(ready.page)).toBe(readyBefore + 9_902);
  }).toPass({ timeout: 30_000 });
});

test("an inter-network transfer shows the fee and covers success, declined and pending", async ({
  browser,
  credentials,
}) => {
  const sender = await newAgentPage(browser, credentials, fixtures.distributor);
  await seedWallet(sender.id, 1_000_000);
  await seedOtherNetwork();
  const page = sender.page;

  // Own sub-agents are not inter-network recipients.
  await openNetwork(page, "inter_network");
  await main(page).getByLabel("Agent ID or mobile number").fill("12345");
  await next(page).click();
  await expect(main(page).getByRole("alert")).toHaveText(
    "Enter a valid agent ID or 10-digit mobile number.",
  );
  await main(page).getByLabel("Agent ID or mobile number").fill("9999000002");
  await next(page).click();
  const notFoundDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(notFoundDialog).toBeVisible(outcomeTimeout);
  await notFoundDialog.getByRole("button", { name: "Close" }).click();
  await expect(main(page).getByLabel("Amount (₹)")).toHaveCount(0);

  // Success: ₹2 fee on top of the amount.
  await toInterReview(page, otherMember.mobile, "250");
  await expect(
    main(page).getByRole("region", { name: "Recipient" }).getByText("Ready Agent", { exact: true }),
  ).toBeVisible();
  await expect(main(page).getByText("₹250.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹2.00", { exact: true })).toBeVisible();
  await expect(main(page).getByText("₹252.00", { exact: true })).toBeVisible();
  await confirm(page, credentials);
  const done = result(page, inter);
  await expect(done.getByRole("status")).toContainText("Success", outcomeTimeout);
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(1_000_000 - 25_200)}`,
    outcomeTimeout,
  );
  await done.getByRole("button", { name: "Invoice" }).click();
  const receipt = page.getByRole("dialog", { name: /receipt/i });
  await expect(receipt.getByText("₹2.00")).toBeVisible();
  await receipt.getByRole("button", { name: "Close" }).click();

  // Declined (mobile ending 01): no debit.
  await toInterReview(page, asha(), "100");
  await confirm(page, credentials);
  const declined = result(page, inter);
  await expect(declined.getByRole("status")).toContainText("Failed", outcomeTimeout);
  await expect(
    declined.getByText(
      "The partner bank or operator declined this request. Check the details or try again later.",
    ),
  ).toBeVisible();
  await declined.getByRole("button", { name: "Done" }).click();
  expect(await readBalance(page)).toBe(1_000_000 - 25_200);

  // Pending (mobile ending 02): resolves to success and debits amount plus fee once.
  await toInterReview(page, bharat(), "100");
  await confirm(page, credentials);
  const pending = result(page, inter);
  await expect(
    pending.getByText("Network transfer is processing. Check Today for the latest status."),
  ).toBeVisible(outcomeTimeout);
  await expect(pending.getByRole("status")).toContainText("Success", { timeout: 45_000 });
  await pending.getByRole("button", { name: "Done" }).click();
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(1_000_000 - 25_200 - 10_200)}`,
    outcomeTimeout,
  );

  // History lists the inter-network transfers as sent.
  await openNetwork(page, "inter_network");
  await expect(
    table(page).getByRole("row").filter({ hasText: "9876501234" }).first(),
  ).toContainText("−₹252.00", outcomeTimeout);
});

test("a non-distributor sees only received credits", async ({ browser, credentials }) => {
  const ready = await newAgentPage(browser, credentials, fixtures.ready);
  const page = ready.page;
  await openNetwork(page);
  await expect(main(page).getByText("Received credits", { exact: true })).toBeVisible();
  await expect(main(page).getByText("Send wallet credit")).toHaveCount(0);
  await expect(main(page).getByLabel("Direction")).toHaveCount(0);
  await expect(main(page).getByRole("combobox", { name: "Network agent" })).toHaveCount(0);
  await openNetwork(page, "inter_network");
  await expect(main(page).getByText("Received credits", { exact: true })).toBeVisible();
  await expect(main(page).getByText("Send to another network")).toHaveCount(0);
});
