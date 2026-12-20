import { expect, request as apiRequest, test as base, type Page } from "@playwright/test";
import { accounts, Applicant, newMobile } from "../onboarding/applicant";
import { apiUrl, resetFixtures } from "../support/helpers";
import { kycOrigin, localSecrets } from "../support/local-deploy";
import { credential, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

test.skip(process.env.E2E_TARGET !== "local-deploy", "Requires the local KYC deployment");
test.use({ baseURL: kycOrigin(), ignoreHTTPSErrors: true });

test.beforeEach(async () => {
  await resetFixtures();
});

const main = (page: Page) => page.getByRole("main");

async function signIn(
  page: Page,
  credentials: Credentials,
  email: string,
  heading: "My queue" | "Dashboard",
) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Staff email" }).fill(email);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
}

test("submitted onboarding application appears in manager open cases and exactly one officer queue", async ({
  browser,
  credentials,
}) => {
  const bffRequest = await apiRequest.newContext({
    baseURL: apiUrl(),
    ignoreHTTPSErrors: true,
  });
  let reviewId: string;
  let mobile: string;
  try {
    mobile = newMobile();
    const applicant = new Applicant(bffRequest, mobile);
    await applicant.signIn();
    await applicant.completeSections();
    await applicant.uploadEvidence();
    await applicant.upload("bank_proof");
    await applicant.checkBank(accounts.success);
    await applicant.agree();
    expect((await applicant.sign()).status).toBe("success");
    const submitted = await applicant.submit();
    expect(submitted.status).toBe("submitted");
    const status = await applicant.call("GET", "/application/status");
    expect(status.reviewId).toBeTruthy();
    reviewId = status.reviewId as string;
  } finally {
    await bffRequest.dispose();
  }

  const managerContext = await browser.newContext({
    baseURL: kycOrigin(),
    ignoreHTTPSErrors: true,
  });
  try {
    const managerPage = await managerContext.newPage();
    await signIn(managerPage, credentials, "kyc_manager@backoffice.example", "Dashboard");
    await managerPage.getByRole("link", { name: "Open cases" }).click();
    await expect(
      managerPage.getByRole("heading", { name: "Open cases", exact: true }),
    ).toBeVisible();

    const openResults = main(managerPage)
      .getByRole("region", { name: /results$/ })
      .first();
    await expect
      .poll(
        async () => {
          await managerPage.reload();
          await expect(openResults).not.toHaveAttribute("aria-busy", "true");
          return main(managerPage).getByRole("cell", { name: reviewId, exact: true }).isVisible();
        },
        { timeout: 30_000, intervals: [1_000, 2_000, 5_000] },
      )
      .toBe(true);
    const openRow = main(managerPage)
      .getByRole("row")
      .filter({ has: managerPage.getByRole("cell", { name: reviewId, exact: true }) });
    await expect(openRow).toContainText(mobile);
  } finally {
    await managerContext.close();
  }

  const officers = ["kyc_officer@backoffice.example", "kyc_officer_2@backoffice.example"];
  const visibleTo: string[] = [];
  for (const email of officers) {
    const context = await browser.newContext({ baseURL: kycOrigin(), ignoreHTTPSErrors: true });
    try {
      const page = await context.newPage();
      const queueResults = main(page)
        .getByRole("region", { name: /results$/ })
        .first();
      await signIn(page, credentials, email, "My queue");
      await expect(queueResults).not.toHaveAttribute("aria-busy", "true");
      await main(page).getByRole("searchbox", { name: "Case reference" }).fill(reviewId);
      await main(page).getByRole("button", { name: "Search" }).click();
      await expect(queueResults).not.toHaveAttribute("aria-busy", "true");
      const rowCell = main(page).getByRole("cell", { name: reviewId, exact: true });
      const elsewhereText = main(page).getByText("This case is assigned to another officer.");
      await expect(rowCell.or(elsewhereText)).toBeVisible();
      if (await rowCell.isVisible()) {
        visibleTo.push(email);
        await main(page).getByRole("button", { name: "Clear filters" }).click();
        await main(page)
          .getByRole("searchbox", { name: "Mobile, agent code, or PAN" })
          .fill(mobile);
        await main(page).getByRole("button", { name: "Search" }).click();
        await expect(queueResults).not.toHaveAttribute("aria-busy", "true");
        await expect(main(page).getByRole("cell", { name: reviewId, exact: true })).toBeVisible();
      } else {
        await expect(
          main(page).getByText("This case is assigned to another officer."),
        ).toBeVisible();
      }
    } finally {
      await context.close();
    }
  }
  expect(visibleTo).toHaveLength(1);
});
