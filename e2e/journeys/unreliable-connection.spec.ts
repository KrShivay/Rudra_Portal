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
  await expect(main(page).getByRole("heading", { name: "Recharge", exact: true })).toBeVisible();
  await main(page).getByRole("textbox", { name: "Mobile number" }).fill(rechargeMobile);
  await expect(main(page).getByRole("combobox", { name: "Operator" })).toHaveValue("EXAMPLE");
  await expect(main(page).getByRole("combobox", { name: "Circle" })).toHaveValue("KA");
  await main(page).getByRole("button", { name: "Next" }).click();
  await main(page).getByRole("textbox", { name: "Amount (₹)" }).fill(amountRupees);
  await main(page).getByRole("button", { name: "Next" }).click();
  await expect(main(page).getByRole("heading", { name: "Confirm" })).toBeVisible();
}

async function openRechargeTpin(page: Page, amountPaise: number, tpin: string) {
  await main(page)
    .getByRole("button", { name: `Pay ${money(amountPaise)}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await dialog.getByLabel("TPIN", { exact: true }).fill(tpin);
  return dialog;
}

async function prepareBbpsConfirm(page: Page, amountRupees: string) {
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Bill payments", exact: true })
    .click();
  await expect(
    main(page).getByRole("heading", { name: "Bill payments", exact: true }),
  ).toBeVisible();
  await main(page).getByRole("button", { name: "Broadband" }).click();
  await main(page).getByRole("combobox", { name: "Search billers" }).fill("Spruce Fibre");
  await main(page)
    .getByRole("option", { name: /^Spruce Fibre / })
    .click();
  await main(page).getByRole("textbox", { name: "Account number" }).fill("1234567890");
  await main(page).getByRole("textbox", { name: "Amount (₹)" }).fill(amountRupees);
  await main(page).getByRole("button", { name: "Review payment" }).click();
  await expect(main(page).getByRole("region", { name: "Confirm" })).toBeVisible();
}

async function openBbpsTpin(page: Page, tpin: string) {
  await main(page).getByRole("button", { name: "Pay bill", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await dialog.getByLabel("TPIN", { exact: true }).fill(tpin);
  return dialog;
}

async function prepareVerifiedDmtSender(page: Page, mobile: string) {
  await ensureVerifiedDmtSender(page, mobile);
  await main(page).getByRole("button", { name: "Next" }).click();
  const radio = main(page).getByRole("radio", { name: "Ravi Kumar" });
  const empty = main(page).getByText("No beneficiaries yet");
  const addBtn = main(page).getByRole("button", { name: "Add beneficiary" });
  await expect(addBtn).toBeVisible(outcomeTimeout);
  await expect(empty.or(main(page).getByRole("list", { name: "Saved beneficiaries" }))).toBeVisible(
    outcomeTimeout,
  );
  if (!(await radio.isVisible())) {
    await addBtn.click();
    const form = page.getByRole("dialog", { name: "Add beneficiary" }).getByRole("form");
    const account = "123456000001";
    await form.getByRole("textbox", { name: "Beneficiary name" }).fill("Ravi Kumar");
    await form.getByRole("textbox", { name: "Account number", exact: true }).fill(account);
    await form.getByRole("textbox", { name: "Confirm account number" }).fill(account);
    await form.getByRole("textbox", { name: "IFSC" }).fill(dmtIfsc);
    await expect(form).toContainText("Fictional Bank");
    await form.getByRole("button", { name: "Add", exact: true }).click();
    await expect(radio).toBeVisible();
  }
  await radio.check();
  await main(page).getByRole("button", { name: "Next" }).click();
}

async function enterDmtAmountToConfirm(page: Page, amountRupees: string) {
  const transfer = main(page).getByRole("region", { name: "Amount" });
  await transfer.getByRole("textbox", { name: "Amount (₹)" }).fill(amountRupees);
  const quote = transfer.getByRole("region", { name: "Fee quote" });
  await expect(quote).toContainText("Collect from customer");
  const text = (await quote.innerText()).replace(/\s+/g, " ");
  const match = /Collect from customer\s*₹([\d,]+)\.(\d{2})/.exec(text);
  if (!match) throw new Error(`Missing total in quote: ${text}`);
  const totalPaise = Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
  await main(page)
    .getByRole("button", { name: /^Review and confirm/ })
    .click();
  await expect(main(page).getByRole("region", { name: "Confirm" })).toContainText(
    money(totalPaise),
  );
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
    await page.route("**/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const key = route.request().headers()["idempotency-key"];
      if (key) keys.push(key);
      await route.continue();
    });

    await context.setOffline(true);
    const tpinDialog = await openRechargeTpin(page, amount, tpin);
    const failedEvent = page.waitForEvent(
      "requestfailed",
      (req) => req.method() === "POST" && new URL(req.url()).pathname === "/v1/transactions",
    );
    await tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await failedEvent;
    await expect(tpinDialog).toBeHidden();
    // Unresolved money request: the page alert replaces the shell toast (8dd263fd).
    await expect(main(page).getByText(/recharge status is unknown/i)).toBeVisible();

    await context.setOffline(false);
    const retryDialog = await openRechargeTpin(page, amount, tpin);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      retryDialog.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    // 201 proves the first offline attempt never reached the server; same key reused on retry.
    expect(response.status()).toBe(201);
    const created = (await response.json()) as { id: string; state: string };
    expect(created.state).toBe("success");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);

    await expect(page.getByRole("dialog", { name: "Recharge successful" })).toBeVisible();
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

    await page.route("**/v1/transactions", async (route) => {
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

    const tpinDialog = await openRechargeTpin(page, amount, tpin);
    await tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(tpinDialog).toBeHidden();
    // Unresolved money request: the page alert replaces the shell toast (8dd263fd).
    await expect(main(page).getByText(/recharge status is unknown/i)).toBeVisible();
    expect(serverCreatedId).toBeTruthy();

    const retryDialog = await openRechargeTpin(page, amount, tpin);
    const [retryResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      retryDialog.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    expect(retryResponse.status()).toBe(200);
    const replayed = (await retryResponse.json()) as { id: string; state: string };
    expect(replayed.id).toBe(serverCreatedId);
    expect(replayed.state).toBe("success");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);

    await expect(page.getByRole("dialog", { name: "Recharge successful" })).toBeVisible();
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
    await page.route("**/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      if (dropOnce) {
        dropOnce = false;
        await route.fetch();
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    const tpinDialog = await openRechargeTpin(page, 10_300, tpin);
    await tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click();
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
    const tpinDialog = await openRechargeTpin(page, amount, tpin);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    expect(response.status()).toBe(201);
    const pendingDialog = page.getByRole("dialog", { name: "Recharge pending" });
    await expect(pendingDialog).toBeVisible();

    await context.setOffline(true);
    await page.waitForTimeout(3500);
    await context.setOffline(false);
    await expect(async () => {
      const failedAlert = page.getByRole("alertdialog", { name: "Request failed" });
      if (await failedAlert.isVisible()) {
        await failedAlert.getByRole("button", { name: "Close" }).click();
      }
      await expect(page.getByRole("dialog", { name: "Recharge successful" })).toBeVisible({
        timeout: 1000,
      });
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
    const tpinDialog = await openRechargeTpin(page, amount, tpin);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    const tx = (await response.json()) as { id: string };

    await page.route(`**/v1/transactions/${tx.id}`, (route) => route.abort("failed"));
    await page.route("**/v1/transactions/events", (route) => route.abort("failed"));

    const pendingDialog = page.getByRole("dialog", { name: "Recharge pending" });
    await expect(pendingDialog).toBeVisible();
    // Wait past one 3000ms polling interval so GET /v1/transactions/:id fails.
    await page.waitForTimeout(3500);
    await saveFindingScreenshot(page, "recharge-polling-failure");
    await expect(
      pendingDialog.getByText(/couldn't get|status.*unavailable|check again/i),
    ).toBeVisible();
    await expect(pendingDialog.getByRole("button", { name: "Check status" })).toBeVisible();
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
    await page.route("**/v1/transactions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const key = route.request().headers()["idempotency-key"];
      if (key) keys1.push(key);
      await route.continue();
    });

    await context.setOffline(true);
    await main(page).getByRole("button", { name: "Continue to TPIN" }).click();
    const tpin1 = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpin1.getByLabel("TPIN", { exact: true }).fill(tpin);
    const failed1 = page.waitForEvent(
      "requestfailed",
      (req) => req.method() === "POST" && new URL(req.url()).pathname === "/v1/transactions",
    );
    await tpin1.getByRole("button", { name: "Confirm", exact: true }).click();
    await failed1;
    await expect(main(page).getByText(/transfer status is unknown/i)).toBeVisible();

    await context.setOffline(false);
    await main(page).getByRole("button", { name: "Retry transfer" }).click();
    await tpin1.getByLabel("TPIN", { exact: true }).fill(tpin);
    const [res1] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      tpin1.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    // 201 confirms the offline attempt did not reach the server; retry reuses the same key.
    expect(res1.status()).toBe(201);
    const tx1 = (await res1.json()) as { id: string; state: string };
    expect(tx1.state).toBe("success");
    expect(keys1).toHaveLength(2);
    expect(keys1[0]).toBe(keys1[1]);
    await expect(page.getByRole("dialog", { name: "Transfer successful" })).toBeVisible();
    await expectBalance(page, opening1 - total1);
    await page
      .getByRole("dialog", { name: "Transfer successful" })
      .getByRole("button", { name: "New transfer" })
      .click();
    await page.unroute("**/v1/transactions");

    // 2. Drop after submit (server processes POST, response aborted -> unresolved)
    await main(page).getByRole("textbox", { name: "Customer mobile number" }).fill(mobile);
    await main(page).getByRole("button", { name: "Look up" }).click();
    await expect(main(page).getByRole("region", { name: "Sender details" })).toContainText(
      "Asha Verma",
    );
    await main(page).getByRole("button", { name: "Next" }).click();
    await main(page).getByRole("radio", { name: "Ravi Kumar" }).check();
    await main(page).getByRole("button", { name: "Next" }).click();

    const opening2 = await readBalance(page);
    const total2 = await enterDmtAmountToConfirm(page, "105");
    const keys2: string[] = [];
    let createdAfterDropId: string | undefined;
    let dropAfter = true;
    await page.route("**/v1/transactions", async (route) => {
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

    await main(page).getByRole("button", { name: "Continue to TPIN" }).click();
    const tpin2 = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpin2.getByLabel("TPIN", { exact: true }).fill(tpin);
    await tpin2.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(main(page).getByText(/transfer status is unknown/i)).toBeVisible();
    expect(createdAfterDropId).toBeTruthy();

    await main(page).getByRole("button", { name: "Retry transfer" }).click();
    await tpin2.getByLabel("TPIN", { exact: true }).fill(tpin);
    const [res2] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      tpin2.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    expect(res2.status()).toBe(200);
    const replayed2 = (await res2.json()) as { id: string; state: string };
    expect(replayed2.id).toBe(createdAfterDropId);
    expect(keys2).toHaveLength(2);
    expect(keys2[0]).toBe(keys2[1]);
    await expect(page.getByRole("dialog", { name: "Transfer successful" })).toBeVisible();
    await expectBalance(page, opening2 - total2);
    const report2 = await listTodayReport(page, "bc");
    expect(report2.items.filter((r) => r.id === createdAfterDropId)).toHaveLength(1);
    await page
      .getByRole("dialog", { name: "Transfer successful" })
      .getByRole("button", { name: "New transfer" })
      .click();
    await page.unroute("**/v1/transactions");

    // 3. Rejected request (.13 = immediate bank decline) is clearly distinct from unresolved
    // (run before pending .11 so the beneficiary does not enter the 10-minute pending cooldown).
    const opening4 = await readBalance(page);
    await main(page).getByRole("textbox", { name: "Customer mobile number" }).fill(mobile);
    await main(page).getByRole("button", { name: "Look up" }).click();
    await expect(main(page).getByRole("region", { name: "Sender details" })).toContainText(
      "Asha Verma",
    );
    await main(page).getByRole("button", { name: "Next" }).click();
    await main(page).getByRole("radio", { name: "Ravi Kumar" }).check();
    await main(page).getByRole("button", { name: "Next" }).click();
    await enterDmtAmountToConfirm(page, "100.13");
    await main(page).getByRole("button", { name: "Continue to TPIN" }).click();
    const tpin4 = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpin4.getByLabel("TPIN", { exact: true }).fill(tpin);
    await tpin4.getByRole("button", { name: "Confirm", exact: true }).click();
    const failedDialog = page.getByRole("dialog", { name: "Transfer failed" });
    await expect(failedDialog).toBeVisible(outcomeTimeout);
    await expect(failedDialog).toContainText("The bank declined the transaction.");
    await expectBalance(page, opening4);
    await failedDialog.getByRole("button", { name: "New transfer" }).click();

    // 4. Drop while polling a pending .11 transfer -> alert shown, Check status recovers final state
    await main(page).getByRole("textbox", { name: "Customer mobile number" }).fill(mobile);
    await main(page).getByRole("button", { name: "Look up" }).click();
    await expect(main(page).getByRole("region", { name: "Sender details" })).toContainText(
      "Asha Verma",
    );
    await main(page).getByRole("button", { name: "Next" }).click();
    await main(page).getByRole("radio", { name: "Ravi Kumar" }).check();
    await main(page).getByRole("button", { name: "Next" }).click();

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
    await main(page).getByRole("button", { name: "Continue to TPIN" }).click();
    const tpin3 = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpin3.getByLabel("TPIN", { exact: true }).fill(tpin);
    const [res3] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      tpin3.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    expect(res3.status()).toBe(201);
    const tx3 = (await res3.json()) as { id: string; state: string };
    expect(tx3.state).toBe("pending");

    const pendingDialog = page.getByRole("dialog", { name: "Transfer pending" });
    await expect(pendingDialog).toBeVisible();

    let blockPolling = true;
    await page.route(`**/v1/transactions/${tx3.id}`, async (route) => {
      if (blockPolling) return route.abort("failed");
      return route.continue();
    });
    await page.route("**/v1/transactions/events", async (route) => {
      if (blockPolling) return route.abort("failed");
      return route.continue();
    });

    await pendingDialog.getByRole("button", { name: "Check status" }).click();
    await expect(
      pendingDialog.getByText("Couldn't get the latest status. Check again before sending."),
    ).toBeVisible();

    blockPolling = false;
    await page.waitForTimeout(6000);
    await pendingDialog.getByRole("button", { name: "Check status" }).click();
    await expect(page.getByRole("dialog", { name: "Transfer successful" })).toBeVisible(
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
    await page.route("**/v1/transactions", async (route) => {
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
    await tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(tpinDialog).toBeHidden();
    await expect(main(page).getByText(/status is unknown.*Today or Reports/i)).toBeVisible();

    await main(page).getByRole("button", { name: "Retry payment", exact: true }).click();
    const retryDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await retryDialog.getByLabel("TPIN", { exact: true }).fill(tpin);
    const [retryResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      retryDialog.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    expect(retryResponse.status()).toBe(200);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    await expect(page.getByRole("dialog", { name: "Bill payment successful" })).toBeVisible();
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
          res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
      ),
      tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    const tx = (await response.json()) as { id: string };

    let blockPolling = true;
    await page.route(`**/v1/transactions/${tx.id}`, (route) =>
      blockPolling ? route.abort("failed") : route.continue(),
    );
    await page.route("**/v1/transactions/events", (route) =>
      blockPolling ? route.abort("failed") : route.continue(),
    );

    const pendingDialog = page.getByRole("dialog", { name: "Bill payment pending" });
    await expect(pendingDialog).toBeVisible();
    await pendingDialog.getByRole("button", { name: "Check status" }).click();
    await expect(
      pendingDialog.getByText("Couldn't get the latest status. Check again before retrying."),
    ).toBeVisible();

    blockPolling = false;
    await page.waitForTimeout(6000);
    await pendingDialog.getByRole("button", { name: "Check status" }).click();
    await expect(page.getByRole("dialog", { name: "Bill payment successful" })).toBeVisible(
      outcomeTimeout,
    );
    await expectBalance(page, opening - amount);
  });
});
