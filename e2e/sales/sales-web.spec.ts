import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "../support/a11y";
import { readCaptcha } from "../support/helpers";
import {
  ensureDrilldownReport,
  readSalesOtp,
  salesStorageStatePath,
  seedFieldActivity,
  type DrilldownReportInfo,
  type FieldSeedResult,
} from "./field-setup";

const managerMobile = "9999109002"; // E2E-ZH-1 (sales_manager, sees E2E-SH-1 + overdue + reports)
const STORAGE_MAX_AGE_MS = 10 * 60 * 1000;

async function ensureSalesWebSession(browser: Browser, baseURL: string | undefined) {
  if (
    existsSync(salesStorageStatePath) &&
    Date.now() - statSync(salesStorageStatePath).mtimeMs < STORAGE_MAX_AGE_MS
  ) {
    const reused = await browser.newContext({
      baseURL,
      ignoreHTTPSErrors: true,
      geolocation: { latitude: 12.9716, longitude: 77.5946 },
      permissions: ["geolocation"],
      viewport: { width: 1440, height: 900 },
      storageState: salesStorageStatePath,
    });
    const probe = await reused.newPage();
    await probe.goto("/");
    const signedIn = await probe
      .getByTestId("sales-shell")
      .waitFor({ state: "visible", timeout: 4000 })
      .then(
        () => true,
        () => false,
      );
    await probe.close();
    if (signedIn) return reused;
    await reused.close();
  }

  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto("/");
  const captchaResPromise = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/sales/auth/v1/captcha" &&
      r.request().method() === "GET" &&
      r.ok(),
  );
  await page.reload();
  const captchaBody = (await (await captchaResPromise).json()) as { id: string };
  await expect(page.getByTestId("sales-signin")).toBeVisible();
  await expect(page.getByTestId("sales-image")).toBeVisible();

  await page.getByTestId("sales-mobile").fill(managerMobile);
  await page.getByTestId("sales-captcha").fill(await readCaptcha(captchaBody.id));
  await page.getByTestId("sales-send").click();

  await expect(page.getByTestId("sales-otp")).toBeVisible();
  await page.getByTestId("sales-otp").fill(await readSalesOtp(managerMobile));
  await page.getByTestId("sales-verify").click();
  await expect(page.getByTestId("sales-shell")).toBeVisible({ timeout: 15_000 });

  mkdirSync(dirname(salesStorageStatePath), { recursive: true });
  await context.storageState({ path: salesStorageStatePath });
  await page.close();
  return context;
}

async function setTheme(page: Page, mode: "light" | "dark") {
  await page.getByTestId("sales-theme").click();
  await page.getByTestId(`sales-theme-${mode}`).click();
  if (mode === "dark") {
    await expect(page.locator("html")).toHaveAttribute("data-rd-dark", "");
  } else {
    await expect(page.locator("html")).not.toHaveAttribute("data-rd-dark", "");
  }
}

async function checkNoHorizontalScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `${label}: horizontal overflow (${overflow.scrollWidth} > ${overflow.clientWidth})`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

async function checkScreenViews(page: Page, name: string, rootId: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setTheme(page, "light");
  await expect(page.getByTestId(rootId)).toBeVisible();
  await expectNoA11yViolations(page);

  await setTheme(page, "dark");
  await expect(page.getByTestId(rootId)).toBeVisible();
  await expectNoA11yViolations(page);

  await setTheme(page, "light");
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByTestId(rootId)).toBeVisible();
  await checkNoHorizontalScroll(page, `${name}-360-en`);

  await page.getByTestId("sales-language").click();
  await expect(page.getByTestId(rootId)).toBeVisible();
  await checkNoHorizontalScroll(page, `${name}-360-hi`);

  // Restore EN desktop.
  await page.getByTestId("sales-language").click();
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function expectImageLoaded(page: Page, testId: string) {
  const img = page.getByTestId(testId);
  await expect(img).toBeVisible();
  await expect
    .poll(async () => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0)))
    .toBeGreaterThan(0);
}

function todayIst(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
}

test.describe("Sales web sign-in", () => {
  test("sign-in screen renders and passes axe at desktop and 360px", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("sales-signin")).toBeVisible();
    await expect(page.getByTestId("sales-image")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.setViewportSize({ width: 360, height: 800 });
    await checkNoHorizontalScroll(page, "signin-360");
    await expectNoA11yViolations(page);
  });
});

test.describe("Sales web signed-in screens", () => {
  let context: BrowserContext;
  let page: Page;
  let seeded: FieldSeedResult;
  let drilldownReport: DrilldownReportInfo;

  test.beforeAll(async ({ browser }) => {
    seeded = await seedFieldActivity("9999109003");
    drilldownReport = await ensureDrilldownReport();
    context = await ensureSalesWebSession(browser, test.info().project.use.baseURL);
    page = await context.newPage();
    await page.goto("/");
    await expect(page.getByTestId("sales-shell")).toBeVisible();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test("home screen: light/dark axe and 360px EN/HI overflow", async () => {
    await page.getByTestId("sales-home-link").click();
    await checkScreenViews(page, "home", "sales-home");
  });

  test("team list and field employee day (check-in punch and both trail points)", async () => {
    await page.getByTestId("sales-team-link").click();
    await checkScreenViews(page, "team", "sales-team-screen");

    // Open the seeded field employee directly by ID.
    const memberLink = page.getByTestId(`sales-team-row-link-${seeded.employeeId}`);
    await expect(memberLink).toBeVisible();
    await memberLink.click();

    await expect(page.getByTestId("sales-attendance-state")).toBeVisible();
    await expect(page.locator('[data-testid^="sales-punch-"]').first()).toBeVisible();
    const trailList = page.getByTestId("sales-trail-list");
    await expect(trailList).toBeVisible();
    await expect(trailList).toContainText(seeded.trailAddresses[0]);
    await expect(trailList).toContainText(seeded.trailAddresses[1]);

    await checkScreenViews(page, "team-member-detail", "sales-trail-list");
  });

  test("leads filter, search, newly created lead photo, and visit history photo", async () => {
    await page.getByTestId("sales-leads-link").click();
    await checkScreenViews(page, "leads", "sales-leads-screen");

    // Status filter changes the list (no lead created in this run is not_interested).
    await page.getByTestId("sales-leads-status-field").click();
    await page.getByTestId("sales-leads-status-not_interested").click();
    await page.getByTestId("sales-leads-apply-filters").click();
    await expect(page.getByTestId(`sales-lead-row-link-${seeded.leadId}`)).toHaveCount(0);

    await page.getByTestId("sales-leads-clear-filters").click();
    const leadLink = page.getByTestId(`sales-lead-row-link-${seeded.leadId}`);
    await expect(leadLink).toBeVisible();

    // Open the exact lead created in this run.
    await leadLink.click();
    await expect(page.getByTestId("sales-lead-detail-screen")).toBeVisible();
    await expect(page.getByTestId("sales-lead-detail-screen")).toContainText(seeded.leadShopName);

    // Shop photo actually loads.
    await expectImageLoaded(page, "sales-lead-photo");

    // Visit history shows the new visit and its photo loads.
    const visitRow = page.getByTestId(`sales-visit-row-${seeded.visitId}`);
    await expect(visitRow).toBeVisible();
    await page.getByTestId(`sales-visit-photo-${seeded.visitId}-show`).click();
    await expectImageLoaded(page, `sales-visit-photo-${seeded.visitId}`);

    await checkScreenViews(page, "lead-detail", "sales-lead-detail-screen");
  });

  test("joiners list finds approved joiner by search and opens detail (paging requires >20 approved agents)", async () => {
    await page.getByTestId("sales-joiners-link").click();
    await checkScreenViews(page, "joiners", "sales-joiners-screen");
    await expect(page.getByTestId("sales-joiners-search-form")).toBeVisible();

    const joinerRow = page.getByTestId(`sales-joiner-row-${seeded.joinerAgentId}`);
    await expect(joinerRow).toBeVisible();

    // Search with a matching RMN finds the approved joiner created in setup.
    await page.getByTestId("sales-joiners-search-input").fill(seeded.joinerRmn);
    await page.getByTestId("sales-joiners-search-submit").click();
    await expect(page.getByTestId("sales-joiners-search-active")).toBeVisible();
    await expect(joinerRow).toBeVisible();

    // Search with no match shows empty state and hides the joiner.
    await page.getByTestId("sales-joiners-search-input").fill("NO-SUCH-JOINER-99999");
    await page.getByTestId("sales-joiners-search-submit").click();
    await expect(joinerRow).toHaveCount(0);
    await expect(page.getByTestId("sales-joiners-empty")).toBeVisible();

    // Clear search restores the approved joiner.
    await page.getByTestId("sales-joiners-search-clear").click();
    await expect(joinerRow).toBeVisible();

    // Open the joiner detail page.
    await page.getByTestId(`sales-joiner-link-${seeded.joinerAgentId}`).click();
    await expect(page.getByTestId("sales-joiner-detail-screen")).toBeVisible();
    await expect(page.getByTestId("sales-joiner-detail-screen")).toContainText(
      seeded.joinerShopName,
    );
    await checkScreenViews(page, "joiner-detail", "sales-joiner-detail-screen");
  });

  test("loan overdue: each filter narrows the list, clearing restores it, and loan detail loads", async () => {
    await page.getByTestId("sales-overdue-link").click();
    await checkScreenViews(page, "overdue", "sales-overdue-screen");

    const table = page.getByTestId("sales-overdue-table");
    await expect(table).toContainText("E2E-LOAN-001"); // dpd 14, 2026-06-15, contacted today
    await expect(table).toContainText("E2E-LOAN-002"); // dpd 32, 2026-05-10, not contacted

    // 1. minDpd filter excludes E2E-LOAN-001 (dpd 14).
    await page.getByTestId("sales-overdue-min-dpd").fill("25");
    await page.getByTestId("sales-overdue-apply-filters").click();
    await expect(table).not.toContainText("E2E-LOAN-001");
    await expect(table).toContainText("E2E-LOAN-002");
    await page.getByTestId("sales-overdue-clear-filters").click();
    await expect(table).toContainText("E2E-LOAN-001");
    await expect(table).toContainText("E2E-LOAN-002");

    // 2. maxDpd filter excludes E2E-LOAN-002 (dpd 32).
    await page.getByTestId("sales-overdue-max-dpd").fill("20");
    await page.getByTestId("sales-overdue-apply-filters").click();
    await expect(table).toContainText("E2E-LOAN-001");
    await expect(table).not.toContainText("E2E-LOAN-002");
    await page.getByTestId("sales-overdue-clear-filters").click();
    await expect(table).toContainText("E2E-LOAN-001");
    await expect(table).toContainText("E2E-LOAN-002");

    // 3. disbursalMonth filter narrows to June 2026 (E2E-LOAN-001 only).
    await page.getByTestId("sales-overdue-disbursal-month").fill("2026-06");
    await page.getByTestId("sales-overdue-apply-filters").click();
    await expect(table).toContainText("E2E-LOAN-001");
    await expect(table).not.toContainText("E2E-LOAN-002");
    await page.getByTestId("sales-overdue-clear-filters").click();
    await expect(table).toContainText("E2E-LOAN-001");
    await expect(table).toContainText("E2E-LOAN-002");

    // 4. notContactedSince=today excludes E2E-LOAN-001 (call recorded in setup).
    await page.getByTestId("sales-overdue-not-contacted-since").fill(todayIst());
    await page.getByTestId("sales-overdue-apply-filters").click();
    await expect(table).not.toContainText("E2E-LOAN-001");
    await expect(table).toContainText("E2E-LOAN-002");
    await page.getByTestId("sales-overdue-clear-filters").click();
    await expect(table).toContainText("E2E-LOAN-001");
    await expect(table).toContainText("E2E-LOAN-002");

    // 5. owner filter narrows to E2E-ZH-1 (owns 0 loans, whereas E2E-SH-1 owns both).
    await page.getByTestId("sales-overdue-owner-search").fill("E2E-ZH-1");
    await page.getByTestId("sales-overdue-owner-select").click();
    await page.getByRole("option", { name: /E2E-ZH-1/i }).click();
    await page.getByTestId("sales-overdue-apply-filters").click();
    await expect(page.getByTestId("sales-overdue-empty")).toBeVisible();
    await page.getByTestId("sales-overdue-clear-filters").click();
    await expect(table).toContainText("E2E-LOAN-001");
    await expect(table).toContainText("E2E-LOAN-002");

    // Search + detail page check.
    await page.getByTestId("sales-overdue-search-input").fill("E2E-LOAN-001");
    await page.getByTestId("sales-overdue-search-submit").click();
    const overdueLink = page.getByTestId(`sales-overdue-detail-link-${seeded.contactedLoanId}`);
    await expect(overdueLink).toBeVisible();
    await overdueLink.click();

    await expect(page.getByTestId("sales-overdue-detail-screen")).toBeVisible();
    await expect(page.getByTestId("sales-overdue-details")).toContainText("E2E-LOAN-001");
    await checkScreenViews(page, "overdue-detail", "sales-overdue-detail-screen");
  });

  test("daily activity list and field employee detail", async () => {
    await page.getByTestId("sales-dsr-link").click();
    await checkScreenViews(page, "activity", "sales-dsr-screen");

    const dsrLink = page.getByTestId(`sales-dsr-link-${seeded.employeeId}`);
    await expect(dsrLink).toBeVisible();
    await dsrLink.click();
    await expect(page.getByTestId("sales-dsr-detail")).toBeVisible();
    await checkScreenViews(page, "dsr-detail", "sales-dsr-detail");
  });

  test("reports: drill down through levels and back, direct download, and prepared file download with content check", async () => {
    await page.getByTestId("sales-reports-link").click();
    await checkScreenViews(page, "reports", "sales-reports-screen");

    const reportItem = page.getByTestId(`sales-reports-item-${drilldownReport.reportId}`);
    await expect(reportItem).toBeVisible();
    await reportItem.click();
    await expect(page.getByTestId("sales-report-back")).toBeVisible();

    // Level 1 loads automatically (or run).
    await expect(page.getByTestId("sales-report-results")).toBeVisible();
    const openLevel2 = page.getByTestId("sales-report-open-0");
    await expect(openLevel2).toBeVisible();

    // Drill down to level 2.
    await openLevel2.click();
    await expect(page.getByTestId("sales-report-levels")).toBeVisible();
    await expect(page.getByTestId("sales-report-results")).toBeVisible();
    await expect(page.getByTestId("sales-report-table")).toContainText("E2E-LOAN-");

    // Go back to level 1 using the breadcrumb button.
    await page.getByTestId("sales-report-level-0").click();
    await expect(page.getByTestId("sales-report-levels")).toHaveCount(0);
    await expect(page.getByTestId("sales-report-open-0")).toBeVisible();

    // Direct CSV download is non-empty.
    const directDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("sales-report-download").click();
    const directDownload = await directDownloadPromise;
    expect(directDownload.suggestedFilename()).toMatch(/\.csv$/);
    const directPath = await directDownload.path();
    expect(statSync(directPath).size).toBeGreaterThan(0);

    // Ask for a prepared file in the background and capture the exact export id.
    const exportResPromise = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === `/sales/reports/v1/${drilldownReport.reportId}/exports` &&
        r.request().method() === "POST" &&
        r.status() === 202,
    );
    await page.getByTestId("sales-report-prepare").click();
    const exportBody = (await (await exportResPromise).json()) as { id: string };
    expect(exportBody.id).toMatch(/^[0-9a-f-]{36}$/i);

    await expect(page.getByTestId("sales-report-file-prepared")).toBeVisible();
    await page.getByTestId("sales-report-files-link").click();
    await expect(page.getByTestId("sales-files-list")).toBeVisible();

    // Wait for this exact export id (worker runs every 10 s; UI polls every 10 s).
    const readyRow = page.getByTestId(`sales-file-row-${exportBody.id}`);
    const readyDownloadBtn = page.getByTestId(`sales-file-download-${exportBody.id}`);
    await expect(readyRow).toBeVisible();
    await expect(readyDownloadBtn).toBeVisible({ timeout: 45_000 });

    const preparedDownloadPromise = page.waitForEvent("download");
    await readyDownloadBtn.click();
    const preparedDownload = await preparedDownloadPromise;
    expect(preparedDownload.suggestedFilename()).toMatch(/\.csv$/);
    const preparedPath = await preparedDownload.path();
    const csvContent = readFileSync(preparedPath, "utf8")
      .replace(/^\uFEFF/, "")
      .trim();
    const lines = csvContent.split(/\r?\n/);
    expect(lines[0]).toBe('"Type","Count"');
    const dataRows = lines.slice(1);
    expect(dataRows.some((row) => /^"Agent","?[1-9]\d*"?$/.test(row))).toBe(true);
    expect(dataRows.some((row) => /^"Merchant","?[1-9]\d*"?$/.test(row))).toBe(true);

    await checkScreenViews(page, "report-files", "sales-files-list");
  });
});
