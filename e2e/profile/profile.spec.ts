import { expect, test as base, type Page } from "@playwright/test";
import { adminOrigin, localSecrets } from "../support/local-deploy";
import { fixtures, resetFixtures } from "../support/helpers";
import { signInAgent, signInStaff, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");
const certificate = {
  name: "certificate.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
};

test.beforeEach(async ({ page, credentials }) => {
  await resetFixtures();
  await signInAgent(page, credentials, fixtures.ready);
});

test("saves business details with a PIN code lookup", async ({ page }) => {
  await page.goto("/profile/details");
  await main(page).getByTestId("profile-details-save").click();
  await expect(main(page).getByText("Enter at least 2 characters.")).toBeVisible();
  await expect(main(page).getByText("Enter at least 3 characters.")).toBeVisible();
  await expect(main(page).getByText("Enter a 6 digit PIN code.")).toBeVisible();

  await page.getByTestId("profile-details-business-name").fill("Fixture Traders");
  await page.getByTestId("profile-details-address-line-1").fill("12 Market Road");
  await page.getByTestId("profile-details-pin-code").fill("999999");
  await expect(page.getByText("We could not find this PIN code.")).toBeVisible();
  await page.getByTestId("profile-details-pin-code").fill("110001");
  await page.getByTestId("profile-details-post-office").click();
  await page.getByRole("option", { name: "Connaught Place" }).click();
  await expect(page.getByTestId("profile-details-state")).toHaveValue("Delhi");
  await page.getByTestId("profile-details-save").click();
  await expect(page.getByTestId("profile-details-success")).toHaveText("Details saved.");
  await page.reload();
  await expect(page.getByTestId("profile-details-business-name")).toHaveValue("Fixture Traders");
  await expect(page.getByTestId("profile-details-pin-code")).toHaveValue("110001");
});

test("uploads, previews and rejects a bad IIBF certificate, then back office rejects it", async ({
  page,
  browser,
  credentials,
}) => {
  await page.goto("/profile/iibf");
  await expect(main(page).getByText("Not uploaded", { exact: true })).toBeVisible();
  await page.getByTestId("profile-iibf-file").setInputFiles({
    name: "fake.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<html>"),
  });
  await expect(page.getByTestId("profile-iibf-error")).toHaveText(
    "The file contents do not match its type.",
  );
  await page.getByTestId("profile-iibf-file").setInputFiles(certificate);
  await page.getByTestId("profile-iibf-upload").click();
  await expect(main(page).getByText("Pending review", { exact: true }).first()).toBeVisible();
  await page.getByTestId("profile-iibf-view").click();
  await expect(page.getByTestId("profile-iibf-preview")).toBeVisible();
  await page.getByTestId("profile-iibf-preview").getByTestId("profile-iibf-close").click();

  // Back office rejects with a reason; the agent sees it.
  const staff = await browser.newContext({ baseURL: adminOrigin(), ignoreHTTPSErrors: true });
  const admin = await staff.newPage();
  await signInStaff(admin, credentials, "manager");
  await admin
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "IIBF certificates" })
    .click();
  await admin
    .getByRole("button", { name: /^Open certificate for/ })
    .first()
    .click();
  const review = admin.getByRole("dialog", { name: "IIBF certificate" });
  await review.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(
    review.getByText("Enter a reason of at least 3 characters to reject."),
  ).toBeVisible();
  await review.getByLabel("Rejection reason").fill("Certificate image is blurred");
  await review.getByRole("button", { name: "Reject", exact: true }).click();
  const confirm = admin.getByRole("dialog", { name: "Confirm IIBF decision" });
  await confirm.getByRole("button", { name: "Confirm decision", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(review).toBeHidden();
  await staff.close();

  await page.reload();
  await expect(
    main(page).getByText("Rejected: Certificate image is blurred. Upload a new certificate."),
  ).toBeVisible();
  await expect(page.getByTestId("profile-iibf-file")).toBeVisible();
});

test("shows the referral code and records terms acceptance", async ({ page }) => {
  await page.goto("/profile/referrals");
  await expect(page.getByTestId("profile-referral-code")).toHaveText(/^[A-Z0-9]{8}$/);
  await page.goto("/profile/terms");
  await page.getByTestId("profile-terms-accept-referral_terms").click();
  await expect(page.getByText(/Accepted on .* IST\./)).toHaveCount(2);
  await page.reload();
  await expect(page.getByText(/Accepted on .* IST\./)).toHaveCount(2);
  await expect(page.getByTestId("profile-terms-accept-referral_terms")).toHaveCount(0);
});

test("prints the profile sheet", async ({ page }) => {
  await page.goto("/profile/print");
  await expect(page.getByTestId("profile-print-title")).toContainText(/Agent profile:/);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("profile-print-action")).toBeHidden();
});
