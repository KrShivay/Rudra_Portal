import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { expectBalance, money, readBalance } from "../support/wallet";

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
const main = (page: Page) => page.getByRole("main");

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

async function lookUp(page: Page) {
  await main(page).getByTestId("dmt-sender-mobile").fill(mobile);
  await main(page).getByTestId("dmt-sender-lookup").click();
}

async function enterTpin(
  page: Page,
  credentials: Secrets,
  dialogId: "dmt-verify-tpin" | "dmt-transfer-tpin",
) {
  const tpin = page.getByTestId(dialogId);
  await tpin.getByTestId(`${dialogId}-input`).fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
    ),
    tpin.getByTestId(`${dialogId}-confirm`).click(),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; state: string; partnerRef: string | null };
}

async function selectBeneficiary(page: Page) {
  const content = main(page);
  await content.getByTestId("dmt-beneficiary-search").fill(beneficiaryName);
  await content.getByRole("option", { name: new RegExp(`^${beneficiaryName} `) }).click();
  await expect(content.getByRole("radio", { name: beneficiaryName })).toBeChecked();
  await main(page).getByTestId("dmt-transfer-form-next").click();
}
async function quoteAndConfirm(page: Page, credentials: Secrets, amount: string) {
  const transfer = main(page).getByTestId("dmt-transfer-amount");
  await transfer.getByTestId("dmt-transfer-amount-input").fill(amount);
  await expect(transfer.getByTestId("dmt-transfer-mode-imps")).toBeChecked();
  await main(page).getByTestId("dmt-transfer-form-next").click();
  const review = main(page).getByTestId("dmt-transfer-review");
  const quote = review.getByTestId("dmt-review-quote");
  await expect(quote).toContainText("Cash to collect");
  const text = await quote.innerText();
  const read = (label: string) => {
    const match = new RegExp(`${label}\\s*₹([\\d,]+)\\.(\\d{2})`).exec(text.replace(/\s+/g, " "));
    if (!match) throw new Error(`Quote line ${label} missing in: ${text}`);
    return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
  };
  const fee = read("Customer fee");
  const total = read("Cash to collect");
  expect(total).toBe(read("Amount sent") + fee);
  await expect(review).toContainText(money(total));
  await main(page).getByTestId("dmt-transfer-form-submit").click();
  const outcome = await enterTpin(page, credentials, "dmt-transfer-tpin");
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
  await expect(
    page.getByTestId("home-header").getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
});

test.afterAll(async () => page?.close());

test("registers a new sender with the customer OTP", async () => {
  await main(page).getByTestId("home-service-bc").click();
  await expect(page).toHaveURL(/\/dmt$/);
  await lookUp(page);
  await page.getByTestId("dmt-registration-name").fill(senderName);
  const address = page.getByTestId("dmt-registration-address");
  if (await address.isVisible()) await address.fill("12 MG Road, Bengaluru");
  const dob = page.getByTestId("dmt-registration-dob");
  if (await dob.isVisible()) await dob.fill("1990-01-15");
  const pincode = page.getByTestId("dmt-registration-pincode");
  if (await pincode.isVisible()) await pincode.fill("560001");
  await main(page).getByTestId("dmt-registration-submit").click();
  await page.getByTestId("dmt-registration-otp-input").fill(otp);
  await main(page).getByTestId("dmt-registration-otp-submit").click();
  await expect(main(page).getByTestId("dmt-kyc")).toBeVisible();
  await expect(main(page).getByTestId("dmt-registration-heading")).toHaveCount(0);
});

test("verifies Aadhaar OTP e-KYC and rejects a wrong OTP", async () => {
  const kyc = main(page).getByTestId("dmt-kyc");
  await kyc.getByTestId("dmt-kyc-aadhaar").fill(aadhaar);
  await kyc.getByTestId("dmt-kyc-consent").check();
  await main(page).getByTestId("dmt-kyc-send-otp").click();
  await page.getByTestId("dmt-kyc-otp-input").fill("654321");
  await main(page).getByTestId("dmt-kyc-otp-submit").click();
  await expect(kyc.getByText(/The OTP is wrong or has expired/)).toBeVisible();
  await page.getByTestId("dmt-kyc-otp-input").fill(otp);
  await main(page).getByTestId("dmt-kyc-otp-submit").click();
  const sender = main(page).getByTestId("dmt-sender-details");
  await expect(sender).toContainText("KYC verified", outcomeTimeout);
  await expect(sender).toContainText(senderName);
  await expect(main(page).getByTestId("dmt-sender-limit")).toContainText(money(20_000_000));
  await expect(page.getByTestId("dmt-kyc")).toHaveCount(0);
});

async function beneficiaryForm(name: string, number: string) {
  await main(page).getByTestId("dmt-beneficiary-add").click();
  const form = page
    .getByTestId("dmt-beneficiary-add-dialog")
    .getByTestId("dmt-beneficiary-add-form");
  const fields = [
    [form.getByTestId("dmt-beneficiary-name"), name],
    [form.getByTestId("dmt-beneficiary-account"), number],
    [form.getByTestId("dmt-beneficiary-account-confirm"), number],
    [form.getByTestId("dmt-beneficiary-ifsc"), ifsc],
  ] as const;
  for (const [field, value] of fields) {
    await expect(field).toHaveValue("");
    await field.fill(value);
  }
  await expect(form).toContainText("Fictional Bank");
  return form;
}

test("adds an unverified beneficiary and keeps the existing Verify account action", async () => {
  await main(page).getByTestId("dmt-transfer-form-next").click();
  const form = await beneficiaryForm(beneficiaryName, account);
  await form.getByTestId("dmt-beneficiary-add-submit").click();
  const list = main(page).getByTestId("dmt-beneficiary-list");
  await expect(list).toContainText(beneficiaryName);
  await expect(list).toContainText("Fictional Bank");
  await expect(list).toContainText(account);
  await expect(list.getByText("Not verified", { exact: true })).toBeVisible();

  const opening = await readBalance(page);
  await list
    .getByTestId(/^dmt-beneficiary-row-/)
    .filter({ hasText: beneficiaryName })
    .getByTestId(/^dmt-beneficiary-verify-/)
    .click();
  const dialog = page.getByTestId("dmt-beneficiary-verify-dialog");
  await expect(dialog).toContainText("Verification fee ₹3.00");
  await dialog.getByTestId("dmt-beneficiary-fee-submit").click();
  const outcome = await enterTpin(page, credentials, "dmt-verify-tpin");
  expect(outcome.state).toBe("success");
  ids.verify = outcome.id;
  await expectBalance(page, opening - 300);
  const result = page.getByTestId("dmt-verify-result");
  await expect(result).toHaveAccessibleName("Verification successful");
  await expect(result).toContainText(
    new RegExp(`Account holder name\\s*${beneficiaryName.toUpperCase()}`),
  );
  await result.getByTestId("dmt-verify-result-close").click();
  await expect(result).toBeHidden();
  await expect(list.getByText("Verified", { exact: true })).toBeVisible();
  await expect(list).toContainText(`Account holder ${beneficiaryName.toUpperCase()}`);
});

test("verifies before add, shows the name mismatch and upgrades the existing account", async () => {
  const number = "123456789042";
  const name = "Entered name";
  const saved = main(page).getByTestId("dmt-beneficiary-list");
  const form = await beneficiaryForm(name, number);
  const addResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === "/v1/dmt/senders/beneficiaries",
  );
  await form.getByTestId("dmt-beneficiary-add-submit").click();
  const initial = await addResponse;
  expect(initial.status()).toBe(201);
  const initialBeneficiary = (await initial.json()) as { id: string; verified: boolean };
  expect(initialBeneficiary.verified).toBe(false);
  const savedRadio = saved.getByTestId(`dmt-beneficiary-select-${initialBeneficiary.id}`);
  await expect(savedRadio).toBeVisible();

  const verify = await beneficiaryForm(name, number);
  await verify.getByTestId("dmt-beneficiary-verify-add").click();
  const fee = page.getByTestId("dmt-beneficiary-verify-add-dialog");
  await expect(fee).toContainText(
    "A verification fee of ₹3.00 is charged even if you do not add the account.",
  );
  const opening = await readBalance(page);
  await fee.getByTestId("dmt-beneficiary-fee-submit").click();
  expect((await enterTpin(page, credentials, "dmt-verify-tpin")).state).toBe("success");
  await expectBalance(page, opening - 300);
  const result = page.getByTestId("dmt-verify-result");
  await expect(result).toHaveAccessibleName("Account holder name differs", outcomeTimeout);
  await expect(result).toContainText("Bank account holder: ASHA FICTIONAL.", outcomeTimeout);
  await expect(result).toContainText(name);
  await expect(result).toContainText(number);
  const upgradeResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === "/v1/dmt/senders/beneficiaries",
  );
  await result.getByTestId("dmt-verify-result-add").click();
  const upgraded = await upgradeResponse;
  expect(upgraded.status()).toBe(201);
  expect(await upgraded.json()).toMatchObject({
    id: initialBeneficiary.id,
    name: "ASHA FICTIONAL",
    verified: true,
  });
  await expect(savedRadio).toBeChecked();
  await expect(savedRadio).toHaveAccessibleName("ASHA FICTIONAL");
  await expect(saved.getByTestId(/^dmt-beneficiary-row-/)).toHaveCount(2);
});

test("transfers 1,000 rupees by IMPS and shows the full receipt", async () => {
  await selectBeneficiary(page);
  const opening = await readBalance(page);
  const { fee, total, outcome } = await quoteAndConfirm(page, credentials, "1000");
  expect(fee).toBe(2000);
  expect(total).toBe(102_000);
  expect(outcome.state).toBe("success");
  ids.transfer = outcome.id;
  const result = page.getByTestId("dmt-transfer-result");
  await expect(result).toHaveAccessibleName("Transfer successful");
  await expect(result).toContainText(money(100_000));
  await expect(result.getByText("₹20.00", { exact: true })).toBeVisible();
  await expectBalance(page, opening - total);
  await expect(result.getByTestId("dmt-transfer-result-share")).toBeVisible();
  await result
    .getByTestId(/^dmt-chunk-receipt-/)
    .first()
    .click();
  const invoice = page.getByTestId("payment-receipt");
  await expect(invoice).toContainText(mobile);
  await expect(invoice).toContainText(account);
  await expect(invoice).toContainText(ifsc);
  await expect(invoice).toContainText(/SIMREF\d+/);
  await expect(invoice.getByTestId("payment-receipt-print")).toBeVisible();
  await invoice.getByTestId("payment-receipt-close").click();
  await result.getByTestId("dmt-transfer-result-new").click();
  await expect(main(page).getByTestId("dmt-sender-mobile")).toHaveValue("");
});

test("updates the pending dialog to failed and restores the balance", async () => {
  await lookUp(page);
  await expect(main(page).getByText(senderName, { exact: true })).toBeVisible();
  await main(page).getByTestId("dmt-transfer-form-next").click();
  await selectBeneficiary(page);
  const opening = await readBalance(page);
  const { total, outcome } = await quoteAndConfirm(page, credentials, "100.12");
  expect(outcome.state).toBe("pending");
  ids.failed = outcome.id;
  const result = page.getByTestId("dmt-transfer-result");
  await expect(result).toHaveAccessibleName("Transfer pending");
  await expect(result).toHaveAccessibleName("Transfer failed", outcomeTimeout);
  await expect(result).toContainText("The bank declined the transaction.");
  expect(total).toBeGreaterThan(10_012);
  await expectBalance(page, opening);
  await expect(result.getByTestId("dmt-transfer-result-invoice")).toHaveCount(0);
  await result.getByTestId("dmt-transfer-result-close").click();
  await expect(
    main(page)
      .getByTestId("dmt-transfer-form-heading")
      .filter({ hasText: /^Confirm$/ }),
  ).toBeVisible();
});

test("redirects legacy history to Today and opens the shared invoices", async () => {
  await page.goto("/dmt/history");
  await expect(page).toHaveURL(/\/dmt\?tab=today$/);
  await expect(main(page).getByTestId("dmt-tabs-tab-transfer")).toBeVisible();
  const report = main(page).getByTestId("dmt-today-list");
  for (const id of [ids.transfer!, ids.verify!] as const) {
    const row = report.getByTestId(`dmt-today-row-${id}`);
    await expect(row).toContainText(account);
    await row.getByTestId(`dmt-today-invoice-${id}`).click();
    const invoice = page.getByTestId("payment-receipt-dialog");
    const receipt = invoice.getByTestId("payment-receipt");
    await expect(receipt).toContainText(id);
    await expect(receipt).toContainText(account);
    await invoice.getByTestId("payment-receipt-close").click();
  }
  // Reports are success-only (RULES §3): the failed transfer is not listed.
  await expect(report.getByTestId(`dmt-today-row-${ids.failed!}`)).toHaveCount(0);
});
