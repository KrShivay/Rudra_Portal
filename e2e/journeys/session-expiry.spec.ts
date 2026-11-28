import { expect, test as base, type Page } from "@playwright/test";
import { fixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu, primaryNavigation } from "../support/navigation";
import { credential, signInAgent, type Credentials } from "../support/session";
import {
  ensureWalletBalance,
  expireThisSessionOnly,
  listTodayReport,
  main,
  money,
  outcomeTimeout,
  saveFindingScreenshot,
} from "./helpers";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const mobileNumber = "9876543210";

async function goToRechargeConfirm(page: Page, amountRupees: string) {
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Recharge", exact: true })
    .click();
  await expect(main(page).getByRole("heading", { name: "Recharge", exact: true })).toBeVisible();
  await main(page).getByRole("textbox", { name: "Mobile number" }).fill(mobileNumber);
  await expect(main(page).getByRole("combobox", { name: "Operator" })).toHaveValue("EXAMPLE");
  await expect(main(page).getByRole("combobox", { name: "Circle" })).toHaveValue("KA");
  await main(page).getByRole("button", { name: "Next" }).click();
  await main(page).getByRole("textbox", { name: "Amount (₹)" }).fill(amountRupees);
  await main(page).getByRole("button", { name: "Next" }).click();
  await expect(main(page).getByRole("heading", { name: "Confirm" })).toBeVisible();
}

test.describe("Live acceptance: session expiration and navigation", () => {
  test("mid-form expiry (BBPS bill fetch): redirects to /login with expired notice and lands safely on re-login", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await main(page)
      .getByRole("button", { name: /^Bill payments$/ })
      .click();
    await expect(page).toHaveURL(/\/bbps$/);
    await main(page).getByRole("button", { name: "Electricity" }).click();
    await main(page).getByRole("combobox", { name: "Search billers" }).fill("Cedar Power");
    await main(page)
      .getByRole("option", { name: /^Cedar Power / })
      .click();
    await main(page).getByRole("textbox", { name: "Account number" }).fill("1234567890");

    const got401 = page.waitForResponse((res) => res.status() === 401);
    await expireThisSessionOnly(page);

    await main(page)
      .getByRole("button", { name: /^Fetch bill$/ })
      .click({ timeout: 5000 })
      .catch(() => undefined);
    expect((await got401).status()).toBe(401);

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Your session has expired. Please sign in again.")).toBeVisible();

    await signInAgent(page, credentials, fixtures.ready);
    await expect(
      main(page).getByRole("heading", { name: "Home", exact: true, level: 1 }),
    ).toBeVisible();
  });

  test("mid-form expiry (DMT sender lookup): redirects to /login with expired notice", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await main(page)
      .getByRole("button", { name: /^Money transfer$/ })
      .click();
    await expect(page).toHaveURL(/\/dmt$/);
    await main(page).getByRole("textbox", { name: "Customer mobile number" }).fill("9876543210");

    const got401 = page.waitForResponse((res) => res.status() === 401);
    await expireThisSessionOnly(page);

    await main(page)
      .getByRole("button", { name: "Look up" })
      .click({ timeout: 5000 })
      .catch(() => undefined);
    expect((await got401).status()).toBe(401);

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Your session has expired. Please sign in again.")).toBeVisible();
  });

  test("TPIN step expiry: submit after expiry returns 401, creates no transaction, redirects to /login with expired notice", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const beforeReport = await listTodayReport(page, "recharge");
    const uniqueAmount = "107.00";
    const uniquePaise = 10_700;
    const beforeCount = beforeReport.items.filter((r) => r.amount === uniquePaise).length;

    await goToRechargeConfirm(page, uniqueAmount);
    await main(page)
      .getByRole("button", { name: `Pay ${money(uniquePaise)}`, exact: true })
      .click();
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpinDialog.getByLabel("TPIN", { exact: true }).fill(tpin);

    const got401 = page.waitForResponse((res) => res.status() === 401);
    await expireThisSessionOnly(page);

    await tpinDialog
      .getByRole("button", { name: "Confirm", exact: true })
      .click({ timeout: 5000 })
      .catch(() => undefined);
    expect((await got401).status()).toBe(401);

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Your session has expired. Please sign in again.")).toBeVisible();

    await signInAgent(page, credentials, fixtures.ready);
    const afterReport = await listTodayReport(page, "recharge");
    expect(afterReport.items.filter((r) => r.amount === uniquePaise).length).toBe(beforeCount);
  });

  test("post-submit result dialog close, browser Back, and reload after expiry land safely and transaction is in Reports", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const amountPaise = 10_800;

    await goToRechargeConfirm(page, "108.00");
    await main(page)
      .getByRole("button", { name: `Pay ${money(amountPaise)}`, exact: true })
      .click();
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpinDialog.getByLabel("TPIN", { exact: true }).fill(tpin);
    const [txResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    expect(txResponse.status()).toBe(201);
    const created = (await txResponse.json()) as { id: string; state: string };
    expect(created.state).toBe("success");

    const successDialog = page.getByRole("dialog", { name: "Recharge successful" });
    await expect(successDialog).toBeVisible();

    // Closing the result dialog keeps the user on the locked Confirm step (no accidental double submit).
    await successDialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(successDialog).toBeHidden();
    await expect(main(page).getByRole("button", { name: "View result" })).toBeVisible();
    await expect(main(page).getByRole("button", { name: "New transaction" })).toBeVisible();
    await expect(main(page).getByRole("button", { name: `Pay ${money(amountPaise)}` })).toHaveCount(
      0,
    );

    // Browser Back from /recharge returns safely to /dashboard without re-submitting.
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/recharge$/);

    // Expire session and refresh the page -> redirects safely to /login.
    await expireThisSessionOnly(page);
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);

    // Browser Back on /login must not expose the authenticated page.
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);

    // Sign in again and locate the submitted transaction in Reports.
    await signInAgent(page, credentials, fixtures.ready);
    await primaryNavigation(page).getByRole("link", { name: "Reports", exact: true }).click();
    await expect(page).toHaveURL(/\/reports/);
    await main(page)
      .getByRole("button", { name: /^Service\b/ })
      .click();
    await page.getByRole("listbox").getByRole("option", { name: "Recharge", exact: true }).click();
    const row = main(page)
      .getByRole("table", { name: "Report" })
      .getByRole("row")
      .filter({ has: page.getByTitle(created.id, { exact: true }) });
    await expect(row).toContainText("Successful", outcomeTimeout);
    await expect(row).toContainText(money(amountPaise));
  });

  test("reload after session expiry shows an expired-session notice on /login", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await expireThisSessionOnly(page);
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
    await saveFindingScreenshot(page, "session-expiry-reload-missing-notice");
    await expect(page.getByText("Your session has expired. Please sign in again.")).toBeVisible();
  });
});
