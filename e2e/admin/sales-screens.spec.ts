import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "../support/a11y";
import { localSecrets } from "../support/local-deploy";
import { credential, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const employeeHeader =
  "employee_id,full_name,mobile,email,designation,role,manager_employee_id,zone,state,date_of_joining,work_address,work_city,work_pincode,district,territory,alternate_mobile,tail_mapped_employee_ids";

const overdueHeader =
  "loan_id,customer_name,customer_mobile,customer_type,overdue_amount,dpd,assigned_employee_id,as_of_date,shop_address,pincode,agent_code,shop_name,alternate_mobile,lender,loan_amount,edi,disbursal_date,last_payment_date,latitude,longitude";

async function signInAdmin(page: Page, credentials: Credentials) {
  await page.goto("/login");
  await page.getByTestId("admin-auth-email").fill("admin@backoffice.example");
  await page
    .getByTestId("admin-auth-password")
    .fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
  await page.getByTestId("admin-auth-submit").click();
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
}

async function applyTheme(page: Page, dark: boolean) {
  const target = dark ? "Dark" : "Light";
  const current = page.getByRole("button", { name: `Theme: ${target}` });
  if (await current.isVisible()) {
    if (dark) await expect(page.locator("html")).toHaveAttribute("data-rd-dark", "");
    else await expect(page.locator("html")).not.toHaveAttribute("data-rd-dark", "");
    return;
  }
  const themeBtn = page.getByRole("button", { name: /^Theme: / });
  await expect(themeBtn).toBeVisible();
  await themeBtn.click();
  await page.getByRole("menuitemradio", { name: target, exact: true }).click();
  await expect(page.getByRole("button", { name: `Theme: ${target}` })).toBeVisible();
  if (dark) {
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

async function checkNoCutOffControls(page: Page, label: string) {
  const cutOff = await page.evaluate(() => {
    const vw = window.innerWidth;
    const bad: string[] = [];
    for (const el of document.querySelectorAll("button, a[href], input, select")) {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        continue;
      }
      // Visually-hidden skip link sits off-screen until focused.
      if (
        el.getAttribute("data-testid") === "backoffice-skip-link" &&
        document.activeElement !== el
      ) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > vw + 2) {
        bad.push(
          `${el.tagName}[data-testid=${el.getAttribute("data-testid") ?? ""}] right=${Math.round(rect.right)} vw=${vw}`,
        );
      }
    }
    return bad;
  });
  expect(cutOff, `${label}: cut-off controls`).toEqual([]);
}

function todayIst(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
}

async function confirmReportDialog(page: Page, reason: string) {
  const dialog = page.getByTestId("report-confirm");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("report-confirm-reason").fill(reason);
  await dialog.getByRole("button", { name: /^Confirm$/i }).click();
  await expect(dialog).toBeHidden();
}

test.describe("admin sales screens", () => {
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser, credentials }) => {
    // Sign in once per file so repeat runs do not hit the admin login rate limit.
    context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      ignoreHTTPSErrors: true,
      geolocation: { latitude: 12.9716, longitude: 77.5946 },
      permissions: ["geolocation"],
    });
    page = await context.newPage();
    await signInAdmin(page, credentials);
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test("employees list and CSV import (template, row error, valid commit)", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const listPromise = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/admin/employees/v1" &&
        r.request().method() === "GET" &&
        r.ok(),
    );
    await page.goto("/employees");
    await expect(page.getByTestId("admin-employees")).toBeVisible();
    const listBody = (await (await listPromise).json()) as {
      items?: Array<{ employeeCode?: string }>;
    };
    const alreadySeeded = Boolean(
      listBody.items?.some((item) => item.employeeCode === "E2E-NSH-1"),
    );

    await page.getByTestId("admin-employee-import-link").click();
    await expect(page.getByTestId("admin-employee-import")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("admin-employee-import-template").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain("employees-template");

    // Preview CSV with a row error (bad mobile + bad pincode).
    const badCsv = [
      employeeHeader,
      "E2E-BAD-1,Bad Row,12345,bad1@example.test,State Head,sales_executive,E2E-ZH-1,South,Karnataka,2026-01-15,MG Road,Bengaluru,56,Bengaluru Urban,Central,,",
    ].join("\n");
    await page.getByTestId("admin-employee-import-file").setInputFiles({
      name: "bad-employees.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(badCsv, "utf-8"),
    });
    await page.getByTestId("admin-employee-import-preview").click();
    await expect(page.getByTestId("admin-employee-import-preview-result")).toBeVisible();
    await expect(page.getByTestId("admin-employee-import-preview-status")).toContainText(
      /blocked|fix|error/i,
    );
    await expect(page.getByTestId("admin-employee-import-commit")).toBeDisabled();

    // Seed baseline hierarchy only if E2E-NSH-1 does not exist yet so re-runs stay clean.
    if (!alreadySeeded) {
      const validCsv = [
        employeeHeader,
        "E2E-NSH-1,Asha Head,9999109001,e2e.nsh@example.test,National Sales Head,sales_manager,,,Karnataka,2026-01-10,HQ Road,Bengaluru,560001,,,,",
        "E2E-ZH-1,Vikram Zone,9999109002,e2e.zh@example.test,Zonal Head,sales_manager,E2E-NSH-1,South,Karnataka,2026-01-11,Zone Road,Bengaluru,560002,,,,",
        "E2E-SH-1,Meera State,9999109003,e2e.sh@example.test,State Head,sales_executive,E2E-ZH-1,South,Karnataka,2026-01-12,State Road,Bengaluru,560003,Bengaluru Urban,Central,,",
      ].join("\n");
      await page.getByTestId("admin-employee-import-file").setInputFiles({
        name: "valid-employees.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(validCsv, "utf-8"),
      });
      await page.getByTestId("admin-employee-import-preview").click();
      await expect(page.getByTestId("admin-employee-import-preview-status")).toContainText(
        /ready|valid/i,
      );
      await page.getByTestId("admin-employee-import-reason").fill("TEST-M part 2c seed");
      await page.getByTestId("admin-employee-import-commit").click();
      await expect(page.getByTestId("admin-employee-import-success")).toBeVisible();
      await page.getByTestId("admin-employee-import-success-link").click();
    } else {
      await page.getByTestId("admin-employee-import-back").click();
    }

    await expect(page.getByTestId("admin-employees")).toBeVisible();
    await expect(page.getByTestId("admin-employees")).toContainText("E2E-NSH-1");
  });

  test("lead options screen loads, shows Needs a next date, and shows history", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/settings/lead-options");
    await expect(page.getByTestId("admin-lead-options")).toBeVisible();
    await expect(page.getByTestId("admin-lead-options-list-overdueCallOutcomeData")).toBeVisible();

    await page.getByTestId("admin-lead-options-add-overdueCallOutcomeData").click();
    await expect(page.getByTestId("sales-lead-options-next-date")).toBeVisible();
    await page.getByRole("button", { name: /cancel/i }).click();

    await page.getByTestId("admin-lead-options-history-overdueCallOutcomeData").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: /close/i }).click();
  });

  test("loan overdue upload (template, errors, commit, correction, history)", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/overdue");
    await expect(page.getByTestId("admin-overdue-import")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("admin-overdue-import-template").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain("overdue-template");

    const asOf = todayIst();
    const baseAmount = 12000 + (Date.now() % 400);
    const corrAmount = baseAmount + 150;
    const initialReason = `TEST-M part 2c initial ${baseAmount}`;
    const corrReason = `TEST-M part 2c correction ${corrAmount}`;

    const errorCsv = [
      overdueHeader,
      `E2E-LOAN-BAD,Bad Customer,9876543210,agent,0,15,UNKNOWN-EMP,${asOf},Main St,560001,,Bad Shop,,FictBank,10000,500,2026-06-01,,12.97,77.59`,
    ].join("\n");
    await page.getByTestId("admin-overdue-import-file").setInputFiles({
      name: "bad-overdue.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(errorCsv, "utf-8"),
    });
    await page.getByTestId("admin-overdue-import-preview").click();
    await expect(page.getByTestId("admin-overdue-import-preview-result")).toBeVisible();
    await expect(page.getByTestId("admin-overdue-import-preview-status")).toContainText(
      /blocked|error|fix/i,
    );
    await expect(page.getByTestId("admin-overdue-import-commit")).toHaveCount(0);

    const validCsv = [
      overdueHeader,
      `E2E-LOAN-001,Ramesh Loan,9876543201,agent,${baseAmount},14,E2E-SH-1,${asOf},MG Road 1,560001,,Ramesh Mart,9876543291,FictBank,50000,1200,2026-06-15,2026-12-01,12.9716,77.5946`,
      `E2E-LOAN-002,Sita Loan,9876543202,merchant,8400,32,E2E-SH-1,${asOf},Brigade Rd 2,560002,,Sita Store,,FictBank,30000,800,2026-05-10,2026-11-20,,`,
    ].join("\n");
    await page.getByTestId("admin-overdue-import-file").setInputFiles({
      name: "valid-overdue.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(validCsv, "utf-8"),
    });
    await page.getByTestId("admin-overdue-import-preview").click();
    await expect(page.getByTestId("admin-overdue-import-preview-status")).toContainText(
      /ready|valid/i,
    );
    await page.getByTestId("admin-overdue-import-reason").fill(initialReason);
    await page.getByTestId("admin-overdue-import-commit").click();
    await expect(page.getByTestId("admin-overdue-import-success")).toBeVisible();

    const corrCsv = [
      overdueHeader,
      `E2E-LOAN-001,Ramesh Loan,9876543201,agent,${corrAmount},14,E2E-SH-1,${asOf},MG Road 1,560001,,Ramesh Mart,9876543291,FictBank,50000,1200,2026-06-15,2026-12-01,12.9716,77.5946`,
      `E2E-LOAN-002,Sita Loan,9876543202,merchant,8400,32,E2E-SH-1,${asOf},Brigade Rd 2,560002,,Sita Store,,FictBank,30000,800,2026-05-10,2026-11-20,,`,
    ].join("\n");
    await page.getByTestId("admin-overdue-import-file").setInputFiles({
      name: "correction-overdue.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(corrCsv, "utf-8"),
    });
    await page.getByTestId("admin-overdue-import-preview").click();
    await expect(page.getByTestId("admin-overdue-import-preview-status")).toContainText(
      /ready|valid/i,
    );
    await page.getByTestId("admin-overdue-import-reason").fill(corrReason);
    await page.getByTestId("admin-overdue-import-commit").click();
    await expect(page.getByTestId("admin-overdue-import-success")).toBeVisible();

    await page.goto("/overdue");
    await expect(page.getByTestId("admin-overdue-batches")).toBeVisible();
    await expect(page.getByTestId("admin-overdue-row-0")).toBeVisible();
    await page.getByTestId("admin-overdue-details-0").click();
    await expect(page.getByTestId("admin-overdue-detail")).toBeVisible();
    await expect(page.getByTestId("admin-overdue-detail")).toContainText(corrReason);
  });

  test("report builder full lifecycle (create, preview, publish, change, rollback, archive, restore, conflict, unsaved leave)", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const suffix = String(Date.now()).slice(-5);
    const reportNameEn = `E2E Overdue ${suffix}`;
    const reportNameHi = `ई2ई ओवरड्यू ${suffix}`;

    await page.goto("/reports");
    await expect(page.getByTestId("admin-reports")).toBeVisible();

    await page.getByTestId("report-new").click();
    await expect(page.getByTestId("report-editor")).toBeVisible();

    await page.getByTestId("report-name-en").fill(reportNameEn);
    await page.getByTestId("report-name-hi").fill(reportNameHi);
    await page.getByTestId("report-group-en").fill("E2E Reports");
    await page.getByTestId("report-group-hi").fill("ई2ई रिपोर्ट");
    await page.getByTestId("report-sort").fill("10");

    const datasetSelect = page.getByTestId("report-config-dataset");
    const datasetOptions = await datasetSelect
      .locator("option")
      .evaluateAll((opts) =>
        opts.map((o) => ({ value: (o as HTMLOptionElement).value, text: o.textContent ?? "" })),
      );
    const chosenDataset = datasetOptions.find(
      (o) => /overdue/i.test(o.value) || /overdue/i.test(o.text),
    );
    expect(chosenDataset?.value).toBeTruthy();
    await datasetSelect.selectOption(chosenDataset!.value);

    await page.getByTestId("report-config-levels-0-add-column").click();
    const colSelect = page.getByTestId("report-config-levels-0-columns-0-column");
    await expect(colSelect).toBeVisible();
    const colOptions = await colSelect
      .locator("option")
      .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
    expect(colOptions.length).toBeGreaterThan(0);
    await colSelect.selectOption(colOptions[0]!);

    const downloadBox = page
      .getByTestId("report-output")
      .locator("label")
      .filter({ hasText: /download/i })
      .locator('input[type="checkbox"]');
    await downloadBox.check();

    const salesManagerBox = page
      .locator('[data-testid="report-roles"] label')
      .filter({ hasText: /sales_manager/i })
      .locator('input[type="checkbox"]');
    await salesManagerBox.check();

    await expect(page.getByTestId("report-dirty")).toBeVisible();

    await page.getByTestId("report-reason").fill("TEST-M part 2c initial draft");
    await page.getByTestId("report-save").click();
    await expect(page).toHaveURL(/\/reports\/[0-9a-f-]+$/);
    const reportUrl = page.url();
    const reportId = reportUrl.split("/").pop()!;

    await expect(page.getByTestId("report-employee-panel")).toBeVisible();

    // Publish v1.
    await page.getByTestId("report-publish").click();
    await confirmReportDialog(page, "Publish v1 for E2E");
    await expect(page.getByTestId("report-version-info-1")).toContainText(/published/i);

    // Edit to v2, save and publish v2 so v1 becomes a rollback target.
    await page.getByTestId("report-name-en").fill(`${reportNameEn} v2`);
    await page.getByTestId("report-reason").fill("Update name to v2");
    await page.getByTestId("report-save").click();
    await expect(page.getByTestId("report-versions")).toContainText("v2");
    await page.getByTestId("report-publish").click();
    await confirmReportDialog(page, "Publish v2 for rollback test");
    await expect(page.getByTestId("report-version-info-2")).toContainText(/published/i);

    // Leaving with unsaved changes triggers browser confirm dialog.
    await page.getByTestId("report-name-en").fill(`${reportNameEn} dirty`);
    await expect(page.getByTestId("report-dirty")).toBeVisible();
    let dialogSeen = false;
    page.once("dialog", async (d) => {
      dialogSeen = true;
      await d.dismiss();
    });
    await page.getByTestId("report-back").click();
    expect(dialogSeen).toBe(true);
    await expect(page).toHaveURL(reportUrl);

    await page.goto(reportUrl);
    await expect(page.getByTestId("report-editor")).toBeVisible();

    // Roll back to v1.
    await page.getByTestId("report-version-1").click();
    await page.getByTestId("report-rollback").click();
    await confirmReportDialog(page, "Roll back to v1");
    await expect(page.getByTestId("report-version-info-1")).toContainText(/published/i);

    // Archive and restore (ActionDialog submit button is "Confirm").
    await page.getByTestId("report-archive").click();
    await confirmReportDialog(page, "Archive test");
    await expect(page.getByTestId("report-archived")).toBeVisible();

    await page.getByTestId("report-restore").click();
    await confirmReportDialog(page, "Restore test");
    await expect(page.getByTestId("report-archived")).toHaveCount(0);

    // Return to editor before concurrent save check.
    await expect(page.getByTestId("report-return")).toBeVisible();
    await page.getByTestId("report-return").click();
    await expect(page.getByTestId("report-save")).toBeVisible();

    // Two people saving at once (reuse signed-in context so we do not spend admin logins).
    const other = await context.newPage();
    try {
      await other.goto(reportUrl);
      await expect(other.getByTestId("report-editor")).toBeVisible();

      await page.getByTestId("report-name-en").fill(`${reportNameEn} Tab1`);
      await page.getByTestId("report-reason").fill("Tab 1 save");
      await page.getByTestId("report-save").click();
      await expect(page.getByTestId("report-dirty")).toHaveCount(0);

      await other.getByTestId("report-name-en").fill(`${reportNameEn} Tab2`);
      await other.getByTestId("report-reason").fill("Tab 2 conflicting save");
      await other.getByTestId("report-save").click();
      await expect(other.getByTestId("report-conflict")).toBeVisible();
    } finally {
      await other.close();
    }

    await page.goto("/reports");
    await expect(page.getByTestId(`report-row-${reportId}`)).toBeVisible();
  });

  for (const dark of [false, true]) {
    const mode = dark ? "dark" : "light";
    test(`1024x768 layout and axe checks (${mode})`, async () => {
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto("/employees");
      await expect(page.getByTestId("admin-employees")).toBeVisible();
      await applyTheme(page, dark);

      const screens = [
        ["employees", "/employees", "admin-employees"],
        ["employee-import", "/employees/import", "admin-employee-import"],
        ["lead-options", "/settings/lead-options", "admin-lead-options"],
        ["overdue", "/overdue", "admin-overdue-import"],
        ["hierarchy", "/hierarchy", "admin-hierarchy"],
        ["reports", "/reports", "admin-reports"],
        ["report-new", "/reports/new", "report-editor"],
      ] as const;

      for (const [name, path, testId] of screens) {
        await page.goto(path);
        await expect(page.getByTestId(testId)).toBeVisible();
        await checkNoHorizontalScroll(page, `${name}-${mode}-1024x768`);
        await checkNoCutOffControls(page, `${name}-${mode}-1024x768`);
        await expectNoA11yViolations(page);
      }
    });
  }
});
