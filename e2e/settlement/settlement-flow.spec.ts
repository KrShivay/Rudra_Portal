import { expect, test as base, type Page } from "@playwright/test";
import { geoHeaders } from "../support/geo";
import { apiUrl, baseUrl, fixtures, resetFixtures, solvePageCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { button, ifsc, main, openSettlement } from "../support/settlement";
import { primaryNavigation } from "../support/navigation";
import {
  expectBalance as expectWalletBalance,
  money,
  readBalance as readWalletBalance,
} from "../support/wallet";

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

const readBalance = () => readWalletBalance(page);
const expectBalance = (paise: number) => expectWalletBalance(page, paise);

const picker = (page: Page) => page.getByTestId("settlement-payout-account");
const amountField = (page: Page) => page.getByTestId("settlement-payout-amount");
const tab = (page: Page, name: string) =>
  page.getByTestId(`settlement-navigation-tab-${name.toLowerCase()}`);
const accountItem = (page: Page, number: string) =>
  page.getByTestId(/^settlement-account-row-/).filter({ hasText: number });
const accountOption = (page: Page, number: string) =>
  page.getByTestId(/^settlement-payout-account-option-\d+$/).filter({ hasText: number });
const payoutResult = (state: string) => page.getByTestId(`settlement-payout-outcome-${state}`);
const verificationResult = (state: string) =>
  page.getByTestId(`settlement-verification-outcome-${state}`);

async function submitTpin(id: string, value: string) {
  await page.getByTestId(`${id}-input`).fill(value);
  await page.getByTestId(`${id}-confirm`).click();
}

async function fillAccount(page: Page, number: string, confirm = number) {
  await page.getByTestId("settlement-add-ifsc").fill(ifsc);
  await expect(page.getByTestId("settlement-add-ifsc")).toHaveAccessibleDescription(
    "Fictional Bank · Main Branch",
  );
  await page.getByTestId("settlement-add-account").fill(number);
  await page.getByTestId("settlement-add-confirm-account").fill(confirm);
}

async function pickAccount(page: Page, number: string) {
  await picker(page).fill(number);
  const option = accountOption(page, number);
  await expect(option).toBeEnabled();
  await option.click();
  await expect(picker(page)).toHaveValue(new RegExp(number + "$"));
  await page.getByTestId("settlement-payout-form-next").click();
}

async function confirmTransaction(id = "settlement-payout-tpin") {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      outcomeTimeout,
    ),
    submitTpin(id, tpin),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as Outcome;
}

async function expectQuote(fee: number, gst: number, total: number) {
  const review = page.getByTestId("settlement-add");
  for (const [label, amount] of [
    ["Fee", fee],
    ["GST", gst],
    ["Total", total],
  ] as const) {
    await expect(review.locator(`dt:text-is("${label}") + dd`)).toHaveText(money(amount));
  }
}

async function expectPayoutReview(amount: number, feesAndGst: number, total: number) {
  const review = page.getByTestId("settlement-payout-review");
  for (const value of [amount, feesAndGst, total]) {
    await expect(review.getByText(money(value), { exact: true })).toBeVisible();
  }
}

async function addAccount(number: string) {
  await page.getByTestId("settlement-account-add").click();
  await fillAccount(page, number);
  await page.getByTestId("settlement-add-next").click();
  await page.getByTestId("settlement-add-verify").click();
  expect((await confirmTransaction("settlement-add-tpin")).state).toBe("success");
  const verified = verificationResult("success");
  const holder = verified.getByTestId("settlement-add-verified-name");
  await expect(holder).toBeVisible(outcomeTimeout);
  const name = (await holder.innerText()).replace("Name at bank: ", "");
  await verified.getByTestId("settlement-add-holder").fill(name);
  await verified.getByTestId("settlement-verification-action-0").click();
  await expect(accountItem(page, number)).toBeVisible();
}

async function reviewPayout(amount: string) {
  await pickAccount(page, account);
  await amountField(page).fill(amount);
  await page.getByTestId("settlement-payout-form-next").click();
  await expect(page.getByTestId("settlement-payout-review")).toBeVisible();
}

async function newPayout(state: "success" | "failed") {
  await payoutResult(state)
    .getByTestId(
      state === "success" ? "settlement-payout-outcome-success-new" : "settlement-payout-new",
    )
    .click();
  await expect(picker(page)).toBeVisible();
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
  await page.getByLabel("Captcha answer").fill(await solvePageCaptcha(page));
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
  await expect(page.getByTestId("settlement-payout-empty")).toBeVisible();
  await page.getByTestId("settlement-add-cancel").click();
  await expect(tab(page, "Accounts")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("settlement-add")).toBeVisible();
  await page.getByTestId("settlement-add-cancel").click();
  await expect(page.getByTestId("settlement-accounts-empty")).toBeVisible();
});

test("verifies an account after correcting the details and TPIN, then adds it on cooldown", async () => {
  await page.getByTestId("settlement-account-add").click();
  await fillAccount(page, account, "730012340009");
  await page.getByTestId("settlement-add-next").click();
  await expect(page.getByTestId("settlement-add-confirm-error")).toBeVisible();
  await page.getByTestId("settlement-add-confirm-account").fill(account);
  await page.getByTestId("settlement-add-next").click();

  await expectQuote(300, 54, 354);
  await page.getByTestId("settlement-add-verify").click();
  const tpinDialog = page.getByTestId("settlement-add-tpin");
  await submitTpin("settlement-add-tpin", wrongTpin);
  await expect(tpinDialog.getByText(/Incorrect TPIN\./)).toBeVisible();
  verification = await confirmTransaction("settlement-add-tpin");
  expect(verification.state).toBe("success");
  const verified = verificationResult("success");
  const holder = verified.getByTestId("settlement-add-verified-name");
  await expect(holder).toBeVisible(outcomeTimeout);
  const name = (await holder.innerText()).replace("Name at bank: ", "");
  await verified.getByTestId("settlement-add-holder").fill(name);
  await verified.getByTestId("settlement-verification-action-0").click();

  const item = accountItem(page, account);
  await expect(item).toContainText(name);
  await expect(item).toContainText("Fictional Bank");
  await expect(item.getByTestId(/^settlement-account-cooldown-/)).toBeVisible();
  await tab(page, "Payout").click();
  await picker(page).fill(account);
  const option = accountOption(page, account);
  await expect(option).toBeDisabled();
  await expect(option.getByTestId("settlement-payout-account-cooldown")).toBeVisible();
  await picker(page).press("Escape");
  await tab(page, "Accounts").click();
});

test("declines an account ending in 0000 and keeps the details editable on Back", async () => {
  await page.getByTestId("settlement-account-add").click();
  await fillAccount(page, declinedAccount);
  await page.getByTestId("settlement-add-next").click();
  await page.getByTestId("settlement-add-verify").click();
  expect((await confirmTransaction("settlement-add-tpin")).state).toBe("failed");
  const failed = verificationResult("failed");
  await expect(failed).toContainText("The bank declined the transaction.", outcomeTimeout);
  await expect(verificationResult("success")).toBeHidden();
  await failed.getByTestId("settlement-verification-action-0").click();
  for (const [field, value] of [
    ["settlement-add-ifsc", ifsc],
    ["settlement-add-account", declinedAccount],
    ["settlement-add-confirm-account", declinedAccount],
  ] as const) {
    const input = page.getByTestId(field);
    await expect(input).toHaveValue(value);
    await expect(input).toBeEditable();
  }
  await page.getByTestId("settlement-add-cancel").click();
  await expect(accountItem(page, account)).toBeVisible();
  await expect(accountItem(page, declinedAccount)).toHaveCount(0);
});

test("selects the account after the simulator backdates its cooldown and the page reloads", async () => {
  const session = await page.request.get(new URL("/portal/auth/v1/me", apiUrl()).href, {
    headers: geoHeaders(),
  });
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
  await expect(page.getByTestId("settlement-payout-mode-tab-imps")).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("validates amount, pays by IMPS, debits the total and opens the full invoice", async () => {
  const opening = await readBalance();
  const tooHigh = ((opening + 1) / 100).toFixed(2);
  const errors = [
    ["99.99", "Enter an amount from ₹100.00 to ₹5,00,000.00."],
    ["500001", "Enter an amount from ₹100.00 to ₹5,00,000.00."],
    [tooHigh, "Amount exceeds your available wallet balance."],
  ] as const;
  await main(page).getByRole("button", { name: "Show balance" }).first().click();
  await expect(main(page).getByText(money(opening), { exact: true }).first()).toBeVisible();
  for (const [amount, error] of errors) {
    await amountField(page).fill(amount);
    await page.getByTestId("settlement-payout-form-next").click();
    await expect(amountField(page)).toHaveAccessibleDescription(error);
    await expect(page.getByTestId("settlement-payout-form-submit")).toBeHidden();
  }

  await amountField(page).fill("200");
  await page.getByTestId("settlement-payout-form-next").click();
  await expectPayoutReview(20_000, 708, 20_708);
  await page.getByTestId("settlement-payout-form-submit").click();
  payout = await confirmTransaction();
  expect(payout.state).toBe("success");
  const result = payoutResult("success");
  const utr = result.getByText(/^UTR\d+$/);
  await expect(utr).toBeVisible(outcomeTimeout);
  payoutUtr = await utr.innerText();
  await expectBalance(opening - 20_708);

  await result.getByTestId("settlement-payout-outcome-success-invoice").click();
  const invoice = page.getByTestId("payment-receipt-dialog");
  const receipt = invoice.getByTestId("payment-receipt");
  await expect(receipt).toContainText(account, outcomeTimeout);
  await expect(receipt).toContainText(payoutUtr);
  await expect(receipt).toContainText(payout.id);
  await invoice.getByTestId("payment-receipt-close").click();
  await newPayout("success");
});

for (const { amount, state, total } of [
  { amount: "200.11", state: "success", total: 20_719 },
  { amount: "200.12", state: "failed", total: 20_720 },
] as const) {
  test(`updates a ${amount} payout from pending to ${state} over SSE`, async () => {
    const opening = await readBalance();
    await reviewPayout(amount);
    await page.getByTestId("settlement-payout-form-submit").click();
    const outcome = await confirmTransaction();
    expect(outcome.state).toBe("pending");
    const pending = payoutResult("pending");
    await expect(pending).toBeVisible();
    await expect(pending.getByTestId("settlement-payout-outcome-pending-invoice")).toBeHidden();
    await expectBalance(opening - total);
    await expect.poll(() => results.get(outcome.id)?.has(state), outcomeTimeout).toBe(true);
    const final = payoutResult(state);
    await expect(final).toBeVisible(outcomeTimeout);
    if (state === "success") {
      await expect(final.getByText("UTR", { exact: true })).toBeVisible();
      await expect(final.getByText(/^UTR\d+$/)).toBeVisible();
    } else await expect(final).toContainText("The bank declined the transaction.");
    await expectBalance(state === "success" ? opening - total : opening);
    await newPayout(state);
  });
}

test("removes a reversed payout from Today and restores the wallet balance", async () => {
  const opening = await readBalance();
  await reviewPayout("200.14");
  await page.getByTestId("settlement-payout-form-submit").click();
  reversal = await confirmTransaction();
  expect(reversal.state).toBe("success");
  await expect(payoutResult("success")).toBeVisible(outcomeTimeout);
  await expectBalance(opening - 20_722);
  await payoutResult("success").getByTestId("settlement-payout-outcome-success-close").click();
  await expect.poll(() => results.get(reversal.id)?.has("reversed"), outcomeTimeout).toBe(true);
  await openToday(reversal);
  await expect(page.getByTestId("settlement-today-list")).toBeVisible(outcomeTimeout);
  await expect(page.getByTestId(`settlement-today-row-${reversal.id}`)).toHaveCount(0);
  await expectBalance(opening);
  await tab(page, "Payout").click();
  await page.clock.setSystemTime(Date.now());
});

test("offers a new quote on expiry and lets Back retain the payout inputs", async () => {
  await reviewPayout("250");
  const timer = page.getByTestId("settlement-payout-quote-timer");
  await expect(timer).toContainText("Quote expires in");
  // The simulator's quote TTL is five minutes. Advance only the browser clock. The jump also outdates
  // the location, and the server refuses one from the future, so answer after the clock is back.
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (ok) => {
      const answer = () =>
        ok({
          coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 10 },
          timestamp: Date.now(),
        } as GeolocationPosition);
      window.addEventListener("e2e-locate", answer, { once: true });
    };
  });
  await page.clock.fastForward(301_000);
  await expect(timer).toHaveText("Quote expired");
  await expect(page.getByTestId("settlement-quote-refresh")).toBeEnabled();
  for (const id of [
    "settlement-payout-form-submit",
    "settlement-payout-retry",
    "settlement-payout-view-result",
    "settlement-payout-tpin",
  ])
    await expect(page.getByTestId(id)).toBeHidden();

  await page.getByTestId("settlement-quote-back").click();
  await page.clock.setSystemTime(Date.now());
  await page.evaluate(() => window.dispatchEvent(new Event("e2e-locate")));
  await expect(amountField(page)).toHaveValue("250");
  await expect(page.getByTestId("settlement-payout-mode-tab-imps")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("settlement-quote-refresh")).toBeHidden();
  await page.getByTestId("settlement-payout-form-back").click();
  await expect(picker(page)).toHaveValue(new RegExp(account + "$"));
  await tab(page, "Accounts").click();
  await page
    .getByRole("dialog", { name: "Leave this payout?" })
    .getByRole("button", { name: "Leave", exact: true })
    .click();
  await expect(tab(page, "Accounts")).toHaveAttribute("aria-selected", "true");
});

test("caps active accounts at three and frees a slot after TPIN-confirmed deletion", async () => {
  await addAccount("730012340002");
  const toDelete = "730012340003";
  await addAccount(toDelete);
  const add = page.getByTestId("settlement-account-add");
  await expect(page.getByTestId(/^settlement-account-delete-/)).toHaveCount(3);
  await expect(add).toBeDisabled();
  await expect(add).toHaveAccessibleDescription("You can have up to 3 active or pending accounts.");

  await accountItem(page, toDelete)
    .getByTestId(/^settlement-account-delete-/)
    .click();
  const confirmDelete = page.getByTestId("settlement-delete-dialog");
  await expect(confirmDelete).toContainText(toDelete);
  await confirmDelete.getByTestId("settlement-delete-continue").click();
  const deletion = page.getByTestId("settlement-delete-tpin");
  await submitTpin("settlement-delete-tpin", wrongTpin);
  await expect(deletion.getByText(/Incorrect TPIN\./)).toBeVisible();
  await submitTpin("settlement-delete-tpin", tpin);
  await expect(deletion).toBeHidden();
  await expect(add).toBeEnabled();
  await expect(page.getByTestId(/^settlement-account-delete-/)).toHaveCount(2);
  await page.getByTestId("settlement-accounts-deleted-toggle").click();
  await expect(accountItem(page, toDelete)).toBeVisible();
  await expect(accountItem(page, toDelete).getByTestId(/^settlement-account-delete-/)).toBeHidden();
});

test("lists verification and payout in Today and shows full account numbers and UTRs in Reports", async () => {
  for (const [outcome, kind] of [
    [verification, "Account verification"],
    [payout, "Payout"],
  ] as const) {
    await openToday(outcome);
    const row = page.getByTestId(`settlement-today-row-${outcome.id}`);
    await expect(row).toContainText(kind, outcomeTimeout);
    await expect(row).toHaveAttribute("data-status", "success");
    await tab(page, "Payout").click();
  }
  await page.clock.setSystemTime(Date.now());
  await primaryNavigation(page).getByRole("link", { name: "Reports", exact: true }).click();
  const content = main(page);
  await expect(content.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
  await content.getByRole("button", { name: /^Service\b/ }).click();
  await page.getByRole("listbox").getByRole("option", { name: "Settlement", exact: true }).click();
  await expect(page).toHaveURL(/service=settlement/);
  await content.getByTestId("report-range-tab-last7").click();
  await expect(
    reportRow(verification).getByRole("cell", { name: account, exact: true }),
  ).toBeVisible(outcomeTimeout);
  const payoutRow = reportRow(payout);
  await expect(payoutRow.getByRole("cell", { name: account, exact: true })).toBeVisible(
    outcomeTimeout,
  );
  await expect(payoutRow.getByRole("cell", { name: payoutUtr, exact: true })).toBeVisible();
});
