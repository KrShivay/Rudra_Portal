import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { apiUrl, fixtures } from "../support/helpers";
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
    if (url.origin === apiOrigin && url.pathname !== "/v1/transactions/events") {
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
    main(page).getByRole("heading", { name: "Home", exact: true, level: 1 }),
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
  const authHeading = main(page).getByRole("heading", { name: "Authenticate for today" });
  const cashTab = main(page).getByRole("tab", { name: "Cash withdrawal", exact: true });
  await expect(authHeading.or(cashTab)).toBeVisible(outcomeTimeout);
  if (await authHeading.isVisible()) {
    await main(page)
      .getByRole("checkbox", { name: /my fingerprint/ })
      .check();
    await main(page).getByRole("button", { name: "Detect device" }).click();
    await main(page).getByRole("button", { name: "Capture" }).click();
    await main(page).getByRole("button", { name: "Authenticate" }).click();
    await expect(cashTab).toBeVisible(outcomeTimeout);
  }

  // (1) DMT send to a new beneficiary (Verify & add)
  {
    await goHome(page);
    const t0 = await tracker.start();
    await tracker.click(main(page).getByRole("button", { name: /^Money transfer$/ }));
    await expect(page).toHaveURL(/\/dmt$/);
    await tracker.fill(
      main(page).getByRole("textbox", { name: "Customer mobile number" }),
      dmtSenderMobile,
    );
    await tracker.click(main(page).getByRole("button", { name: "Look up" }));
    await expect(main(page).getByRole("region", { name: "Sender details" })).toContainText(
      "Asha Verma",
    );
    await tracker.click(main(page).getByRole("button", { name: "Next" }));
    await tracker.click(main(page).getByRole("button", { name: "Add beneficiary" }));
    const form = page.getByRole("dialog", { name: "Add beneficiary" }).getByRole("form");
    const acc = `7700${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    await tracker.fill(form.getByRole("textbox", { name: "Beneficiary name" }), "Ravi Kumar");
    await tracker.fill(form.getByRole("textbox", { name: "Account number", exact: true }), acc);
    await tracker.fill(form.getByRole("textbox", { name: "Confirm account number" }), acc);
    await tracker.fill(form.getByRole("textbox", { name: "IFSC" }), "FICT0000001");
    await expect(form).toContainText("Fictional Bank");
    await tracker.click(form.getByRole("button", { name: "Verify & add" }));
    const verifyFee = page.getByRole("dialog", { name: "Verify & add" });
    await expect(verifyFee.getByRole("button", { name: "Continue to TPIN" })).toBeEnabled();
    await tracker.click(verifyFee.getByRole("button", { name: "Continue to TPIN" }));
    const tpinVerify = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tracker.fill(tpinVerify.getByLabel("TPIN", { exact: true }), tpin);
    await tracker.click(tpinVerify.getByRole("button", { name: "Confirm", exact: true }));
    const verified = page.getByRole("dialog", { name: "Verification successful" });
    await expect(verified).toBeVisible(outcomeTimeout);
    await tracker.click(verified.getByRole("button", { name: "Add beneficiary" }));
    await expect(main(page).getByRole("radio", { name: "RAVI FICTIONAL" })).toBeChecked();
    await tracker.click(main(page).getByRole("button", { name: "Next" }));
    const transfer = main(page).getByRole("region", { name: "Amount" });
    await tracker.fill(transfer.getByRole("textbox", { name: "Amount (₹)" }), "200");
    await expect(transfer.getByRole("region", { name: "Fee quote" })).toContainText(
      "Collect from customer",
    );
    await tracker.click(main(page).getByRole("button", { name: /^Review and confirm/ }));
    await tracker.click(main(page).getByRole("button", { name: "Continue to TPIN" }));
    const tpinTransfer = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tracker.fill(tpinTransfer.getByLabel("TPIN", { exact: true }), tpin);
    await tracker.click(tpinTransfer.getByRole("button", { name: "Confirm", exact: true }));
    await expect(page.getByRole("dialog", { name: "Transfer successful" })).toBeVisible(
      outcomeTimeout,
    );
    results["1_dmt_verify_and_send"] = await tracker.stop(t0);
  }

  // (2) AePS cash withdrawal
  {
    await goHome(page);
    const t0 = await tracker.start();
    await tracker.click(main(page).getByRole("button", { name: /^aeps$/i }));
    await expect(page).toHaveURL(/\/aeps$/);
    const content = main(page);
    await tracker.click(content.getByRole("tab", { name: "Cash withdrawal", exact: true }));
    await tracker.fill(content.getByLabel("Aadhaar number"), fictionalAadhaar());
    await tracker.fill(content.getByLabel("Customer mobile number"), "9999000009");
    await tracker.fill(content.getByRole("combobox", { name: "Bank" }), "Acorn");
    await tracker.click(content.getByRole("option", { name: "Acorn Bank" }));
    await tracker.fill(content.getByLabel("Amount (₹)"), "500");
    await tracker.check(content.getByRole("checkbox", { name: /customer has consented/ }));
    await tracker.click(content.getByRole("button", { name: "Next", exact: true }));
    await expect(content.getByRole("heading", { name: "Fingerprint" })).toBeVisible();
    await tracker.click(content.getByRole("button", { name: "Detect device", exact: true }));
    await tracker.click(content.getByRole("button", { name: "Capture", exact: true }));
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tracker.fill(tpinDialog.getByLabel("TPIN", { exact: true }), tpin);
    await tracker.click(tpinDialog.getByRole("button", { name: "Confirm", exact: true }));
    await expect(page.getByRole("dialog", { name: "Cash withdrawal successful" })).toBeVisible(
      outcomeTimeout,
    );
    results["2_aeps_cash_withdrawal"] = await tracker.stop(t0);
  }

  // (3) BBPS bill payment
  {
    await goHome(page);
    const t0 = await tracker.start();
    await tracker.click(main(page).getByRole("button", { name: /^Bill payments$/ }));
    await expect(page).toHaveURL(/\/bbps$/);
    await tracker.click(main(page).getByRole("button", { name: "Electricity" }));
    await tracker.fill(main(page).getByRole("combobox", { name: "Search billers" }), "Cedar Power");
    await tracker.click(main(page).getByRole("option", { name: /^Cedar Power / }));
    await tracker.fill(main(page).getByRole("textbox", { name: "Account number" }), "1234567890");
    await tracker.click(main(page).getByRole("button", { name: /^Fetch bill$/ }));
    await expect(main(page).getByRole("heading", { name: "Bill details" })).toBeVisible();
    await tracker.click(main(page).getByRole("button", { name: "Review payment" }));
    await tracker.click(main(page).getByRole("button", { name: "Pay bill" }));
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tracker.fill(tpinDialog.getByLabel("TPIN", { exact: true }), tpin);
    await tracker.click(tpinDialog.getByRole("button", { name: "Confirm", exact: true }));
    await expect(page.getByRole("dialog", { name: "Bill payment successful" })).toBeVisible(
      outcomeTimeout,
    );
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
    await expect(main(page).getByRole("heading", { name: "Recharge", exact: true })).toBeVisible();
    await tracker.fill(main(page).getByRole("textbox", { name: "Mobile number" }), "9876543210");
    await expect(main(page).getByRole("combobox", { name: "Operator" })).toHaveValue("EXAMPLE");
    await expect(main(page).getByRole("combobox", { name: "Circle" })).toHaveValue("KA");
    await tracker.click(main(page).getByRole("button", { name: "Next" }));
    await tracker.fill(main(page).getByRole("textbox", { name: "Amount (₹)" }), "199.00");
    await tracker.click(main(page).getByRole("button", { name: "Next" }));
    await tracker.click(main(page).getByRole("button", { name: "Pay ₹199.00", exact: true }));
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tracker.fill(tpinDialog.getByLabel("TPIN", { exact: true }), tpin);
    const [res] = await Promise.all([
      page.waitForResponse(
        (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/transactions",
      ),
      tracker.click(tpinDialog.getByRole("button", { name: "Confirm", exact: true })),
    ]);
    rechargeId = ((await res.json()) as { id: string }).id;
    await expect(page.getByRole("dialog", { name: "Recharge successful" })).toBeVisible(
      outcomeTimeout,
    );
    results["4_recharge"] = await tracker.stop(t0);
  }

  // (5) Find yesterday's transaction in Reports and open its invoice
  // Advance browser clock by 1 day so the transaction created in (4) falls in IST "Yesterday".
  {
    const realNow = Date.now();
    await goHome(page);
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
    await expect(page.getByRole("dialog", { name: "Receipt" })).toContainText(rechargeId);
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
    await main(page).getByRole("textbox", { name: "Customer mobile number" }).fill(dmtSenderMobile);
    await main(page).getByRole("button", { name: "Look up" }).click();
    await expect(main(page).getByRole("region", { name: "Sender details" })).toContainText(
      "Asha Verma",
    );
    await main(page).getByRole("button", { name: "Next" }).click();
    await main(page).getByRole("radio", { name: "RAVI FICTIONAL" }).check();
    await main(page).getByRole("button", { name: "Next" }).click();
    const transfer = main(page).getByRole("region", { name: "Amount" });
    await transfer.getByRole("textbox", { name: "Amount (₹)" }).fill("100.11");
    await expect(transfer.getByRole("region", { name: "Fee quote" })).toContainText(
      "Collect from customer",
    );
    await main(page)
      .getByRole("button", { name: /^Review and confirm/ })
      .click();
    await main(page).getByRole("button", { name: "Continue to TPIN" }).click();
    const tpinDialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpinDialog.getByLabel("TPIN", { exact: true }).fill(tpin);
    await tpinDialog.getByRole("button", { name: "Confirm", exact: true }).click();
    const pending = page.getByRole("dialog", { name: "Transfer pending" });
    await expect(pending).toBeVisible();

    const t0 = await tracker.start();
    await tracker.click(pending.getByRole("button", { name: "Close", exact: true }));
    await expect(pending).toBeHidden();
    await page.waitForTimeout(4500);
    await tracker.click(main(page).getByRole("button", { name: /^(Check status|View result)$/ }));
    await expect(page.getByRole("dialog", { name: "Transfer successful" })).toBeVisible(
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
