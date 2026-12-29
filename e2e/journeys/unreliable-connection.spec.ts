import { expect, test as base, type Page } from "@playwright/test";
import { apiUrl, fixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";
import { agentId, credential, signInAgent, simPost, type Credentials } from "../support/session";
import {
  ensureVerifiedDmtSender,
  ensureWalletBalance,
  expectBalance,
  listTodayReport,
  main,
  money,
  outcomeTimeout,
  readBalance,
  saveFindingScreenshot,
} from "./helpers";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const rechargeMobile = "9876543210";
const dmtSenderMobile = "9999111101";
const dmtIfsc = "FICT0000001";

async function prepareRechargeConfirm(page: Page, amountRupees: string) {
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Recharge", exact: true })
    .click();
  await expect(main(page).getByTestId("recharge-header-title")).toBeVisible();
  await main(page).getByTestId("recharge-kind-tabs-tab-postpaid").click();
  await main(page).getByTestId("recharge-number-input").fill(rechargeMobile);
  await expect(main(page).getByTestId("recharge-operator-select")).toHaveValue("EXAMPLE");
  await main(page).getByTestId("recharge-stepper-next").click();
  await main(page).getByTestId("recharge-amount-input").fill(amountRupees);
  await main(page).getByTestId("recharge-stepper-next").click();
  await expect(main(page).getByTestId("recharge-breakdown")).toBeVisible();
}

async function openRechargeTpin(page: Page, tpin: string) {
  await main(page).getByTestId("recharge-stepper-submit").click();
  const dialog = page.getByTestId("recharge-tpin");
  await dialog.getByTestId("recharge-tpin-input").fill(tpin);
  return dialog;
}

async function retryRechargeTpin(page: Page, tpin: string) {
  await main(page).getByTestId("recharge-retry-pay-button").click();
  const dialog = page.getByTestId("recharge-tpin");
  await dialog.getByTestId("recharge-tpin-input").fill(tpin);
  return dialog;
}

async function prepareBbpsConfirm(page: Page, amountRupees: string) {
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Bill payments", exact: true })
    .click();
  await expect(main(page).getByTestId("bbps-header")).toBeVisible();
  await main(page).getByTestId("bbps-category-broadband").click();
  await main(page).getByTestId("bbps-biller-search").fill("Spruce Fibre");
  await main(page)
    .getByRole("option", { name: /^Spruce Fibre / })
    .click();
  await main(page).getByTestId("bbps-param-0-input").fill("1234567890");
  await main(page).getByTestId("bbps-amount-input").fill(amountRupees);
  await main(page).getByTestId("bbps-stepper-next").click();
  await expect(main(page).getByTestId("bbps-breakdown")).toBeVisible();
}

async function openBbpsTpin(page: Page, tpin: string) {
  await main(page).getByTestId("bbps-stepper-submit").click();
  const dialog = page.getByTestId("bbps-tpin");
  await dialog.getByTestId("bbps-tpin-input").fill(tpin);
  return dialog;
}

async function prepareVerifiedDmtSender(page: Page, mobile: string) {
  await ensureVerifiedDmtSender(page, mobile);
  await main(page).getByTestId("dmt-transfer-form-next").click();
  const radio = main(page).getByRole("radio", { name: "Ravi Kumar" });
  const empty = main(page).getByTestId("dmt-beneficiary-empty");
  const addBtn = main(page).getByTestId("dmt-beneficiary-add");
  await expect(addBtn).toBeVisible(outcomeTimeout);
  await expect(empty.or(main(page).getByTestId("dmt-beneficiary-list"))).toBeVisible(
    outcomeTimeout,
  );
  if (!(await radio.isVisible())) {
    await addBtn.click();
    const form = page
      .getByTestId("dmt-beneficiary-add-dialog")
      .getByTestId("dmt-beneficiary-add-form");
    const account = "123456000001";
    await form.getByTestId("dmt-beneficiary-name").fill("Ravi Kumar");
    await form.getByTestId("dmt-beneficiary-account").fill(account);
    await form.getByTestId("dmt-beneficiary-account-confirm").fill(account);
    await form.getByTestId("dmt-beneficiary-ifsc").fill(dmtIfsc);
    await expect(form).toContainText("Fictional Bank");
    await form.getByTestId("dmt-beneficiary-add-submit").click();
    await expect(radio).toBeVisible();
  }
  await radio.check();
  await main(page).getByTestId("dmt-transfer-form-next").click();
}

async function enterDmtAmountToConfirm(page: Page, amountRupees: string) {
  const transfer = main(page).getByTestId("dmt-transfer-amount");
  await transfer.getByTestId("dmt-transfer-amount-input").fill(amountRupees);
  await main(page).getByTestId("dmt-transfer-form-next").click();
  const review = main(page).getByTestId("dmt-transfer-review");
  const quote = review.getByTestId("dmt-review-quote");
  await expect(quote).toContainText("Cash to collect");
  const text = (await quote.innerText()).replace(/\s+/g, " ");
  const match = /Cash to collect\s*₹([\d,]+)\.(\d{2})/.exec(text);
  if (!match) throw new Error(`Missing total in quote: ${text}`);
  const totalPaise = Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
  await expect(review).toContainText(money(totalPaise));
  return totalPaise;
}

test.describe("Live acceptance: money movement on an unreliable connection", () => {
  test("recharge: drop connection before submit recovers with the same idempotency key and single debit", async ({
    page,
    context,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const opening = await readBalance(page);
    const amount = 10_100;

    await prepareRechargeConfirm(page, "101.00");

    const keys: string[] = [];
    await page.route("**/portal/transactions/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const key = route.request().headers()["idempotency-key"];
      if (key) keys.push(key);
      await route.continue();
    });

    await context.setOffline(true);
    const tpinDialog = await openRechargeTpin(page, tpin);
    const failedEvent = page.waitForEvent(
      "requestfailed",
      (req) =>
        req.method() === "POST" &&
        new URL(req.url()).pathname === "/portal/transactions/v1/transactions",
    );
    await tpinDialog.getByTestId("recharge-tpin-confirm").click();
    await failedEvent;
    await expect(tpinDialog).toBeHidden();
    // Unresolved money request: the page alert replaces the shell toast (8dd263fd).
    await expect(main(page).getByText(/recharge status is unknown/i)).toBeVisible();

    await context.setOffline(false);
    const retryDialog = await retryRechargeTpin(page, tpin);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      retryDialog.getByTestId("recharge-tpin-confirm").click(),
    ]);
    // 201 proves the first offline attempt never reached the server; same key reused on retry.
    expect(response.status()).toBe(201);
    const created = (await response.json()) as { id: string; state: string };
    expect(created.state).toBe("success");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);

    await expect(page.getByTestId("recharge-receipt")).toHaveAccessibleName("Recharge successful");
    await expectBalance(page, opening - amount);

    const report = await listTodayReport(page, "recharge");
    expect(report.items.filter((row) => row.id === created.id)).toHaveLength(1);
  });

  test("recharge: drop connection after submit (unresolved) recovers same transaction without double debit", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const opening = await readBalance(page);
    const amount = 10_200;

    await prepareRechargeConfirm(page, "102.00");

    const keys: string[] = [];
    let serverCreatedId: string | undefined;
    let dropOnce = true;

    await page.route("**/portal/transactions/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const key = route.request().headers()["idempotency-key"];
      if (key) keys.push(key);
      if (dropOnce) {
        dropOnce = false;
        const serverResponse = await route.fetch();
        expect(serverResponse.status()).toBe(201);
        const json = (await serverResponse.json()) as { id: string };
        serverCreatedId = json.id;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    const tpinDialog = await openRechargeTpin(page, tpin);
    await tpinDialog.getByTestId("recharge-tpin-confirm").click();
    await expect(tpinDialog).toBeHidden();
    // Unresolved money request: the page alert replaces the shell toast (8dd263fd).
    await expect(main(page).getByText(/recharge status is unknown/i)).toBeVisible();
    expect(serverCreatedId).toBeTruthy();

    const retryDialog = await retryRechargeTpin(page, tpin);
    const [retryResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      retryDialog.getByTestId("recharge-tpin-confirm").click(),
    ]);
    expect(retryResponse.status()).toBe(200);
    const replayed = (await retryResponse.json()) as { id: string; state: string };
    expect(replayed.id).toBe(serverCreatedId);
    expect(replayed.state).toBe("success");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);

    await expect(page.getByTestId("recharge-receipt")).toHaveAccessibleName("Recharge successful");
    await expectBalance(page, opening - amount);

    const report = await listTodayReport(page, "recharge");
    expect(report.items.filter((row) => row.id === serverCreatedId)).toHaveLength(1);
  });

  test("recharge: distinguishes unresolved submission from rejected request", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");

    await prepareRechargeConfirm(page, "103.00");

    let dropOnce = true;
    await page.route("**/portal/transactions/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      if (dropOnce) {
        dropOnce = false;
        await route.fetch();
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    const tpinDialog = await openRechargeTpin(page, tpin);
    await tpinDialog.getByTestId("recharge-tpin-confirm").click();
    await expect(tpinDialog).toBeHidden();

    await saveFindingScreenshot(page, "recharge-unresolved-after-submit");
    // Expected by audit: explicit unknown-status guidance distinguishing an unresolved request
    // from a rejected/unsent one (like DMT's unknownSubmission alert).
    await expect(
      main(page).getByText(/status is unknown|check Today before trying again/i),
    ).toBeVisible();
  });

  test("recharge: drop connection while polling pending .11 transaction and see final state after reconnect", async ({
    page,
    context,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const opening = await readBalance(page);
    const amount = 10_411;

    const id = await agentId(page, apiUrl());
    await simPost("/_sim/scenarios", {
      agentId: id,
      service: "recharge",
      scenario: "pending_success",
      pendingMs: 5000,
      remaining: 1,
    });

    await prepareRechargeConfirm(page, "104.11");
    const tpinDialog = await openRechargeTpin(page, tpin);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      tpinDialog.getByTestId("recharge-tpin-confirm").click(),
    ]);
    expect(response.status()).toBe(201);
    const pendingDialog = page.getByTestId("recharge-receipt");
    await expect(pendingDialog).toHaveAccessibleName("Recharge pending");

    await context.setOffline(true);
    await page.waitForTimeout(3500);
    await context.setOffline(false);
    await expect(async () => {
      const failedAlert = page.getByRole("alertdialog", { name: "Request failed" });
      if (await failedAlert.isVisible()) {
        await failedAlert.getByRole("button", { name: "Close" }).click();
      }
      await expect(page.getByTestId("recharge-receipt")).toHaveAccessibleName(
        "Recharge successful",
        { timeout: 1000 },
      );
    }).toPass({ timeout: 30_000 });
    await expectBalance(page, opening - amount);
  });

  test("recharge: surfaces polling failure notice while pending offline", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const amount = 10_511;

    const id = await agentId(page, apiUrl());
    await simPost("/_sim/scenarios", {
      agentId: id,
      service: "recharge",
      scenario: "pending_success",
      pendingMs: 8000,
      remaining: 1,
    });

    await prepareRechargeConfirm(page, "105.11");
    const tpinDialog = await openRechargeTpin(page, tpin);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      tpinDialog.getByTestId("recharge-tpin-confirm").click(),
    ]);
    const tx = (await response.json()) as { id: string };

    await page.route(`**/portal/transactions/v1/transactions/${tx.id}`, (route) =>
      route.abort("failed"),
    );
    await page.route("**/portal/transactions/v1/transactions/events", (route) =>
      route.abort("failed"),
    );

    const pendingDialog = page.getByTestId("recharge-receipt");
    await expect(pendingDialog).toHaveAccessibleName("Recharge pending");
    // Wait past one 3000ms polling interval so GET /portal/transactions/v1/transactions/:id fails.
    await page.waitForTimeout(3500);
    await saveFindingScreenshot(page, "recharge-polling-failure");
    await expect(
      pendingDialog.getByText(/couldn't get|status.*unavailable|check again/i),
    ).toBeVisible();
    await expect(pendingDialog.getByTestId("recharge-check-status-button")).toBeVisible();
  });

  test("dmt: drop before submit, after submit, and while polling — clear UI messages, same idempotency key, single debit", async ({
    page,
    context,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const mobile = dmtSenderMobile;
    await prepareVerifiedDmtSender(page, mobile);

    // 1. Drop before submit (offline before POST)
    const opening1 = await readBalance(page);
    const total1 = await enterDmtAmountToConfirm(page, "100");
    const keys1: string[] = [];
    await page.route("**/portal/transactions/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const key = route.request().headers()["idempotency-key"];
      if (key) keys1.push(key);
      await route.continue();
    });

    await context.setOffline(true);
    await main(page).getByTestId("dmt-transfer-form-submit").click();
    const tpin1 = page.getByTestId("dmt-transfer-tpin");
    await tpin1.getByTestId("dmt-transfer-tpin-input").fill(tpin);
    const failed1 = page.waitForEvent(
      "requestfailed",
      (req) =>
        req.method() === "POST" &&
        new URL(req.url()).pathname === "/portal/transactions/v1/transactions",
    );
    await tpin1.getByTestId("dmt-transfer-tpin-confirm").click();
    await failed1;
    await expect(main(page).getByText(/transfer status is unknown/i)).toBeVisible();

    await context.setOffline(false);
    await main(page).getByTestId("dmt-transfer-retry").click();
    await tpin1.getByTestId("dmt-transfer-tpin-input").fill(tpin);
    const [res1] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      tpin1.getByTestId("dmt-transfer-tpin-confirm").click(),
    ]);
    // 201 confirms the offline attempt did not reach the server; retry reuses the same key.
    expect(res1.status()).toBe(201);
    const tx1 = (await res1.json()) as { id: string; state: string };
    expect(tx1.state).toBe("success");
    expect(keys1).toHaveLength(2);
    expect(keys1[0]).toBe(keys1[1]);
    const result1 = page.getByTestId("dmt-transfer-result");
    await expect(result1).toHaveAccessibleName("Transfer successful");
    await expectBalance(page, opening1 - total1);
    await result1.getByTestId("dmt-transfer-result-new").click();
    await page.unroute("**/portal/transactions/v1/transactions");

    // 2. Drop after submit (server processes POST, response aborted -> unresolved)
    await main(page).getByTestId("dmt-sender-mobile").fill(mobile);
    await main(page).getByTestId("dmt-sender-lookup").click();
    await expect(main(page).getByTestId("dmt-sender-details")).toContainText("Asha Verma");
    await main(page).getByTestId("dmt-transfer-form-next").click();
    await main(page).getByRole("radio", { name: "Ravi Kumar" }).check();
    await main(page).getByTestId("dmt-transfer-form-next").click();

    const opening2 = await readBalance(page);
    const total2 = await enterDmtAmountToConfirm(page, "105");
    const keys2: string[] = [];
    let createdAfterDropId: string | undefined;
    let dropAfter = true;
    await page.route("**/portal/transactions/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const key = route.request().headers()["idempotency-key"];
      if (key) keys2.push(key);
      if (dropAfter) {
        dropAfter = false;
        const serverResp = await route.fetch();
        expect(serverResp.status()).toBe(201);
        createdAfterDropId = ((await serverResp.json()) as { id: string }).id;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    await main(page).getByTestId("dmt-transfer-form-submit").click();
    const tpin2 = page.getByTestId("dmt-transfer-tpin");
    await tpin2.getByTestId("dmt-transfer-tpin-input").fill(tpin);
    await tpin2.getByTestId("dmt-transfer-tpin-confirm").click();
    await expect(main(page).getByText(/transfer status is unknown/i)).toBeVisible();
    expect(createdAfterDropId).toBeTruthy();

    await main(page).getByTestId("dmt-transfer-retry").click();
    await tpin2.getByTestId("dmt-transfer-tpin-input").fill(tpin);
    const [res2] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      tpin2.getByTestId("dmt-transfer-tpin-confirm").click(),
    ]);
    expect(res2.status()).toBe(200);
    const replayed2 = (await res2.json()) as { id: string; state: string };
    expect(replayed2.id).toBe(createdAfterDropId);
    expect(keys2).toHaveLength(2);
    expect(keys2[0]).toBe(keys2[1]);
    const result2 = page.getByTestId("dmt-transfer-result");
    await expect(result2).toHaveAccessibleName("Transfer successful");
    await expectBalance(page, opening2 - total2);
    const report2 = await listTodayReport(page, "bc");
    expect(report2.items.filter((r) => r.id === createdAfterDropId)).toHaveLength(1);
    await result2.getByTestId("dmt-transfer-result-new").click();
    await page.unroute("**/portal/transactions/v1/transactions");

    // 3. Rejected request (.13 = immediate bank decline) is clearly distinct from unresolved
    // (run before pending .11 so the beneficiary does not enter the 10-minute pending cooldown).
    const opening4 = await readBalance(page);
    await main(page).getByTestId("dmt-sender-mobile").fill(mobile);
    await main(page).getByTestId("dmt-sender-lookup").click();
    await expect(main(page).getByTestId("dmt-sender-details")).toContainText("Asha Verma");
    await main(page).getByTestId("dmt-transfer-form-next").click();
    await main(page).getByRole("radio", { name: "Ravi Kumar" }).check();
    await main(page).getByTestId("dmt-transfer-form-next").click();
    await enterDmtAmountToConfirm(page, "100.13");
    await main(page).getByTestId("dmt-transfer-form-submit").click();
    const tpin4 = page.getByTestId("dmt-transfer-tpin");
    await tpin4.getByTestId("dmt-transfer-tpin-input").fill(tpin);
    await tpin4.getByTestId("dmt-transfer-tpin-confirm").click();
    const failedDialog = page.getByTestId("dmt-transfer-result");
    await expect(failedDialog).toHaveAccessibleName("Transfer failed", outcomeTimeout);
    await expect(failedDialog).toContainText("The partner bank or operator declined this request.");
    await expectBalance(page, opening4);
    await failedDialog.getByTestId("dmt-transfer-result-new").click();

    // 4. Drop while polling a pending .11 transfer -> alert shown, Check status recovers final state
    await main(page).getByTestId("dmt-sender-mobile").fill(mobile);
    await main(page).getByTestId("dmt-sender-lookup").click();
    await expect(main(page).getByTestId("dmt-sender-details")).toContainText("Asha Verma");
    await main(page).getByTestId("dmt-transfer-form-next").click();
    await main(page).getByRole("radio", { name: "Ravi Kumar" }).check();
    await main(page).getByTestId("dmt-transfer-form-next").click();

    const id = await agentId(page, apiUrl());
    await simPost("/_sim/scenarios", {
      agentId: id,
      service: "bc",
      scenario: "pending_success",
      pendingMs: 6000,
      remaining: 1,
    });
    const opening3 = await readBalance(page);
    const total3 = await enterDmtAmountToConfirm(page, "100.11");
    let blockPolling = false;
    await page.route("**/portal/transactions/v1/transactions/*", async (route) => {
      if (blockPolling && route.request().method() === "GET") return route.abort("failed");
      return route.continue();
    });

    await main(page).getByTestId("dmt-transfer-form-submit").click();
    const tpin3 = page.getByTestId("dmt-transfer-tpin");
    await tpin3.getByTestId("dmt-transfer-tpin-input").fill(tpin);
    const [res3] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      tpin3.getByTestId("dmt-transfer-tpin-confirm").click(),
    ]);
    blockPolling = true;
    expect(res3.status()).toBe(201);
    const tx3 = (await res3.json()) as { id: string; state: string };
    expect(tx3.state).toBe("pending");

    const pendingDialog = page.getByTestId("dmt-transfer-result");
    await expect(pendingDialog).toHaveAccessibleName("Transfer pending");

    await expect(pendingDialog.getByTestId("dmt-transfer-result-check")).toBeEnabled();
    await pendingDialog.getByTestId("dmt-transfer-result-check").click();
    await expect(
      pendingDialog.getByText("Couldn't get the latest status. Check again before sending."),
    ).toBeVisible();

    blockPolling = false;
    await page.waitForTimeout(6000);
    const check = pendingDialog.getByTestId("dmt-transfer-result-check");
    if (await check.isVisible()) {
      await check.click({ timeout: 5000 }).catch(() => undefined);
    }
    await expect(page.getByTestId("dmt-transfer-result")).toHaveAccessibleName(
      "Transfer successful",
      outcomeTimeout,
    );
    await expectBalance(page, opening3 - total3);
  });

  test("bbps: distinguishes unresolved submission from rejected request and reuses same key on retry", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const opening = await readBalance(page);
    const amount = 10_300;

    await prepareBbpsConfirm(page, "103.00");

    const keys: string[] = [];
    let dropOnce = true;
    await page.route("**/portal/transactions/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const key = route.request().headers()["idempotency-key"];
      if (key) keys.push(key);
      if (dropOnce) {
        dropOnce = false;
        await route.fetch();
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    const tpinDialog = await openBbpsTpin(page, tpin);
    await tpinDialog.getByTestId("bbps-tpin-confirm").click();
    await expect(tpinDialog).toBeHidden();
    await expect(main(page).getByText(/status is unknown.*Today or Reports/i)).toBeVisible();

    await main(page).getByTestId("bbps-retry-pay-button").click();
    const retryDialog = page.getByTestId("bbps-tpin");
    await retryDialog.getByTestId("bbps-tpin-input").fill(tpin);
    const [retryResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      retryDialog.getByTestId("bbps-tpin-confirm").click(),
    ]);
    expect(retryResponse.status()).toBe(200);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    await expect(page.getByTestId("bbps-receipt")).toHaveAccessibleName("Bill payment successful");
    await expectBalance(page, opening - amount);
  });

  test("bbps: surfaces polling failure notice while pending offline and recovers via Check status", async ({
    page,
    credentials,
  }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await ensureWalletBalance(page);
    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const opening = await readBalance(page);
    const amount = 10_511;

    const id = await agentId(page, apiUrl());
    await simPost("/_sim/scenarios", {
      agentId: id,
      service: "bbps",
      scenario: "pending_success",
      pendingMs: 6000,
      remaining: 1,
    });

    await prepareBbpsConfirm(page, "105.11");
    const tpinDialog = await openBbpsTpin(page, tpin);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      tpinDialog.getByTestId("bbps-tpin-confirm").click(),
    ]);
    const tx = (await response.json()) as { id: string };

    let blockPolling = true;
    await page.route(`**/portal/transactions/v1/transactions/${tx.id}`, (route) =>
      blockPolling ? route.abort("failed") : route.continue(),
    );
    await page.route("**/portal/transactions/v1/transactions/events", (route) =>
      blockPolling ? route.abort("failed") : route.continue(),
    );

    const pendingDialog = page.getByTestId("bbps-receipt");
    await expect(pendingDialog).toHaveAccessibleName("Bill payment pending");
    await pendingDialog.getByTestId("bbps-receipt-check-status").click();
    await expect(
      pendingDialog.getByText(
        "Couldn't get the latest status. The payment may have gone through — check Today before trying again.",
      ),
    ).toBeVisible();

    blockPolling = false;
    await page.waitForTimeout(6000);
    const check = pendingDialog.getByTestId("bbps-receipt-check-status");
    if (await check.isVisible()) {
      await check.click({ timeout: 5000 }).catch(() => undefined);
    }
    await expect(page.getByTestId("bbps-receipt")).toHaveAccessibleName(
      "Bill payment successful",
      outcomeTimeout,
    );
    await expectBalance(page, opening - amount);
  });
});
