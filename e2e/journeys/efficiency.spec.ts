import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { apiUrl, fixtures } from "../support/helpers";
import { geoHeader } from "../support/geo";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu, primaryNavigation } from "../support/navigation";
import { mockRdService } from "../support/rd-service";
import { agentId, credential, signInAgent, simPost, type Credentials } from "../support/session";
import {
  ensureVerifiedDmtSender,
  ensureWalletBalance,
  fictionalAadhaar,
  main,
  outcomeTimeout,
} from "./helpers";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const baselinePath = resolve(__dirname, "efficiency-baseline.json");

type JourneyMetrics = {
  elapsedMs: number;
  clicks: number;
  keystrokes: number;
  fieldsFilled: number;
  dialogsOpened: number;
  routeChanges: number;
  apiCalls: number;
};

type BaselineFile = Record<string, JourneyMetrics>;

function createTracker(page: Page) {
  let clicks = 0;
  let keystrokes = 0;
  let fieldsFilled = 0;
  let routeChanges = 0;
  let apiCalls = 0;
  let lastPath = "";
  let dialogStart = 0;
  const apiOrigin = new URL(apiUrl()).origin;

  const onNav = (frame: ReturnType<Page["mainFrame"]>) => {
    if (frame !== page.mainFrame()) return;
    const url = new URL(page.url());
    const next = url.pathname + url.search;
    if (next !== lastPath) {
      lastPath = next;
      routeChanges++;
    }
  };
  const onRequest = (
    req: Parameters<Page["on"]>[1] extends (arg: infer R) => unknown ? R : never,
  ) => {
    void req;
  };
  void onRequest;

  const requestHandler = (request: { url(): string }) => {
    const url = new URL(request.url());
    if (
      url.origin === apiOrigin &&
      url.pathname !== "/portal/transactions/v1/transactions/events"
    ) {
      apiCalls++;
    }
  };

  return {
    async start() {
      clicks = 0;
      keystrokes = 0;
      fieldsFilled = 0;
      routeChanges = 0;
      apiCalls = 0;
      const url = new URL(page.url());
      lastPath = url.pathname + url.search;
      dialogStart = await page.evaluate(() => {
        const w = window as unknown as { __rdDialogOpens?: number };
        return w.__rdDialogOpens ?? 0;
      });
      page.on("framenavigated", onNav);
      page.on("request", requestHandler);
      return performance.now();
    },
    async stop(startedAt: number): Promise<JourneyMetrics> {
      page.off("framenavigated", onNav);
      page.off("request", requestHandler);
      const dialogEnd = await page.evaluate(() => {
        const w = window as unknown as { __rdDialogOpens?: number };
        return w.__rdDialogOpens ?? 0;
      });
      return {
        elapsedMs: Math.round(performance.now() - startedAt),
        clicks,
        keystrokes,
        fieldsFilled,
        dialogsOpened: Math.max(0, dialogEnd - dialogStart),
        routeChanges,
        apiCalls,
      };
    },
    async click(locator: Locator) {
      clicks++;
      await locator.click();
    },
    async check(locator: Locator) {
      clicks++;
      await locator.check();
    },
    async fill(locator: Locator, value: string) {
      fieldsFilled++;
      keystrokes += value.length;
      await locator.fill(value);
    },
    async selectOption(locator: Locator, option: Parameters<Locator["selectOption"]>[0]) {
      clicks++;
      fieldsFilled++;
      await locator.selectOption(option);
    },
  };
}

async function installDialogObserver(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __rdDialogOpens?: number };
    w.__rdDialogOpens = 0;
    const seen = new WeakSet<Element>();
    const scan = (root: ParentNode) => {
      if (root instanceof Element && root.matches('[role="dialog"], [role="alertdialog"]')) {
        if (!seen.has(root)) {
          seen.add(root);
          w.__rdDialogOpens = (w.__rdDialogOpens ?? 0) + 1;
        }
      }
      if ("querySelectorAll" in root) {
        for (const el of root.querySelectorAll('[role="dialog"], [role="alertdialog"]')) {
          if (!seen.has(el)) {
            seen.add(el);
            w.__rdDialogOpens = (w.__rdDialogOpens ?? 0) + 1;
          }
        }
      }
    };
    const start = () => {
      if (!document.body) return;
      scan(document.body);
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node instanceof Element) scan(node);
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start, { once: true });
    } else {
      start();
    }
  });
}

async function goHome(page: Page) {
  await page.goto("/dashboard");
  await expect(
    main(page)
      .getByTestId("home-header")
      .getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
}

test("records UX8d efficiency metrics across the 6 end-to-end journeys and checks baseline", async ({
  page,
  credentials,
}) => {
  await page.clock.install();
  await installDialogObserver(page);
  await mockRdService(page);
  await signInAgent(page, credentials, fixtures.ready);
  await ensureWalletBalance(page);
  const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
  const id = await agentId(page, apiUrl());
  const tracker = createTracker(page);
  const results: BaselineFile = {};

  // Setup for Journey 1: ensure a deterministic KYC-verified DMT sender exists with no saved
  // beneficiaries so Journey 1 isolates "DMT send to a new beneficiary (Verify & add)".
  const dmtSenderMobile = "9999111102";
  await ensureVerifiedDmtSender(page, dmtSenderMobile, { clearBeneficiaries: true });

  // Setup for Journey 2: ensure daily AePS agent auth is active if not already authenticated today.
  await page.goto("/aeps");
  const authDialog = page.getByTestId("aeps-auth-dialog");
  const cashTab = main(page).getByTestId("aeps-navigation-tab-withdrawal");
  await expect(authDialog.or(cashTab)).toBeVisible(outcomeTimeout);
  if (await authDialog.isVisible()) {
    await authDialog.getByTestId("aeps-auth-consent").check();
    await authDialog.getByTestId("aeps-agent-fingerprint-detect").click();
    await authDialog.getByTestId("aeps-agent-fingerprint-capture").click();
    await authDialog.getByTestId("aeps-auth-submit").click();
    await expect(cashTab).toBeVisible(outcomeTimeout);
  }

  // (1) DMT send to a new beneficiary (Verify & add)
  {
    await goHome(page);
    const t0 = await tracker.start();
    await tracker.click(main(page).getByTestId("home-service-bc"));
    await expect(page).toHaveURL(/\/dmt$/);
    await tracker.fill(main(page).getByTestId("dmt-sender-mobile"), dmtSenderMobile);
    await tracker.click(main(page).getByTestId("dmt-sender-lookup"));
    await expect(main(page).getByTestId("dmt-sender-details")).toContainText("Asha Verma");
    await tracker.click(main(page).getByTestId("dmt-transfer-form-next"));
    await tracker.click(main(page).getByTestId("dmt-beneficiary-add"));
    const form = page
      .getByTestId("dmt-beneficiary-add-dialog")
      .getByTestId("dmt-beneficiary-add-form");
    const acc = `7700${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    await tracker.fill(form.getByTestId("dmt-beneficiary-name"), "Ravi Kumar");
    await tracker.fill(form.getByTestId("dmt-beneficiary-account"), acc);
    await tracker.fill(form.getByTestId("dmt-beneficiary-account-confirm"), acc);
    await tracker.fill(form.getByTestId("dmt-beneficiary-ifsc"), "FICT0000001");
    await expect(form).toContainText("Fictional Bank");
    await tracker.click(form.getByTestId("dmt-beneficiary-verify-add"));
    const verifyFee = page.getByTestId("dmt-beneficiary-verify-add-dialog");
    await expect(verifyFee.getByTestId("dmt-beneficiary-fee-submit")).toBeEnabled();
    await tracker.click(verifyFee.getByTestId("dmt-beneficiary-fee-submit"));
    const tpinVerify = page.getByTestId("dmt-verify-tpin");
    await tracker.fill(tpinVerify.getByTestId("dmt-verify-tpin-input"), tpin);
    await tracker.click(tpinVerify.getByTestId("dmt-verify-tpin-confirm"));
    const verified = page.getByTestId("dmt-verify-result");
    await expect(verified).toHaveAccessibleName("Account holder name differs", outcomeTimeout);
    await tracker.click(verified.getByTestId("dmt-verify-result-add"));
    await expect(main(page).getByRole("radio", { name: "RAVI FICTIONAL" })).toBeChecked();
    await tracker.click(main(page).getByTestId("dmt-transfer-form-next"));
    const transfer = main(page).getByTestId("dmt-transfer-amount");
    await tracker.fill(transfer.getByTestId("dmt-transfer-amount-input"), "200");
    await tracker.click(main(page).getByTestId("dmt-transfer-form-next"));
    const review = main(page).getByTestId("dmt-transfer-review");
    await expect(review.getByTestId("dmt-review-quote")).toContainText("Cash to collect");
    await tracker.click(main(page).getByTestId("dmt-transfer-form-submit"));
    const tpinTransfer = page.getByTestId("dmt-transfer-tpin");
    await tracker.fill(tpinTransfer.getByTestId("dmt-transfer-tpin-input"), tpin);
    await tracker.click(tpinTransfer.getByTestId("dmt-transfer-tpin-confirm"));
    await expect(page.getByTestId("dmt-transfer-result")).toHaveAccessibleName(
      "Transfer successful",
      outcomeTimeout,
    );
    results["1_dmt_verify_and_send"] = await tracker.stop(t0);
  }

  // (2) AePS cash withdrawal
  {
    await goHome(page);
    const t0 = await tracker.start();
    await tracker.click(main(page).getByTestId("home-service-aeps"));
    await expect(page).toHaveURL(/\/aeps$/);
    const content = main(page);
    await tracker.click(content.getByTestId("aeps-navigation-tab-withdrawal"));
    await tracker.fill(content.getByTestId("aeps-customer-aadhaar"), fictionalAadhaar());
    await tracker.fill(content.getByTestId("aeps-customer-mobile"), "9999000009");
    await tracker.fill(content.getByTestId("aeps-customer-bank"), "Acorn");
    await tracker.click(content.getByRole("option", { name: "Acorn Bank" }));
    await tracker.fill(content.getByTestId("aeps-customer-amount"), "500");
    await tracker.check(content.getByTestId("aeps-customer-consent"));
    await tracker.click(content.getByTestId("aeps-transaction-form-next"));
    await expect(content.getByTestId("aeps-transaction-form-heading")).toHaveText("Fingerprint");
    await tracker.click(content.getByTestId("aeps-customer-proof-fingerprint-detect"));
    await tracker.click(content.getByTestId("aeps-customer-proof-fingerprint-capture"));
    const tpinDialog = page.getByTestId("aeps-transaction-tpin");
    await tracker.fill(tpinDialog.getByTestId("aeps-transaction-tpin-input"), tpin);
    await tracker.click(tpinDialog.getByTestId("aeps-transaction-tpin-confirm"));
    await expect(page.getByTestId("payment-receipt")).toHaveAccessibleName(
      "Cash withdrawal successful",
      outcomeTimeout,
    );
    results["2_aeps_cash_withdrawal"] = await tracker.stop(t0);
  }

  // (3) BBPS bill payment
  {
    await goHome(page);
    const t0 = await tracker.start();
    await tracker.click(main(page).getByTestId("home-service-bbps"));
    await expect(page).toHaveURL(/\/bbps$/);
    await tracker.click(main(page).getByTestId("bbps-category-electricity"));
    await tracker.fill(main(page).getByTestId("bbps-biller-search"), "Cedar Power");
    await tracker.click(main(page).getByRole("option", { name: /^Cedar Power / }));
    await tracker.fill(main(page).getByTestId("bbps-param-0-input"), "1234567890");
    await tracker.click(main(page).getByTestId("bbps-stepper-next"));
    await expect(main(page).getByTestId("bbps-bill-summary")).toBeVisible();
    await tracker.click(main(page).getByTestId("bbps-stepper-next"));
    await tracker.click(main(page).getByTestId("bbps-stepper-submit"));
    const tpinDialog = page.getByTestId("bbps-tpin");
    await tracker.fill(tpinDialog.getByTestId("bbps-tpin-input"), tpin);
    await tracker.click(tpinDialog.getByTestId("bbps-tpin-confirm"));
    await expect(page.getByTestId("bbps-receipt")).toBeVisible(outcomeTimeout);
    results["3_bbps_bill_payment"] = await tracker.stop(t0);
  }

  // (4) Recharge
  let rechargeId = "";
  {
    await goHome(page);
    const t0 = await tracker.start();
    await tracker.click(
      primaryNavigation(page).getByRole("button", { name: "Services", exact: true }),
    );
    await tracker.click(
      page
        .getByRole("menu", { name: "Services", exact: true })
        .getByRole("menuitem", { name: "Recharge", exact: true }),
    );
    await expect(main(page).getByTestId("recharge-header-title")).toBeVisible();
    await tracker.click(main(page).getByTestId("recharge-kind-tabs-tab-postpaid"));
    await tracker.fill(main(page).getByTestId("recharge-number-input"), "9876543210");
    await expect(main(page).getByTestId("recharge-operator-select")).toHaveValue("EXAMPLE");
    await tracker.click(main(page).getByTestId("recharge-stepper-next"));
    await tracker.fill(main(page).getByTestId("recharge-amount-input"), "199.00");
    await tracker.click(main(page).getByTestId("recharge-stepper-next"));
    await tracker.click(main(page).getByTestId("recharge-stepper-submit"));
    const tpinDialog = page.getByTestId("recharge-tpin");
    await tracker.fill(tpinDialog.getByTestId("recharge-tpin-input"), tpin);
    const [res] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/portal/transactions/v1/transactions",
      ),
      tracker.click(tpinDialog.getByTestId("recharge-tpin-confirm")),
    ]);
    rechargeId = ((await res.json()) as { id: string }).id;
    await expect(page.getByTestId("recharge-receipt")).toBeVisible(outcomeTimeout);
    results["4_recharge"] = await tracker.stop(t0);
  }

  // (5) Find yesterday's transaction in Reports and open its invoice
  // Advance browser clock by 1 day so the transaction created in (4) falls in IST "Yesterday".
  {
    const realNow = Date.now();
    await goHome(page);
    // The page then finds every location fix a day old, and the BFF refuses one from the future.
    // Stamp fixes with the page's clock and send the real time.
    await page.evaluate(() => {
      const geo = navigator.geolocation;
      const locate = geo.getCurrentPosition.bind(geo);
      geo.getCurrentPosition = (ok, failed, options) =>
        locate(
          ({ coords }) => ok({ coords, timestamp: Date.now() } as GeolocationPosition),
          failed,
          options,
        );
    });
    await page.route(`${apiUrl()}/**`, (route) =>
      route.continue({ headers: { ...route.request().headers(), "x-geo": geoHeader() } }),
    );
    await page.clock.setSystemTime(realNow + 86_400_000);
    const t0 = await tracker.start();
    await tracker.click(
      primaryNavigation(page).getByRole("link", { name: "Reports", exact: true }),
    );
    await expect(main(page).getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
    await tracker.click(main(page).getByRole("button", { name: /^Service\b/ }));
    await tracker.click(
      page.getByRole("listbox").getByRole("option", { name: "Recharge", exact: true }),
    );
    await tracker.click(main(page).getByRole("tab", { name: "Yesterday", exact: true }));
    const row = main(page)
      .getByRole("table", { name: "Report" })
      .getByRole("row")
      .filter({ has: page.getByTitle(rechargeId, { exact: true }) });
    await expect(row).toBeVisible(outcomeTimeout);
    await tracker.click(row.getByRole("button", { name: "Invoice" }));
    await expect(page.getByTestId("payment-receipt")).toContainText(rechargeId);
    results["5_reports_yesterday_invoice"] = await tracker.stop(t0);
    await page.clock.setSystemTime(Date.now());
  }

  // (6) Recover a pending transaction (submit .11 DMT transfer, close pending dialog, recover via Check status)
  {
    await simPost("/_sim/scenarios", {
      agentId: id,
      service: "bc",
      scenario: "pending_success",
      pendingMs: 4000,
      remaining: 1,
    });
    await page.goto("/dmt");
    await main(page).getByTestId("dmt-sender-mobile").fill(dmtSenderMobile);
    await main(page).getByTestId("dmt-sender-lookup").click();
    await expect(main(page).getByTestId("dmt-sender-details")).toContainText("Asha Verma");
    await main(page).getByTestId("dmt-transfer-form-next").click();
    await main(page).getByRole("radio", { name: "RAVI FICTIONAL" }).check();
    await main(page).getByTestId("dmt-transfer-form-next").click();
    const transfer = main(page).getByTestId("dmt-transfer-amount");
    await transfer.getByTestId("dmt-transfer-amount-input").fill("100.11");
    await main(page).getByTestId("dmt-transfer-form-next").click();
    const review = main(page).getByTestId("dmt-transfer-review");
    await expect(review.getByTestId("dmt-review-quote")).toContainText("Cash to collect");
    await main(page).getByTestId("dmt-transfer-form-submit").click();
    const tpinDialog = page.getByTestId("dmt-transfer-tpin");
    await tpinDialog.getByTestId("dmt-transfer-tpin-input").fill(tpin);
    await tpinDialog.getByTestId("dmt-transfer-tpin-confirm").click();
    const pending = page.getByTestId("dmt-transfer-result");
    await expect(pending).toHaveAccessibleName("Transfer pending");

    const t0 = await tracker.start();
    await tracker.click(pending.getByTestId("dmt-transfer-result-close"));
    await expect(pending).toBeHidden();
    await page.waitForTimeout(4500);
    await tracker.click(main(page).getByTestId("dmt-transfer-view-result"));
    await expect(page.getByTestId("dmt-transfer-result")).toHaveAccessibleName(
      "Transfer successful",
      outcomeTimeout,
    );
    results["6_recover_pending_transaction"] = await tracker.stop(t0);
  }

  console.log("UX8D_EFFICIENCY_RESULTS:" + JSON.stringify(results));

  let existing: BaselineFile | undefined;
  try {
    existing = JSON.parse(await readFile(baselinePath, "utf8")) as BaselineFile;
  } catch {
    existing = undefined;
  }

  if (!existing || process.env.UPDATE_BASELINE === "1") {
    await writeFile(baselinePath, JSON.stringify(results, null, 2) + "\n", "utf8");
    return;
  }

  for (const [journey, current] of Object.entries(results)) {
    const baseMetrics = existing[journey];
    expect(baseMetrics, `Missing baseline entry for ${journey}`).toBeDefined();
    for (const metric of ["clicks", "keystrokes", "fieldsFilled"] as const) {
      const limit = Math.ceil(baseMetrics![metric] * 1.1);
      expect(
        current[metric],
        `${journey}.${metric} grew >10%: ${current[metric]} > ${limit} (baseline ${baseMetrics![metric]})`,
      ).toBeLessThanOrEqual(limit);
    }
  }
});
