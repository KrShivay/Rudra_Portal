import { expect, test as base, type Browser, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resetFixtures } from "../support/helpers";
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

const staff = {
  officer: "kyc_officer@backoffice.example",
  officerTwo: "kyc_officer_2@backoffice.example",
  manager: "kyc_manager@backoffice.example",
} as const;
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

// Core reviews sync one page per request: refresh until the sync notice is gone.
async function settle(page: Page) {
  const results = main(page)
    .getByRole("region", { name: /results$/ })
    .first();
  const notice = main(page).getByText(/More reviews are syncing/);
  for (let attempt = 0; attempt < 12; attempt++) {
    await expect(results).not.toHaveAttribute("aria-busy", "true");
    if (!(await notice.isVisible())) return;
    await main(page).getByRole("button", { name: "Refresh" }).click();
  }
  await expect(notice).toBeHidden();
}

function select(page: Page, label: string | RegExp) {
  return page
    .getByRole("combobox", { name: label })
    .or(page.getByRole("button", { name: label }))
    .first();
}

async function choose(page: Page, label: string | RegExp, option: string | RegExp) {
  await select(page, label).click();
  await page.getByRole("option", { name: option }).first().click();
}

async function openCase(page: Page, link: string | RegExp) {
  await main(page).getByRole("link", { name: link }).first().click();
  await expect(main(page).getByRole("heading", { name: /^Case (review|details)$/ })).toBeVisible();
}

async function otherOfficerCase(browser: Browser, credentials: Credentials) {
  const context = await browser.newContext({ baseURL: kycOrigin(), ignoreHTTPSErrors: true });
  try {
    const page = await context.newPage();
    await signIn(page, credentials, staff.officerTwo, "My queue");
    await settle(page);
    const href = await main(page).getByRole("link", { name: /case$/ }).first().getAttribute("href");
    expect(href).toMatch(/^\/officer\/cases\//);
    return href!;
  } finally {
    await context.close();
  }
}

test("officer sees the assigned queue and cannot approve with a rejected document", async ({
  page,
  credentials,
}) => {
  await signIn(page, credentials, staff.officer, "My queue");
  await settle(page);
  await expect(main(page).getByRole("link", { name: "Review case" }).first()).toBeVisible();
  await openCase(page, "Review case");

  const approve = main(page).getByRole("button", { name: "Approve case" });
  const reject = main(page).getByRole("button", { name: "Reject case" });
  await expect(approve).toBeDisabled();
  const approveDocs = main(page).getByRole("button", { name: /^Approve (?!case$)/ });
  const rejectDocs = main(page).getByRole("button", { name: /^Reject (?!case$)/ });
  const count = await approveDocs.count();
  expect(count).toBeGreaterThan(0);

  await rejectDocs.first().click();
  const viewDocs = main(page).getByRole("button", { name: /^View document: / });
  for (let index = 1; index < count; index++) {
    // Approve is enabled only after the officer has opened that document.
    await viewDocs.nth(index).click();
    await expect(approveDocs.nth(index)).toBeEnabled();
    await approveDocs.nth(index).click();
  }
  await main(page)
    .getByRole("textbox", { name: /^Final remark/ })
    .fill("Checked every document.");
  await expect(approve).toBeDisabled();

  await expect(reject).toBeDisabled();
  await choose(page, /rejection reason$/, /unreadable/i);
  await choose(page, /^Case rejection reason/, /unreadable/i);
  await expect(reject).toBeEnabled();
  await reject.click();
  await page
    .getByRole("dialog", { name: "Reject this case?" })
    .getByRole("button", {
      name: "Confirm decision",
    })
    .click();
  await page
    .getByRole("alertdialog", { name: "Case rejected" })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(main(page).getByText("Checked every document.")).toBeVisible();
  await expect(reject).toHaveCount(0);
});

test("manager sees counts and reassigns an open review with a reason", async ({
  page,
  credentials,
}) => {
  await signIn(page, credentials, staff.manager, "Dashboard");
  await expect(main(page).getByText("Officers activity").first()).toBeVisible();
  await settle(page);
  const rows = main(page).getByRole("table", { name: "Officers activity" }).getByRole("row");
  await expect(rows.filter({ hasText: "Fictional KYC Officer Two" })).toHaveCount(1);
  await expect(
    main(page)
      .getByRole("table", { name: "Officers activity" })
      .getByRole("columnheader", { name: "Assigned", exact: true }),
  ).toBeVisible();

  await page.goto("/manager/report");
  await settle(page);
  await choose(page, /^Status/, "Assigned");
  await main(page).getByRole("button", { name: "Apply filters" }).click();
  await openCase(page, "View case");
  const history = main(page).getByRole("heading", { name: "Assignment history" });
  await main(page).getByRole("button", { name: "Reassign" }).click();
  const dialog = page.getByRole("dialog", { name: "Reassign case" });
  await dialog
    .getByRole("combobox", { name: /^Officer/ })
    .or(dialog.getByRole("button", { name: /^Officer/ }))
    .first()
    .click();
  await page.getByRole("option").nth(1).click();
  const reason = `Workload balancing ${Date.now()}`;
  await dialog.getByRole("textbox", { name: /^Reason/ }).fill(reason);
  await dialog.getByRole("button", { name: "Confirm reassignment" }).click();
  await expect(dialog).toBeHidden();
  await page
    .getByRole("alertdialog", { name: "Case reassigned" })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(history).toBeVisible();
  await expect(main(page).getByText(reason)).toBeVisible();
});

test("a staff shop address correction opens a new pending review visible to the manager", async ({
  page,
  credentials,
}) => {
  await signIn(page, credentials, staff.officer, "My queue");
  await settle(page);
  const fixtureRow = main(page)
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: /^999900000[1-6]$/ }) })
    .filter({ has: page.getByRole("link", { name: "Review case" }) });
  while ((await fixtureRow.count()) === 0) {
    const next = main(page).getByRole("button", { name: "Next page" });
    if (!(await next.isVisible()) || (await next.isDisabled())) break;
    await next.click();
    await expect(
      main(page)
        .getByRole("region", { name: /results$/ })
        .first(),
    ).not.toHaveAttribute("aria-busy", "true");
  }
  const targetRow = fixtureRow.first();
  await expect(targetRow).toBeVisible();
  const mobile = (
    await targetRow.getByRole("cell", { name: /^999900000[1-6]$/ }).innerText()
  ).trim();
  await targetRow.getByRole("link", { name: "Review case" }).click();
  await expect(main(page).getByRole("heading", { name: /^Case (review|details)$/ })).toBeVisible();
  const approvals = main(page).getByRole("button", { name: /^Approve (?!case$)/ });
  const views = main(page).getByRole("button", { name: /^View document: / });
  for (const [index, button] of (await approvals.all()).entries()) {
    await views.nth(index).click();
    await expect(button).toBeEnabled();
    await button.click();
  }
  await main(page)
    .getByLabel(/^Final remark/)
    .fill("Verified the original KYC evidence.");
  await main(page).getByRole("button", { name: "Approve case" }).click();
  await page.getByRole("button", { name: "Confirm decision" }).click();
  await page
    .getByRole("alertdialog", { name: "Case approved" })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(main(page).getByText("Verified the original KYC evidence.")).toBeVisible();
  await page.getByRole("button", { name: /Fictional KYC Officer/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await signIn(page, credentials, staff.manager, "Dashboard");
  await page.goto("/agent-profile");
  await main(page)
    .getByRole("searchbox", { name: /^Mobile, agent code, or PAN/ })
    .fill(mobile);
  await main(page).getByRole("button", { name: "Search" }).click();
  await main(page).getByRole("button", { name: "Edit Shop address" }).click();
  await main(page)
    .getByRole("textbox", { name: "Shop address", exact: true })
    .fill("18 Sample Lane");
  await main(page).getByLabel("Reason code").selectOption("INFORMATION_MISMATCH");
  await main(page).getByLabel("Correction reason").fill("Verified updated shop evidence.");
  await main(page).getByRole("button", { name: "Submit correction" }).click();
  await page.getByRole("button", { name: "Confirm correction" }).click();
  const createdDialog = page.getByRole("alertdialog", { name: "Pending review created" });
  const success = createdDialog.getByText(/^New pending review created\. Reference kr_/);
  await expect(success).toBeVisible();
  const reference = (await success.innerText()).split(" ").at(-1)!;
  await createdDialog.getByRole("button", { name: "Close" }).click();

  await page.goto("/manager/report");
  await settle(page);
  await main(page)
    .getByRole("searchbox", { name: /^Mobile, agent code, or PAN/ })
    .fill(mobile);
  await main(page).getByRole("button", { name: "Apply filters" }).click();
  await settle(page);
  const link = page
    .getByRole("link", { name: "View case" })
    .and(page.locator(`a[href="/manager/cases/${reference}"]`));
  const row = main(page).getByRole("row").filter({ has: link });
  await expect(row).toContainText(/Pending|Assigned/);
  await expect(row).toContainText(mobile);
  await row.getByRole("link", { name: "View case" }).click();
  await main(page).getByRole("button", { name: "Shop details" }).last().click();
  await expect(main(page).getByText("18 Sample Lane")).toBeVisible();
  await expect(main(page).getByText("Verified updated shop evidence.")).toBeVisible();
});

test("manager exports a CSV without Aadhaar or PAN values", async ({ page, credentials }) => {
  await signIn(page, credentials, staff.manager, "Dashboard");
  await page.goto("/manager/report");
  await settle(page);
  const exportCsv = main(page).getByRole("button", { name: "Export CSV" });
  await expect(exportCsv).toBeEnabled();
  const download = page.waitForEvent("download");
  await exportCsv.click();
  const file = await (await download).path();
  const csv = await readFile(file, "utf8");
  const [header, ...rows] = csv.trim().split("\r\n");
  expect(header).toBe(
    '"review_ref","agent_mobile","status","officer","submitted","decided","reason_codes"',
  );
  expect(rows.length).toBeGreaterThan(0);
  expect(csv).not.toMatch(/(?<![-\w])\d{12}(?![-\w])|\b[A-Z]{5}\d{4}[A-Z]\b|XXXX/);
});

test("officer cannot open another officer's review", async ({ page, browser, credentials }) => {
  const foreign = await otherOfficerCase(browser, credentials);
  await signIn(page, credentials, staff.officer, "My queue");
  await page.goto(foreign);
  const missingDialog = page.getByRole("alertdialog", { name: "Request failed" });
  await expect(missingDialog.getByText("This record could not be found.")).toBeVisible();
  await missingDialog.getByRole("button", { name: "Close" }).click();
  await expect(main(page).getByRole("heading", { name: "Case review" })).toHaveCount(0);
});

for (const email of ["admin@backoffice.example", "officer@backoffice.example"]) {
  test(`${email} cannot sign in on the KYC origin`, async ({ page, credentials }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "Staff email" }).fill(email);
    await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText("Access denied");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });
}
