import { expect, test as base, type Page } from "@playwright/test";
import { apiUrl, baseUrl, fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import {
  accountItem,
  accountOption,
  amountField,
  button,
  dialog,
  fillAccount,
  ifsc,
  main,
  openDeleteTpin,
  openSettlement,
  pickAccount,
  picker,
  submitTpin,
  tab,
} from "../support/settlement";
import { primaryNavigation } from "../support/navigation";

type Secrets = Awaited<ReturnType<typeof localSecrets>>;
type Outcome = { id: string; state: string; createdAt: string };
const test = base.extend<{}, { credentials: Secrets }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const account = "730012340001";
const declinedAccount = "730012340000";
const outcomeTimeout = { timeout: 30_000 };
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);
const results = new Map<string, Set<string>>();

let page: Page;
let tpin: string;
let wrongTpin: string;
let verification: Outcome;
let payout: Outcome;
let reversal: Outcome;
let payoutUtr: string;

function credential(secrets: Secrets, name: string) {
  const value = secrets[name];
  if (!value) throw new Error(`Missing fixture setting ${name}`);
  return value;
}

async function readBalance() {
  const chip = balanceChip(page);
  await expect(chip).toBeVisible(outcomeTimeout);
  const label = await chip.getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error("Unexpected wallet balance label");
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

const expectBalance = (paise: number) =>
  expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(paise)}`,
    outcomeTimeout,
  );

async function confirmTransaction() {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      outcomeTimeout,
    ),
    submitTpin(dialog(page, "Confirm with TPIN"), tpin),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as Outcome;
}

async function expectQuote(title: string, fee: number, gst: number, total: number) {
  const review = main(page).getByRole("region", { name: title, exact: true });
  for (const [label, amount] of [
    ["Fee", fee],
    ["GST", gst],
    ["Total", total],
  ] as const) {
    const line = review.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });
    await expect(line.getByText(money(amount), { exact: true })).toBeVisible();
  }
}

async function expectPayoutReview(amount: number, feesAndGst: number, total: number) {
  const review = main(page).getByRole("region", { name: "Review payout", exact: true });
  await expect(review.getByText(`Bank receives: ${money(amount)}`, { exact: true })).toBeVisible();
  await expect(
    review.getByText(`Fees and GST: ${money(feesAndGst)}`, { exact: true }),
  ).toBeVisible();
  await expect(
    review.getByText(`Total debited from wallet: ${money(total)}`, { exact: true }),
  ).toBeVisible();
}

async function addAccount(number: string) {
  await button(main(page), "Add account").click();
  await fillAccount(page, number);
  await button(main(page), "Next").click();
  await button(main(page), "Continue to TPIN").click();
  expect((await confirmTransaction()).state).toBe("success");
  await button(dialog(page, "Verification successful"), "Confirm & add").click();
  await expect(accountItem(page, number)).toBeVisible();
}

async function reviewPayout(amount: string) {
  await pickAccount(page, account);
  await amountField(page).fill(amount);
  await button(main(page), "Next").click();
  await expect(main(page).getByRole("region", { name: "Review payout" })).toBeVisible();
}

async function newPayout(resultName: string) {
  await button(dialog(page, resultName), "New payout").click();
  await expect(picker(page)).toHaveValue("");
}

function reportRow(outcome: Outcome) {
  return main(page)
    .getByRole("table", { name: "Report" })
    .getByRole("row")
    .filter({ has: page.getByTitle(outcome.id, { exact: true }) });
}

async function openToday(outcome: Outcome) {
  // Use the transaction's IST day even if the suite crosses midnight.
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    new Date(outcome.createdAt),
  );
  await page.clock.setSystemTime(new Date(`${day}T12:00:00+05:30`));
  await tab(page, "Today").click();
  await expect(tab(page, "Today")).toHaveAttribute("aria-selected", "true");
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser, credentials }) => {
  results.clear();
  tpin = credential(credentials, "TEST_FIXTURE_TPIN");
  wrongTpin = tpin === "654321" ? "123456" : "654321";
  await resetFixtures();
  page = await browser.newPage({
    baseURL: baseUrl(),
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  await page.clock.install();
  const network = await page.context().newCDPSession(page);
  await network.send("Network.enable");
  network.on("Network.eventSourceMessageReceived", ({ eventName, data }) => {
    if (eventName !== "transaction") return;
    const event = JSON.parse(data) as Outcome & { service: string };
    if (event.service !== "settlement") return;
    const states = results.get(event.id) ?? new Set<string>();
    states.add(event.state);
    results.set(event.id, states);
  });

  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "TEST_FIXTURE_PASSWORD"));
  const question = page.getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await button(page, "Sign in").click();
  await button(page, "Use sign-in PIN").click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await page.getByLabel(/^Sign-in PIN\b/).fill(credential(credentials, "TEST_FIXTURE_PIN"));
  await button(page, "Verify").click();
  await expect(
    main(page).getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
});

test.afterAll(async () => page?.close());

test("opens Settlement from the dashboard and follows the empty state to Accounts", async () => {
  await openSettlement(page);
  await expect(main(page).getByText("No settlement accounts", { exact: true })).toBeVisible();
  await button(main(page), "Go to Accounts").click();
  await expect(tab(page, "Accounts")).toHaveAttribute("aria-selected", "true");
  await expect(main(page).getByText("No active accounts", { exact: true })).toBeVisible();
});

test("verifies an account after correcting the details and TPIN, then adds it on cooldown", async () => {
  await button(main(page), "Add account").click();
  await fillAccount(page, account, "730012340009");
  await button(main(page), "Next").click();
  await expect(main(page).getByText("The account numbers do not match.")).toBeVisible();
  await main(page).getByLabel("Confirm account number", { exact: true }).fill(account);
  await button(main(page), "Next").click();

  await expectQuote("Review verification", 300, 54, 354);
  await button(main(page), "Continue to TPIN").click();
  const tpinDialog = dialog(page, "Confirm with TPIN");
  await submitTpin(tpinDialog, wrongTpin);
  await expect(tpinDialog.getByText(/Incorrect TPIN\./)).toBeVisible();
  verification = await confirmTransaction();
  expect(verification.state).toBe("success");
  const verified = dialog(page, "Verification successful");
  const holder = verified.getByText(/^Name at bank: (ASHA|RAVI|MEERA) FICTIONAL$/);
  await expect(holder).toBeVisible(outcomeTimeout);
  const name = (await holder.innerText()).replace("Name at bank: ", "");
  await button(verified, "Confirm & add").click();

  const item = accountItem(page, account);
  await expect(item).toContainText(name);
  await expect(item).toContainText("Fictional Bank");
  await expect(item.getByText(/^Available from /)).toBeVisible();
  await tab(page, "Payout").click();
  await picker(page).fill(account);
  const option = accountOption(page, account);
  await expect(option).toBeDisabled();
  await expect(option.getByText(/^Available from /)).toBeVisible();
  await picker(page).press("Escape");
  await tab(page, "Accounts").click();
});

test("declines an account ending in 0000 and keeps the details editable on Back", async () => {
  await button(main(page), "Add account").click();
  await fillAccount(page, declinedAccount);
  await button(main(page), "Next").click();
  await button(main(page), "Continue to TPIN").click();
  expect((await confirmTransaction()).state).toBe("failed");
  const failed = dialog(page, "Verification failed");
  await expect(failed).toContainText("The bank declined the transaction.", outcomeTimeout);
  await expect(button(failed, "Confirm & add")).toBeHidden();
  await button(failed, "Back").click();
  for (const [field, value] of [
    ["IFSC", ifsc],
    ["Account number", declinedAccount],
    ["Confirm account number", declinedAccount],
  ] as const) {
    const input = main(page).getByLabel(field, { exact: true });
    await expect(input).toHaveValue(value);
    await expect(input).toBeEditable();
  }
  await button(main(page), "Cancel").click();
  await expect(accountItem(page, account)).toBeVisible();
  await expect(accountItem(page, declinedAccount)).toHaveCount(0);
});

test("selects the account after the simulator backdates its cooldown and the page reloads", async () => {
  const session = await page.request.get(new URL("/v1/me", apiUrl()).href);
  expect(session.ok()).toBe(true);
  const { id } = (await session.json()) as { id: string };
  // Local deploy binds Core's test controls to loopback, as used by fixtures.sh --reset.
  const response = await page.request.post(
    "http://127.0.0.1:3201/_sim/settlement/accounts/backdate",
    { data: { agentIds: [id] } },
  );
  expect(response.status()).toBe(204);
  await tab(page, "Payout").click();
  await page.reload();
  await pickAccount(page, account);
  await expect(main(page).getByRole("radio", { name: "IMPS" })).toBeChecked();
});

test("validates amount, pays by IMPS, debits the total and opens the full invoice", async () => {
  const opening = await readBalance();
  const tooHigh = ((opening + 1) / 100).toFixed(2);
  const errors = [
    ["99.99", "Enter an amount from ₹100.00 to ₹5,00,000.00."],
    ["500001", "Enter an amount from ₹100.00 to ₹5,00,000.00."],
    [tooHigh, "Amount exceeds your available wallet balance."],
  ] as const;
  await expect(
    main(page).getByText(`Available to spend ${money(opening)}`, { exact: true }),
  ).toBeVisible();
  for (const [amount, error] of errors) {
    await amountField(page).fill(amount);
    await button(main(page), "Next").click();
    await expect(amountField(page)).toHaveAccessibleDescription(error);
    await expect(button(main(page), "Continue to TPIN")).toBeHidden();
  }

  await amountField(page).fill("200");
  await button(main(page), "Next").click();
  await expectPayoutReview(20_000, 708, 20_708);
  await button(main(page), "Continue to TPIN").click();
  payout = await confirmTransaction();
  expect(payout.state).toBe("success");
  const result = dialog(page, "Payout successful");
  const utr = result.getByText(/^UTR\d+$/);
  await expect(utr).toBeVisible(outcomeTimeout);
  payoutUtr = await utr.innerText();
  await expectBalance(opening - 20_708);

  await button(result, "Invoice").click();
  const invoice = dialog(page, "Receipt");
  const receipt = invoice.getByRole("article", { name: "Settlement payout receipt" });
  await expect(receipt).toContainText(account, outcomeTimeout);
  await expect(receipt).toContainText(payoutUtr);
  await expect(receipt).toContainText(payout.id);
  await button(invoice, "Close").click();
  await newPayout("Payout successful");
});

for (const { amount, state, title, total } of [
  { amount: "200.11", state: "success", title: "Payout successful", total: 20_719 },
  { amount: "200.12", state: "failed", title: "Payout failed", total: 20_720 },
] as const) {
  test(`updates a ${amount} payout from pending to ${state} over SSE`, async () => {
    const opening = await readBalance();
    await reviewPayout(amount);
    await button(main(page), "Continue to TPIN").click();
    const outcome = await confirmTransaction();
    expect(outcome.state).toBe("pending");
    const pending = dialog(page, "Payout pending");
    await expect(pending).toBeVisible();
    await expect(button(pending, "Invoice")).toBeHidden();
    await expectBalance(opening - total);
    await expect.poll(() => results.get(outcome.id)?.has(state), outcomeTimeout).toBe(true);
    const final = dialog(page, title);
    await expect(final).toBeVisible(outcomeTimeout);
    if (state === "success") {
      await expect(final.getByText("UTR", { exact: true })).toBeVisible();
      await expect(final.getByText(/^UTR\d+$/)).toBeVisible();
    } else await expect(final).toContainText("The bank declined the transaction.");
    await expectBalance(state === "success" ? opening - total : opening);
    await newPayout(title);
  });
}

test("shows a reversed payout in Today and restores the wallet balance", async () => {
  const opening = await readBalance();
  await reviewPayout("200.14");
  await button(main(page), "Continue to TPIN").click();
  reversal = await confirmTransaction();
  expect(reversal.state).toBe("success");
  await expect(dialog(page, "Payout successful")).toBeVisible(outcomeTimeout);
  await expectBalance(opening - 20_722);
  await button(dialog(page, "Payout successful"), "Close").click();
  await openToday(reversal);
  await expect(reportRow(reversal).getByText("Reversed", { exact: true })).toBeVisible(
    outcomeTimeout,
  );
  await expectBalance(opening);
  await tab(page, "Payout").click();
  await page.clock.setSystemTime(Date.now());
});

test("offers a new quote on expiry and lets Back retain the payout inputs", async () => {
  await reviewPayout("250");
  const timer = main(page).getByRole("timer");
  await expect(timer).toContainText("Quote expires in");
  // The simulator's quote TTL is five minutes. Advance only the browser clock.
  await page.clock.fastForward(301_000);
  await expect(timer).toHaveText("Quote expired");
  await expect(button(main(page), "Get new quote")).toBeEnabled();
  for (const action of [
    "Continue to TPIN",
    "Retry with TPIN",
    "Invoice",
    "New payout",
    "View result",
  ])
    await expect(button(main(page), action)).toBeHidden();
  await expect(dialog(page, "Confirm with TPIN")).toBeHidden();

  await button(main(page), "Back").click();
  await page.clock.setSystemTime(Date.now());
  await expect(amountField(page)).toHaveValue("250");
  await expect(main(page).getByRole("radio", { name: "IMPS" })).toBeChecked();
  await expect(button(main(page), "Get new quote")).toBeHidden();
  await button(main(page), "Back").click();
  await expect(picker(page)).toHaveValue(new RegExp(account + "$"));
  await tab(page, "Accounts").click();
});

test("caps active accounts at three and frees a slot after TPIN-confirmed deletion", async () => {
  await addAccount("730012340002");
  const toDelete = "730012340003";
  await addAccount(toDelete);
  const add = button(main(page), "Add account");
  await expect(main(page).getByRole("button", { name: "Delete", exact: true })).toHaveCount(3);
  await expect(add).toBeDisabled();
  await expect(add).toHaveAccessibleDescription(
    "You can have up to 3 active accounts. Delete one to add another.",
  );

  const deletion = await openDeleteTpin(page, toDelete);
  await submitTpin(deletion, wrongTpin);
  await expect(deletion.getByText(/Incorrect TPIN\./)).toBeVisible();
  await submitTpin(deletion, tpin);
  await expect(deletion).toBeHidden();
  await expect(add).toBeEnabled();
  await expect(main(page).getByRole("button", { name: "Delete", exact: true })).toHaveCount(2);
  await main(page).getByText("Deleted accounts (1)", { exact: true }).click();
  await expect(accountItem(page, toDelete)).toBeVisible();
  await expect(button(accountItem(page, toDelete), "Delete")).toBeHidden();
});

test("lists verification and payout in Today and shows full account numbers and UTRs in Reports", async () => {
  for (const [outcome, kind] of [
    [verification, "Account verification"],
    [payout, "Payout"],
  ] as const) {
    await openToday(outcome);
    const row = reportRow(outcome);
    await expect(row.getByRole("cell", { name: kind, exact: true })).toBeVisible(outcomeTimeout);
    await expect(row.getByText("Successful", { exact: true })).toBeVisible();
    await tab(page, "Payout").click();
  }
  await page.clock.setSystemTime(Date.now());
  await primaryNavigation(page).getByRole("link", { name: "Reports", exact: true }).click();
  const content = main(page);
  await expect(content.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
  await content.getByRole("button", { name: /^Service\b/ }).click();
  await page.getByRole("listbox").getByRole("option", { name: "Settlement", exact: true }).click();
  await expect(page).toHaveURL(/service=settlement/);
  await content.getByRole("tab", { name: "Last 7 days", exact: true }).click();
  await expect(
    reportRow(verification).getByRole("cell", { name: account, exact: true }),
  ).toBeVisible(outcomeTimeout);
  const payoutRow = reportRow(payout);
  await expect(payoutRow.getByRole("cell", { name: account, exact: true })).toBeVisible(
    outcomeTimeout,
  );
  await expect(payoutRow.getByRole("cell", { name: payoutUtr, exact: true })).toBeVisible();
});
