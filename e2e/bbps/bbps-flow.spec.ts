import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";

type Secrets = Awaited<ReturnType<typeof localSecrets>>;
const test = base.extend<{}, { credentials: Secrets }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const account = "1234567890";
const outcomeTimeout = { timeout: 30_000 };
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string | RegExp) => main(page).getByRole("button", { name });
const result = (page: Page, name: string) => page.getByRole("dialog", { name });
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function credential(secrets: Secrets, name: string) {
  const value = secrets[name];
  if (!value) throw new Error(`Missing fixture setting ${name}`);
  return value;
}

test.beforeAll(async () => resetFixtures());

test.beforeEach(async ({ page, credentials }) => {
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "TEST_FIXTURE_PASSWORD"));
  const question = page.getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await button(page, "Sign in").click();
  await button(page, "Use sign-in PIN").click();
  await expect(main(page).getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await page.getByLabel(/^Sign-in PIN\b/).fill(credential(credentials, "TEST_FIXTURE_PIN"));
  await main(page).getByRole("button", { name: "Verify", exact: true }).click();
  await expect(
    main(page).getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
  await button(page, /^Bill payments$/).click();
  await expect(page).toHaveURL(/\/bbps$/);
});

async function choose(page: Page, category: string, biller: string) {
  await button(page, category).click();
  await main(page).getByRole("combobox", { name: "Search billers" }).fill(biller);
  await main(page)
    .getByRole("option", { name: new RegExp(`^${biller} `) })
    .click();
  await main(page).getByRole("textbox", { name: "Account number" }).fill(account);
}

async function submit(page: Page, credentials: Secrets, amount: number) {
  await button(page, "Review payment").click();
  const review = main(page).getByRole("region", { name: "Confirm" });
  await expect(main(page).getByText(`Account number · •••• ${account.slice(-4)}`)).toBeVisible();
  await expect(review).toContainText(money.format(amount / 100));
  await button(page, "Pay bill").click();
  const tpin = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await tpin.getByLabel("TPIN", { exact: true }).fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
    ),
    tpin.getByRole("button", { name: "Confirm", exact: true }).click(),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; state: string; partnerRef: string | null };
}

test("fetches and pays an exact bill, then opens the receipt and history", async ({
  page,
  credentials,
}) => {
  await choose(page, "Electricity", "Cedar Power");
  await button(page, /^Fetch bill$/).click();
  await expect(main(page).getByRole("heading", { name: "Bill details" })).toBeVisible();
  // Exact bills are paid at the fetched amount: shown in Bill details, no amount input.
  await expect(main(page).getByText("₹486.00").first()).toBeVisible();
  await expect(main(page).getByRole("textbox", { name: "Amount (₹)" })).toHaveCount(0);
  const outcome = await submit(page, credentials, 48_600);
  expect(outcome.state).toBe("success");
  const success = result(page, "Bill payment successful");
  await expect(success.getByText(outcome.partnerRef!, { exact: true })).toBeVisible();
  await success.getByRole("button", { name: "View receipt" }).click();
  const invoice = page.getByRole("dialog", { name: "Receipt" });
  const receipt = invoice.getByRole("article", { name: "Bill payment receipt" });
  await expect(receipt).toContainText("Cedar Power");
  await expect(receipt).toContainText("1234567890");
  await expect(receipt).toContainText(outcome.partnerRef!);
  await expect(receipt).toContainText(outcome.id);
  await expect(invoice.getByRole("button", { name: "Print", exact: true })).toBeVisible();
  await expect(invoice.getByRole("button", { name: "Share on WhatsApp" })).toBeVisible();
  await invoice.getByRole("button", { name: "Close" }).click();
  await success.getByRole("button", { name: "Close" }).click();
  await expect(main(page).getByRole("heading", { name: "Confirm" })).toBeVisible();
  await main(page).getByRole("tab", { name: "Today" }).click();
  await expect(page).toHaveURL(/\/bbps\?tab=today$/);
  const today = main(page).getByRole("tabpanel", { name: "Today" });
  const row = today.getByRole("row").filter({ has: page.locator(`[title="${outcome.id}"]`) });
  await expect(row).toContainText("Successful");
  await expect(row).toContainText(account);
  await row.getByRole("button", { name: "Invoice" }).click();
  await expect(receipt).toContainText(outcome.partnerRef!);

  await page.goto("/bbps/history");
  await expect(page).toHaveURL(/\/bbps\?tab=today$/);
  await expect(main(page).getByRole("tab", { name: "Today" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("pays a quick-pay biller without fetching", async ({ page, credentials }) => {
  await choose(page, "Broadband", "Spruce Fibre");
  await expect(button(page, /^Fetch bill$/)).toHaveCount(0);
  await main(page).getByRole("textbox", { name: "Amount (₹)" }).fill("35.00");
  expect((await submit(page, credentials, 3500)).state).toBe("success");
  const success = result(page, "Bill payment successful");
  await expect(success).toBeVisible();
  await success.getByRole("button", { name: "New transaction" }).click();
  await expect(main(page).getByRole("heading", { name: "Category" })).toBeVisible();
});

test("rejects an amount above the partial-payment bounds in the UI and API", async ({
  page,
  credentials,
}) => {
  await choose(page, "Electricity", "Harbour Electric");
  await main(page).getByRole("textbox", { name: "Division code" }).fill("DIV123");
  const [fetched] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/bbps/bills/fetch",
    ),
    button(page, /^Fetch bill$/).click(),
  ]);
  expect(fetched.ok()).toBe(true);
  const bill = (await fetched.json()) as { fetchRef: string; maxAmount: number };
  const excessive = bill.maxAmount + 100;
  await main(page)
    .getByRole("textbox", { name: "Amount (₹)" })
    .fill((excessive / 100).toFixed(2));
  await button(page, "Review payment").click();
  await expect(main(page).getByRole("textbox", { name: "Amount (₹)" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(main(page).getByRole("heading", { name: "Details", exact: true })).toBeVisible();
  await expect(
    main(page).locator("#bbps-amount-helper-text", { hasText: /Enter an amount from/ }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const result = await page.evaluate(
    async ({ endpoint, amount, fetchRef, tpin, accountNumber }) => {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "portal",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          service: "bbps",
          amount,
          tpin,
          details: {
            billerId: "harbour-electric",
            params: { accountNumber, division: "DIV123" },
            fetchRef,
          },
        }),
      });
      return { status: response.status, code: (await response.json()).code };
    },
    {
      endpoint: new URL("/v1/transactions", fetched.url()).href,
      amount: excessive,
      fetchRef: bill.fetchRef,
      tpin: credential(credentials, "TEST_FIXTURE_TPIN"),
      accountNumber: account,
    },
  );
  expect(result).toEqual({ status: 422, code: "AMOUNT_NOT_ALLOWED" });
});

test("updates a pending quick payment to failure", async ({ page, credentials }) => {
  await choose(page, "Broadband", "Spruce Fibre");
  await main(page).getByRole("textbox", { name: "Amount (₹)" }).fill("35.12");
  expect((await submit(page, credentials, 3512)).state).toBe("pending");
  await expect(result(page, "Bill payment pending")).toBeVisible();
  const failed = result(page, "Bill payment failed");
  await expect(failed.getByText("The biller declined the payment.")).toBeVisible(outcomeTimeout);
  await expect(failed.getByRole("button", { name: "View receipt" })).toHaveCount(0);
});
