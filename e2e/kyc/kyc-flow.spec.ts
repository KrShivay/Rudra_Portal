import { expect, test as base, type Page } from "@playwright/test";
import { adminOrigin } from "../support/local-deploy";
import { apiUrl, fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { goodCapture, mockRdService } from "../support/rd-service";
import {
  agentId,
  auditRows,
  signInAgent,
  signInStaff,
  simPost,
  type Credentials,
} from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");
const consent = /^I consent to use my Aadhaar number/;
const otpOk = "123456";

async function startAadhaar(page: Page, aadhaar: string) {
  await main(page).getByRole("textbox", { name: "Aadhaar number" }).fill(aadhaar);
  await main(page).getByLabel(consent).check();
  await main(page).getByRole("button", { name: "Send Aadhaar OTP" }).click();
}

async function captureFingerprint(page: Page) {
  const panel = main(page).getByRole("region", { name: "Biometric capture" });
  const detect = panel.getByRole("button", { name: "Detect device" });
  const capture = panel.getByRole("button", { name: /^(Capture|Capture again|Retry)$/ });
  await detect.or(capture).first().waitFor();
  if (await detect.isVisible()) await detect.click();
  await capture.click();
}

async function otpStep(page: Page, aadhaar: string) {
  await startAadhaar(page, aadhaar);
  await expect(main(page).getByText(/Enter the 6-digit OTP sent for Aadhaar/)).toBeVisible();
}

test.beforeEach(async () => {
  await resetFixtures();
});

test("completes eKYC with the Aadhaar OTP and a fingerprint, then re-KYC", async ({
  page,
  credentials,
}) => {
  const rd = await mockRdService(page);
  await signInAgent(page, credentials, fixtures.ready);
  const id = await agentId(page, apiUrl());

  const banner = page.getByText("Complete your KYC to keep using all services.");
  await expect(banner).toBeVisible();
  await page
    .getByRole("button", { name: "Verify now" })
    .or(page.getByRole("link", { name: "Verify now" }))
    .click();
  await expect(page).toHaveURL(/\/kyc$/);
  await expect(main(page).getByText("Not started", { exact: true })).toBeVisible();

  // Form validation, an unknown Aadhaar and a bank outage.
  await main(page).getByRole("button", { name: "Send Aadhaar OTP" }).click();
  await expect(main(page).getByText("Enter the 12-digit Aadhaar number.")).toBeVisible();
  await expect(main(page).getByText("Consent is required to continue.")).toBeVisible();
  await startAadhaar(page, "234567890009");
  await expect(main(page).getByRole("alert")).toContainText(/couldn't verify Aadhaar|not found/i);
  await startAadhaar(page, "234567890013");
  await expect(main(page).getByRole("alert")).toContainText(/unavailable|try again/i);

  // Wrong OTP, an expired OTP, then resend after the cooldown.
  await startAadhaar(page, "234567890124");
  await expect(main(page).getByText(/Enter the 6-digit OTP sent for Aadhaar/)).toBeVisible();
  await main(page).getByLabel("Aadhaar OTP").fill("000000");
  await main(page).getByRole("button", { name: "Verify OTP" }).click();
  const otpError = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(otpError.getByText("Check the Aadhaar OTP and try again.")).toBeVisible();
  await otpError.getByRole("button", { name: "Close" }).click();
  await simPost("/_sim/kyc/state", { agentIds: [id], state: "expire_otp" });
  await main(page).getByLabel("Aadhaar OTP").fill(otpOk);
  await main(page).getByRole("button", { name: "Verify OTP" }).click();
  const expiredError = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(expiredError.getByText(/expired/i)).toBeVisible();
  await expiredError.getByRole("button", { name: "Close" }).click();
  await expect(main(page).getByRole("timer")).toContainText(/Resend in 0:\d\d/);
  // Verifying before the resend finishes hits the per-agent lock (409), so wait for the response.
  const resent = page.waitForResponse(
    (response) => response.url().includes("/resend") && response.request().method() === "POST",
    { timeout: 40_000 },
  );
  await main(page).getByRole("button", { name: "Resend OTP" }).click({ timeout: 40_000 });
  expect((await resent).ok()).toBe(true);
  await main(page).getByLabel("Aadhaar OTP").fill(otpOk);
  await main(page).getByRole("button", { name: "Verify OTP" }).click();

  // Biometric: poor quality, unregistered device, then a good capture.
  await expect(main(page).getByText(/OTP verified for Aadhaar/)).toBeVisible();
  rd.capture = { qScore: 39, dc: "fictional-device" };
  await captureFingerprint(page);
  await expect(main(page).getByRole("alert")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Complete eKYC" })).toBeDisabled();
  rd.capture = { qScore: 80, dc: "UNREG-0001" };
  await captureFingerprint(page);
  await main(page).getByRole("button", { name: "Complete eKYC" }).click();
  await expect(main(page).getByRole("alert")).toContainText(
    "Use a registered device to scan the fingerprint.",
  );
  await expect(main(page).getByRole("button", { name: "Complete eKYC" })).toBeDisabled();
  rd.capture = goodCapture;
  await captureFingerprint(page);
  await main(page).getByRole("button", { name: "Complete eKYC" }).click();
  await expect(main(page).getByText("Verified", { exact: true })).toBeVisible();
  await expect(main(page).getByText("Your KYC is complete. Nothing more to do.")).toBeVisible();
  await expect(banner).toHaveCount(0);

  // Re-KYC.
  await simPost("/_sim/kyc/state", { agentIds: [id], state: "rekyc_due" });
  await page.goto("/dashboard");
  await expect(page.getByText("Your KYC is due for renewal.")).toBeVisible();
  await page.goto("/kyc");
  await expect(main(page).getByRole("heading", { name: "Renew your KYC" })).toBeVisible();
  await otpStep(page, "234567890124");
  await main(page).getByLabel("Aadhaar OTP").fill(otpOk);
  await main(page).getByRole("button", { name: "Verify OTP" }).click();
  await captureFingerprint(page);
  await main(page).getByRole("button", { name: "Complete eKYC" }).click();
  await expect(main(page).getByText("Your KYC is complete. Nothing more to do.")).toBeVisible();
});

test("partner KYC lists pending items for a distributor only", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.distributor);
  await page.goto("/kyc");
  const partners = main(page).getByRole("region", { name: "Partner KYC" });
  await expect(partners.getByRole("listitem")).toHaveCount(3);
  await expect(partners.getByText(/XXXXXX\d{4}/).first()).toBeVisible();
  await page.context().clearCookies();

  const other = await page.context().browser()!.newContext({ ignoreHTTPSErrors: true });
  const second = await other.newPage();
  await signInAgent(second, credentials, fixtures.ready);
  await second.goto("/kyc");
  await expect(second.getByRole("heading", { name: "KYC status" })).toBeVisible();
  await expect(second.getByRole("region", { name: "Partner KYC" })).toHaveCount(0);
  await other.close();
});

test("shows the KYC record and documents for the agent and a managed partner", async ({
  page,
  browser,
  credentials,
}) => {
  await signInAgent(page, credentials, fixtures.ready);
  const id = await agentId(page, apiUrl());
  await simPost("/_sim/kyc/state", { agentIds: [id], state: "verified" });
  await page.goto("/kyc");
  const record = main(page).getByRole("region", { name: "My KYC record" });
  for (const title of [
    "Personal details",
    "Address",
    "Aadhaar",
    "Bank account",
    "Shop details",
    "eKYC capture",
  ])
    await expect(record.getByRole("region", { name: title })).toBeVisible();
  await expect(record.getByText(/^XXXXXXXX\d{4}$/)).toBeVisible();
  await expect(record.getByRole("heading", { level: 4 })).toHaveCount(5);
  // Images render as thumbnails, a PDF opens in the viewer, and a new type renders like the rest.
  await expect(record.getByRole("img", { name: "Aadhaar card (front)" })).toBeVisible();
  await expect(record.getByRole("img", { name: "Shop photo (night)" })).toBeVisible();
  await expect(record.getByText("The account number is not readable")).toBeVisible();
  await record.getByRole("button", { name: "View PAN card" }).click();
  await expect(record.locator('iframe[title="PAN card (PDF)"]')).toBeVisible();
  const download = page.waitForEvent("download");
  await record.getByRole("button", { name: "Download PAN card" }).click();
  expect((await download).suggestedFilename()).toBe("PAN card.pdf");

  // A distributor opens a managed partner's record; an unmanaged ID is refused.
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const partnerPage = await context.newPage();
  await signInAgent(partnerPage, credentials, fixtures.distributor);
  await partnerPage.goto("/kyc");
  await partnerPage
    .getByRole("link", { name: /^View KYC record of/ })
    .first()
    .click();
  await expect(partnerPage).toHaveURL(/\/kyc\/partners\/[0-9a-f-]{36}$/);
  await expect(partnerPage.getByRole("heading", { name: "Partner KYC record" })).toBeVisible();
  await expect(partnerPage.getByRole("heading", { level: 4 })).toHaveCount(5);
  await expect(partnerPage.getByRole("img", { name: "Shop photo (night)" })).toBeVisible();
  await partnerPage.goto("/kyc/partners/00000000-0000-4000-8000-000000000000");
  await expect(partnerPage.getByText("The KYC record is unavailable. Try again.")).toBeVisible();
  await context.close();
});

test("back office shows the KYC record to a manager, not to support, and audits document views", async ({
  page,
  browser,
  credentials,
}) => {
  await signInAgent(page, credentials, fixtures.ready);
  const id = await agentId(page, apiUrl());
  await simPost("/_sim/kyc/state", { agentIds: [id], state: "verified" });
  const staff = await browser.newContext({ baseURL: adminOrigin(), ignoreHTTPSErrors: true });
  const manager = await staff.newPage();
  await signInStaff(manager, credentials, "manager");
  await manager
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Agents", exact: true })
    .click();
  await manager.getByLabel("Mobile, PAN, or agent code").fill(fixtures.ready);
  await manager.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  await manager.locator("main a[href^='/agents/']").click();
  await manager.getByRole("button", { name: "KYC record", exact: true }).click();
  await expect(manager.getByText("Personal details")).toBeVisible();
  await expect(manager.getByRole("heading", { name: "PAN card" })).toBeVisible();
  await manager.getByRole("button", { name: "View PAN card" }).click();
  await expect(
    manager.getByRole("dialog", { name: "PAN card" }).locator('iframe[title="PAN card"]'),
  ).toBeVisible();
  const viewed = await auditRows(id, "admin.agent.kyc.document.viewed", "target");
  expect(viewed.length).toBeGreaterThan(0);
  expect(JSON.stringify(viewed)).toMatch(/documentId|document_id/);

  // Support needs its own context: the manager session cookie would skip the login form.
  const supportContext = await browser.newContext({
    baseURL: adminOrigin(),
    ignoreHTTPSErrors: true,
  });
  const supportPage = await supportContext.newPage();
  await signInStaff(supportPage, credentials, "support");
  await supportPage
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Agents", exact: true })
    .click();
  await supportPage.getByLabel("Mobile, PAN, or agent code").fill(fixtures.ready);
  await supportPage.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  await supportPage.locator("main a[href^='/agents/']").click();
  await expect(supportPage.getByRole("button", { name: "Reset PIN", exact: true })).toBeVisible();
  await expect(supportPage.getByRole("button", { name: "KYC record", exact: true })).toHaveCount(0);
  await supportContext.close();
  await staff.close();
});
