import { expect, test as base, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "../support/a11y";
import { apiUrl, fixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { agentId, credential, signInAgent, simPost, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");

async function assertTheme(page: Page) {
  const dark = test.info().project.name.endsWith("-dark");
  if (dark) {
    await expect(page.locator("html")).toHaveAttribute("data-rd-dark", "");
  } else {
    await expect(page.locator("html")).not.toHaveAttribute("data-rd-dark", "");
  }
}

const standardServices = [
  ["recharge", "/recharge", /Recharge/i],
  ["bbps", "/bbps", /Bill payments/i],
  ["dmt", "/dmt", /Money transfer/i],
  ["aeps", "/aeps", /AePS/i],
  ["settlement", "/settlement", /Settlement/i],
  ["credit", "/credit", /Load wallet/i],
  ["upi", "/upi", /UPI/i],
  ["pg", "/pg", /Card payments/i],
  ["insurance", "/insurance", /Insurance/i],
  ["cms", "/cms", /Cash collection/i],
] as const;

for (const [name, path, heading] of standardServices) {
  test(`${name} first form step`, async ({ page, credentials }) => {
    await signInAgent(page, credentials, fixtures.ready);
    await page.goto(path);
    // On AePS the daily sign-in dialog opens by itself and hides the page from the role tree,
    // so wait for the settled page: either the dialog or the "authenticated" mark.
    if (name === "aeps")
      await expect(
        page.getByTestId("aeps-auth-dialog").or(page.getByTestId("aeps-authenticated")),
      ).toBeVisible();
    await expect(
      main(page)
        .getByRole("heading", { name: heading, includeHidden: name === "aeps" })
        .first(),
    ).toBeVisible();
    // The circle list loads after the heading; its field is disabled, and exempt from contrast, until then.
    if (name === "recharge") await expect(page.getByTestId("recharge-circle-select")).toBeEnabled();
    await assertTheme(page);
    await expectNoA11yViolations(page);
  });
}

test("network service first form step (distributor)", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.distributor);
  await page.goto("/network");
  await expect(main(page).getByRole("heading", { name: "Network transfers" })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("recharge TPIN dialog and result dialog", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await simPost("/_sim/wallets", { agentId: await agentId(page, apiUrl()), balance: 1_000_000 });

  await page.goto("/recharge");
  // Prepaid is plan-only; postpaid takes a typed amount.
  await main(page).getByTestId("recharge-kind-tabs-tab-postpaid").click();
  await main(page).getByTestId("recharge-number-input").fill("9876543210");
  await expect(main(page).getByTestId("recharge-operator-select")).toHaveValue("EXAMPLE");
  await main(page).getByTestId("recharge-stepper-next").click();
  await main(page).getByTestId("recharge-amount-input").fill("150");
  await main(page).getByTestId("recharge-stepper-next").click();
  await expect(main(page).getByTestId("recharge-breakdown")).toBeVisible();
  await main(page).getByTestId("recharge-stepper-submit").click();

  const tpin = page.getByTestId("recharge-tpin");
  await expect(tpin).toBeVisible();
  await expectNoA11yViolations(page);

  await tpin.getByLabel("TPIN", { exact: true }).fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await tpin.getByTestId("recharge-tpin-confirm").click();
  const resultDialog = page.getByRole("dialog").filter({ has: page.getByRole("status") });
  await expect(resultDialog).toBeVisible({ timeout: 30_000 });
  await expectNoA11yViolations(page);
});

test("pg TPIN review step", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await page.goto("/pg?tab=later");
  const panel = page.getByTestId("pg-collect-panel");
  await panel.getByTestId("pg-collect-mobile").fill("9876543210");
  await panel.getByTestId("pg-collect-bin").fill("400000");
  await panel.getByTestId("pg-collect-biller").click();
  await page.getByTestId("pg-collect-biller-other").click();
  await panel.getByTestId("pg-collect-last-four").fill("1234");
  await panel.getByTestId("pg-collect-category").click();
  await page.getByTestId("pg-collect-category-travel").click();
  await panel.getByTestId("pg-collect-amount").fill("1000");
  await panel.getByTestId("pg-collect-review").click();
  await expect(panel.getByTestId("pg-collect-quote")).toBeVisible({ timeout: 20_000 });
  await panel.getByTestId("pg-collect-checkout").click();
  await expect(page.getByTestId("pg-collect-tpin-input")).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("insurance TPIN review step", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await page.goto("/insurance");
  await main(page).getByLabel("Policy number").fill(`${Date.now()}00`);
  await main(page).getByLabel("Policyholder email").fill("holder@example.com");
  await main(page).getByLabel("Policyholder date of birth").fill("1985-04-12");
  await main(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(main(page).getByText("Simulated LIC customer")).toBeVisible({ timeout: 20_000 });
  await main(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(main(page).getByLabel("TPIN", { exact: true })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});

test("cms TPIN review step", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  await page.goto("/cms");
  await main(page).getByRole("combobox", { name: "Biller" }).click();
  await page.getByRole("option", { name: "Example Finance", exact: true }).click();
  await main(page).getByLabel("Loan reference").fill("CMS123456");
  await main(page).getByLabel("Registered mobile").fill("9876543210");
  await main(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(main(page).getByText("Simulated CMS customer")).toBeVisible({ timeout: 20_000 });
  await main(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(main(page).getByLabel("TPIN", { exact: true })).toBeVisible();
  await assertTheme(page);
  await expectNoA11yViolations(page);
});
