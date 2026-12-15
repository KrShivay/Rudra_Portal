import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";

const aadhaar = "234567890124";
const main = (page: Page) => page.getByRole("main");
// Home tiles only; Recent transactions rows also start with the service name.
const serviceTile = (page: Page, name: RegExp) =>
  page.getByRole("region", { name: "Start a transaction" }).getByRole("button", { name });
const button = (page: Page, name: string | RegExp) => main(page).getByRole("button", { name });

async function openDmt(page: Page) {
  await page.goto("/login?apiMockScenario=success");
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    main(page).getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
  await serviceTile(page, /^(?:Money transfer|Transfer)/).click();
  await expect(
    main(page).getByRole("heading", { name: "Money transfer", exact: true }),
  ).toBeVisible();
}

async function capture(page: Page, name: string) {
  const project = test.info().project.name;
  await expect(page.locator("html")).toHaveAttribute(
    "data-rd-theme",
    project.endsWith("-dark") ? "dark" : "light",
  );
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `dmt-${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
  // fullPage screenshots can leave Blink's scrollY out of sync with the compositor on mobile,
  // causing a mid-click scroll snap on the next mousedown; reset scroll so Playwright scrolls cleanly.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
}

async function lookup(page: Page, mobile: string) {
  await main(page).getByLabel("Customer mobile number").fill(mobile);
  await button(page, "Look up").click();
}

test("DMT sender lookup, customer registration and Aadhaar e-KYC", async ({ page }) => {
  await openDmt(page);
  if (test.info().project.name.startsWith("mobile")) {
    const progress = main(page).getByRole("list", { name: "Transfer progress" });
    const current = progress.locator('[aria-current="step"]');
    await expect(current).toBeVisible();
    await expect(current).toContainText("Sender");
  }
  await capture(page, "lookup");
  await lookup(page, "9123456780");
  await main(page).getByLabel("Customer name").fill("Nikhil Fictional");
  await capture(page, "register-sender");
  await button(page, "Register and send OTP").click();
  await expect(main(page).getByLabel("Customer OTP")).toBeVisible();
  await capture(page, "register-otp");
  await main(page).getByLabel("Customer OTP").fill("123456");
  await button(page, "Verify OTP").click();

  const kyc = main(page).getByRole("region", { name: "Aadhaar KYC" });
  await expect(kyc).toBeVisible();
  const fingerprint = kyc.getByRole("tab", { name: "Fingerprint" });
  await fingerprint.click();
  await expect(kyc.getByRole("button", { name: "Detect device" })).toBeVisible();
  await capture(page, "kyc-fingerprint");
  await kyc.getByRole("tab", { name: "Aadhaar OTP" }).click();
  await kyc.getByLabel("Aadhaar number").fill(aadhaar);
  await kyc.getByRole("checkbox", { name: /consented to Aadhaar-based e-KYC/ }).check();
  await capture(page, "kyc-otp-request");
  await kyc.getByRole("button", { name: "Send Aadhaar OTP" }).click();
  await expect(kyc.getByLabel("Aadhaar OTP")).toBeVisible();
  await capture(page, "kyc-otp");
  await kyc.getByLabel("Aadhaar OTP").fill("123456");
  await kyc.getByRole("button", { name: "Verify e-KYC" }).click();
  await expect(main(page).getByRole("region", { name: "Sender details" })).toContainText(
    "Nikhil Fictional",
  );
  await capture(page, "sender-card");
});

async function openBeneficiaries(page: Page) {
  await openDmt(page);
  await lookup(page, "9876543210");
  await button(page, "Next").click();
  await expect(main(page).getByRole("list", { name: "Saved beneficiaries" })).toContainText(
    "Ravi Fictional",
  );
}

async function submitTpin(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await dialog.getByLabel("TPIN", { exact: true }).fill("135790");
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
}

test("DMT beneficiary selection, add dialog, verification and result", async ({ page }) => {
  await openBeneficiaries(page);
  await expect(main(page).getByText("Not verified", { exact: true }).first()).toBeVisible();
  await capture(page, "beneficiaries");
  await main(page).getByRole("combobox", { name: "Search beneficiaries" }).fill("7890");
  const beneficiary = main(page).getByRole("option", { name: /^Ravi Fictional/ });
  await expect(beneficiary).toContainText("Fictional Bank · 1234567890 · FICT0000001");
  await capture(page, "beneficiary-search");
  await beneficiary.click();
  await button(page, "Add beneficiary").click();
  const add = page.getByRole("dialog", { name: "Add beneficiary" });
  await add.getByLabel("Beneficiary name").fill("Entered name");
  await add.getByLabel("Account number", { exact: true }).fill("123456789042");
  await add.getByLabel("Confirm account number").fill("123456789042");
  await add.getByLabel("IFSC").fill("fict0000002");
  await expect(add.getByText("Fictional Bank, Harbour branch")).toBeVisible();
  await capture(page, "add-beneficiary");
  await add.getByRole("button", { name: "Verify & add" }).click();
  const verify = page.getByRole("dialog", { name: "Verify & add" });
  await expect(verify).toContainText(
    "A verification fee of ₹3.00 is charged even if you do not add the account.",
  );
  await capture(page, "verify-and-add-fee");
  await verify.getByRole("button", { name: "Continue to TPIN" }).click();
  await submitTpin(page);
  const result = page.getByRole("dialog", { name: "Verification successful" });
  await expect(result).toContainText("ASHA FICTIONAL (different from the entered name)");
  await expect(result.getByRole("button", { name: "Add beneficiary" })).toBeVisible();
  await capture(page, "verify-and-add-name-mismatch");
  await result.getByRole("button", { name: "Add beneficiary" }).click();
  await expect(main(page).getByRole("radio", { name: "ASHA FICTIONAL" })).toBeChecked();
});

async function reviewTransfer(page: Page, amount: string, captureSteps = false) {
  await openBeneficiaries(page);
  await main(page).getByRole("radio", { name: "Ravi Fictional" }).check();
  await button(page, "Next").click();
  await main(page).getByLabel("Amount (₹)").fill(amount);
  await expect(main(page).getByRole("region", { name: "Fee quote" })).toContainText(
    "Collect from customer",
  );
  if (captureSteps) await capture(page, "amount-and-fee");
  await button(page, /^Review and confirm/).click();
  await expect(main(page).getByRole("region", { name: "Confirm" })).toBeVisible();
  if (captureSteps) await capture(page, "review");
  await button(page, "Continue to TPIN").click();
  await submitTpin(page);
}

for (const [status, amount, title] of [
  ["pending", "1000.11", "Transfer pending"],
  ["failed", "1000.13", "Transfer failed"],
  ["success", "1000", "Transfer successful"],
] as const) {
  test(`DMT ${status} transfer result`, async ({ page }) => {
    await reviewTransfer(page, amount, status === "success");
    const result = page.getByRole("dialog", { name: title });
    await expect(result).toBeVisible();
    await capture(page, `transfer-${status}`);
    if (status === "success") {
      await result.getByRole("button", { name: "Invoice" }).click();
      const invoice = page.getByRole("dialog", { name: "Receipt" });
      const receipt = invoice.getByRole("article", { name: "Money transfer receipt" });
      await expect(receipt).toContainText("1234567890");
      await capture(page, "transfer-receipt");
    }
  });
}

test("DMT Today report and invoice", async ({ page }) => {
  await openDmt(page);
  await main(page).getByRole("link", { name: "Transfer history" }).click();
  await expect(page).toHaveURL(/\/dmt\?tab=today$/);
  const mobile = test.info().project.name.startsWith("mobile");
  if (mobile) {
    await main(page).getByRole("button", { name: "Filter" }).click();
  }
  await main(page).getByRole("button", { name: "Successful" }).click();
  if (mobile) {
    await main(page).getByRole("listitem").first().getByText("Details", { exact: true }).click();
  }
  const invoiceButton = main(page).getByRole("button", { name: "Invoice" }).first();
  await expect(invoiceButton).toBeVisible();
  await capture(page, "today");
  await invoiceButton.click();
  const invoice = page.getByRole("dialog", { name: "Receipt" });
  await expect(invoice.getByRole("button", { name: "Print", exact: true })).toBeVisible();
  await capture(page, "today-invoice");
});
