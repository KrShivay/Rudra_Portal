import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";

// Biometric KYC is not covered: CI has no RD-service fingerprint device.
type Secrets = Awaited<ReturnType<typeof localSecrets>>;
const test = base.extend<{}, { credentials: Secrets }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const otp = "123456";
const account = "123456789012";
const ifsc = "FICT0000001";
const outcomeTimeout = { timeout: 30_000 };
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string | RegExp) => main(page).getByRole("button", { name });

// Same table-driven Verhoeff check as the Core contract requires.
const d = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const p = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
function verhoeffValid(digits: string) {
  let c = 0;
  [...digits].reverse().forEach((ch, i) => (c = d[c]![p[i % 8]![Number(ch)]!]!));
  return c === 0;
}
function fictionalAadhaar() {
  const base = "2" + String(Math.floor(Math.random() * 1e10)).padStart(10, "0");
  for (let check = 0; check < 10; check++) if (verhoeffValid(base + check)) return base + check;
  throw new Error("No Verhoeff check digit found");
}

const mobile = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
const senderName = "Asha Verma";
const beneficiaryName = "Ravi Kumar";

function credential(secrets: Secrets, name: string) {
  const value = secrets[name];
  if (!value) throw new Error(`Missing fixture setting ${name}`);
  return value;
}

async function readBalance(page: Page) {
  const chip = balanceChip(page);
  await expect(chip).toBeVisible();
  const label = await chip.getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error(`Unexpected wallet balance label ${label}`);
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}
const expectBalance = (page: Page, paise: number) =>
  expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(paise)}`,
    outcomeTimeout,
  );

async function lookUp(page: Page) {
  await main(page).getByRole("textbox", { name: "Customer mobile number" }).fill(mobile);
  await button(page, "Look up").click();
}

async function enterTpin(page: Page, credentials: Secrets) {
  const tpin = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await tpin.getByLabel("TPIN", { exact: true }).fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
    ),
    tpin.getByRole("button", { name: "Confirm", exact: true }).click(),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; state: string; partnerRef: string | null };
}

async function selectBeneficiary(page: Page) {
  const content = main(page);
  await content.getByRole("combobox", { name: "Search beneficiaries" }).fill(beneficiaryName);
  await content.getByRole("option", { name: new RegExp(`^${beneficiaryName} `) }).click();
  await expect(content.getByRole("radio", { name: beneficiaryName })).toBeChecked();
  await button(page, "Next").click();
}
async function quoteAndConfirm(page: Page, credentials: Secrets, amount: string) {
  const transfer = main(page).getByRole("region", { name: "Amount" });
  await transfer.getByRole("textbox", { name: "Amount (₹)" }).fill(amount);
  await expect(transfer.getByRole("radio", { name: "IMPS" })).toBeChecked();
  const quote = transfer.getByRole("region", { name: "Fee quote" });
  await expect(quote).toContainText("Collect from customer");
  const text = await quote.innerText();
  const read = (label: string) => {
    const match = new RegExp(`${label}\\s*₹([\\d,]+)\\.(\\d{2})`).exec(text.replace(/\s+/g, " "));
    if (!match) throw new Error(`Quote line ${label} missing in: ${text}`);
    return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
  };
  const fee = read("Customer fee");
  const total = read("Collect from customer");
  expect(total).toBe(read("Transfer amount") + fee);
  await button(page, /^Review and confirm/).click();
  const review = main(page).getByRole("region", { name: "Confirm" });
  await expect(review).toContainText(money(total));
  await button(page, "Continue to TPIN").click();
  const outcome = await enterTpin(page, credentials);
  return { fee, total, outcome };
}

test.describe.configure({ mode: "serial" });

let page: Page;
let credentials: Secrets;
let aadhaar: string;
const ids: { verify?: string; transfer?: string; failed?: string } = {};

test.beforeAll(async ({ browser, credentials: secrets }) => {
  credentials = secrets;
  aadhaar = fictionalAadhaar();
  await resetFixtures();
  page = await browser.newPage({
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "TEST_FIXTURE_PASSWORD"));
  const question = page.getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await page.getByLabel(/^Sign-in PIN\b/).fill(credential(credentials, "TEST_FIXTURE_PIN"));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
});

test.afterAll(async () => page?.close());

test("registers a new sender with the customer OTP", async () => {
  await button(page, /^Money transfer$/).click();
  await expect(page).toHaveURL(/\/dmt$/);
  await lookUp(page);
  await page.getByRole("textbox", { name: "Customer name" }).fill(senderName);
  await button(page, "Register and send OTP").click();
  await page.getByLabel(/^Customer OTP\b/).fill(otp);
  await button(page, "Verify OTP").click();
  await expect(main(page).getByRole("region", { name: "Aadhaar KYC" })).toBeVisible();
  await expect(main(page).getByRole("heading", { name: "Register sender" })).toHaveCount(0);
});

test("verifies Aadhaar OTP e-KYC and rejects a wrong OTP", async () => {
  const kyc = main(page).getByRole("region", { name: "Aadhaar KYC" });
  await kyc.getByRole("textbox", { name: "Aadhaar number" }).fill(aadhaar);
  await kyc.getByRole("checkbox").check();
  await button(page, "Send Aadhaar OTP").click();
  await page.getByLabel(/^Aadhaar OTP\b/).fill("654321");
  await button(page, "Verify e-KYC").click();
  await expect(kyc.getByText(/The OTP is wrong or has expired/)).toBeVisible();
  await page.getByLabel(/^Aadhaar OTP\b/).fill(otp);
  await button(page, "Verify e-KYC").click();
  const sender = main(page).getByRole("region", { name: "Sender details" });
  await expect(sender).toContainText("KYC verified", outcomeTimeout);
  await expect(sender).toContainText(senderName);
  await expect(main(page).getByRole("region", { name: "Sender monthly limit" })).toContainText(
    money(20_000_000),
  );
  await expect(page.getByRole("region", { name: "Aadhaar KYC" })).toHaveCount(0);
});

async function beneficiaryForm(name: string, number: string) {
  await button(page, "Add beneficiary").click();
  const form = page.getByRole("dialog", { name: "Add beneficiary" }).getByRole("form");
  const fields = [
    [form.getByRole("textbox", { name: "Beneficiary name" }), name],
    [form.getByRole("textbox", { name: "Account number", exact: true }), number],
    [form.getByRole("textbox", { name: "Confirm account number" }), number],
    [form.getByRole("textbox", { name: "IFSC" }), ifsc],
  ] as const;
  for (const [field, value] of fields) {
    await expect(field).toHaveValue("");
    await field.fill(value);
  }
  await expect(form).toContainText("Fictional Bank");
  return form;
}

test("adds an unverified beneficiary and keeps the existing Verify account action", async () => {
  await button(page, "Next").click();
  const form = await beneficiaryForm(beneficiaryName, account);
  await form.getByRole("button", { name: "Add", exact: true }).click();
  const list = main(page).getByRole("list", { name: "Saved beneficiaries" });
  await expect(list).toContainText(beneficiaryName);
  await expect(list).toContainText("Fictional Bank");
  await expect(list).toContainText(account);
  await expect(list.getByText("Not verified", { exact: true })).toBeVisible();

  const opening = await readBalance(page);
  await button(page, `Verify account ${beneficiaryName}`).click();
  const dialog = page.getByRole("dialog", { name: "Verify account" });
  await expect(dialog).toContainText("Verification fee ₹3.00");
  await dialog.getByRole("button", { name: "Continue to TPIN" }).click();
  const outcome = await enterTpin(page, credentials);
  expect(outcome.state).toBe("success");
  ids.verify = outcome.id;
  await expectBalance(page, opening - 300);
  const result = page.getByRole("dialog", { name: "Verification successful" });
  await expect(result).toContainText(`Account holder name: ${beneficiaryName.toUpperCase()}`);
  await result.getByRole("button", { name: "Close", exact: true }).click();
  await expect(result).toBeHidden();
  await expect(list.getByText("Verified", { exact: true })).toBeVisible();
  await expect(list).toContainText(`Account holder ${beneficiaryName.toUpperCase()}`);
});

test("verifies before add, shows the name mismatch and upgrades the existing account", async () => {
  const number = "123456789042";
  const name = "Entered name";
  const saved = main(page).getByRole("list", { name: "Saved beneficiaries" });
  const form = await beneficiaryForm(name, number);
  const addResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === "/v1/dmt/senders/beneficiaries",
  );
  await form.getByRole("button", { name: "Add", exact: true }).click();
  const initial = await addResponse;
  expect(initial.status()).toBe(201);
  expect((await initial.json()).verified).toBe(false);
  await expect(saved.getByRole("radio", { name })).toBeVisible();

  const verify = await beneficiaryForm(name, number);
  await verify.getByRole("button", { name: "Verify & add" }).click();
  const fee = page.getByRole("dialog", { name: "Verify & add" });
  await expect(fee).toContainText(
    "A verification fee of ₹3.00 is charged even if you do not add the account.",
  );
  const opening = await readBalance(page);
  await fee.getByRole("button", { name: "Continue to TPIN" }).click();
  expect((await enterTpin(page, credentials)).state).toBe("success");
  await expectBalance(page, opening - 300);
  const result = page.getByRole("dialog", { name: "Verification successful" });
  await expect(result).toContainText("ASHA FICTIONAL (different from the entered name)");
  await expect(result).toContainText(name);
  await expect(result).toContainText(number);
  const upgradeResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === "/v1/dmt/senders/beneficiaries",
  );
  await result.getByRole("button", { name: "Add beneficiary" }).click();
  const upgraded = await upgradeResponse;
  expect(upgraded.status()).toBe(201);
  expect(await upgraded.json()).toMatchObject({
    id: (await initial.json()).id,
    name: "ASHA FICTIONAL",
    verified: true,
  });
  await expect(saved.getByRole("radio", { name: "ASHA FICTIONAL" })).toBeChecked();
  await expect(saved.getByRole("listitem")).toHaveCount(2);
});

test("transfers 1,000 rupees by IMPS and shows the full receipt", async () => {
  await selectBeneficiary(page);
  const opening = await readBalance(page);
  const { fee, total, outcome } = await quoteAndConfirm(page, credentials, "1000");
  expect(fee).toBe(2000);
  expect(total).toBe(102_000);
  expect(outcome.state).toBe("success");
  ids.transfer = outcome.id;
  const result = page.getByRole("dialog", { name: "Transfer successful" });
  await expect(result).toContainText(money(100_000));
  await expect(result.getByText("₹20.00", { exact: true })).toBeVisible();
  await expectBalance(page, opening - total);
  await result.getByRole("button", { name: "Invoice" }).click();
  const invoice = page.getByRole("dialog", { name: "Receipt" });
  const receipt = invoice.getByRole("article", { name: "Money transfer receipt" });
  await expect(receipt).toContainText(mobile);
  await expect(receipt).toContainText(account);
  await expect(receipt).toContainText(ifsc);
  await expect(receipt).toContainText(outcome.partnerRef!);
  await expect(receipt).toContainText(outcome.id);
  await expect(invoice.getByRole("button", { name: "Print", exact: true })).toBeVisible();
  await expect(invoice.getByRole("button", { name: "Share on WhatsApp" })).toBeVisible();
  await invoice.getByRole("button", { name: "Close", exact: true }).click();
  await result.getByRole("button", { name: "New transfer" }).click();
  await expect(main(page).getByLabel("Customer mobile number")).toHaveValue("");
});

test("updates the pending dialog to failed and restores the balance", async () => {
  await lookUp(page);
  await expect(main(page).getByText(senderName, { exact: true })).toBeVisible();
  await button(page, "Next").click();
  await selectBeneficiary(page);
  const opening = await readBalance(page);
  const { total, outcome } = await quoteAndConfirm(page, credentials, "100.12");
  expect(outcome.state).toBe("pending");
  ids.failed = outcome.id;
  const result = page.getByRole("dialog", { name: /^Transfer (pending|failed)$/ });
  await expect(result).toHaveAccessibleName("Transfer pending");
  await expect(result).toHaveAccessibleName("Transfer failed", outcomeTimeout);
  await expect(result).toContainText("The bank declined the transaction.");
  expect(total).toBeGreaterThan(10_012);
  await expectBalance(page, opening);
  await expect(result.getByRole("button", { name: "Invoice" })).toHaveCount(0);
  await result.getByRole("button", { name: "Close", exact: true }).click();
  await expect(main(page).getByRole("region", { name: "Confirm" })).toBeVisible();
});

test("redirects legacy history to Today and opens the shared invoices", async () => {
  await page.goto("/dmt/history");
  await expect(page).toHaveURL(/\/dmt\?tab=today$/);
  await expect(main(page).getByRole("link", { name: "Back to transfer" })).toBeVisible();
  const report = main(page).getByRole("table", { name: "Report" });
  for (const [id, title] of [
    [ids.transfer!, "Money transfer receipt"],
    [ids.verify!, "Account verification receipt"],
  ] as const) {
    const row = report.getByRole("row").filter({ has: page.getByTitle(id, { exact: true }) });
    await expect(row).toContainText(account);
    await row.getByRole("button", { name: "Invoice" }).click();
    const invoice = page.getByRole("dialog", { name: "Receipt" });
    const receipt = invoice.getByRole("article", { name: title });
    await expect(receipt).toContainText(id);
    await expect(receipt).toContainText(account);
    await invoice.getByRole("button", { name: "Close", exact: true }).click();
  }
  const failed = report
    .getByRole("row")
    .filter({ has: page.getByTitle(ids.failed!, { exact: true }) });
  await failed.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("dialog", { name: "Transaction status" })).toContainText("Failed");
});
