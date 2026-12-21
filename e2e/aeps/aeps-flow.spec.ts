import { expect, test as base, type Page } from "@playwright/test";
import { apiUrl, baseUrl, fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { agentId, simPost } from "../support/session";
import { expectBalance, money, readBalance } from "../support/wallet";

type Secrets = Awaited<ReturnType<typeof localSecrets>>;
const test = base.extend<{}, { credentials: Secrets }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const outcomeTimeout = { timeout: 30_000 };
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const main = (page: Page) => page.getByRole("main");
const result = (page: Page, name: string) => page.getByRole("dialog", { name });
const mobile = "9999000009";
const pidData = [
  "<PidData>",
  '<Resp errCode="0" qScore="80"/>',
  '<DeviceInfo dpId="fictional-provider" rdsId="fictional-rd" mi="fictional-model" dc="fictional-device"/>',
  "<Data>fictional-pid-data</Data>",
  "</PidData>",
].join("");

// Same table-driven Verhoeff check as the Core contract requires.
const d = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const p = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
function verhoeffValid(digits: string) {
  let c = 0;
  [...digits].reverse().forEach((ch, i) => (c = d[c]![p[i % 8]![Number(ch)]!]!));
  return c === 0;
}
function fictionalAadhaar() {
  const base = "23456789012";
  for (let check = 0; check < 10; check++) if (verhoeffValid(base + check)) return base + check;
  throw new Error("No Verhoeff check digit found");
}

function credential(secrets: Secrets, name: string) {
  const value = secrets[name];
  if (!value) throw new Error(`Missing fixture setting ${name}`);
  return value;
}

async function mockRdService(page: Page) {
  await page.route(/^http:\/\/127\.0\.0\.1:111\d{2}\//, async (route) => {
    const request = route.request();
    if (new URL(request.url()).port !== "11100") return route.abort();
    const headers = {
      "Access-Control-Allow-Origin": new URL(baseUrl()).origin,
      "Access-Control-Allow-Methods": "RDSERVICE, CAPTURE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Private-Network": "true",
    };
    switch (request.method()) {
      case "OPTIONS":
        return route.fulfill({ status: 204, headers });
      case "RDSERVICE":
        return route.fulfill({
          contentType: "application/xml",
          headers,
          body: '<RDService status="READY" info="Fictional Morpho fingerprint scanner"/>',
        });
      case "CAPTURE":
        return route.fulfill({ contentType: "application/xml", headers, body: pidData });
      default:
        return route.abort();
    }
  });
}

async function captureFingerprint(scope: ReturnType<Page["getByTestId"]>, id: string) {
  await scope.getByTestId(`${id}-detect`).click();
  await scope.getByTestId(`${id}-capture`).click();
}

type Outcome = {
  id: string;
  amount: number;
  state: string;
  partnerRef: string | null;
};
const outcomes: Outcome[] = [];
async function transact(
  page: Page,
  kind: "balance" | "mini_statement" | "withdrawal" | "aadhaar_pay",
  amount?: string,
) {
  if (outcomes.length) {
    await page.getByTestId("payment-receipt").getByTestId("payment-receipt-new").click();
  }

  const content = main(page);
  const service = content.getByTestId(`aeps-navigation-tab-${kind}`);
  await service.click();
  await expect(service).toHaveAttribute("aria-selected", "true");
  const bank = content.getByTestId("aeps-customer-bank");
  await expect(bank).toHaveValue("");
  await bank.fill("Acorn");
  await content.getByRole("option", { name: "Acorn Bank" }).click();
  await expect(bank).toHaveValue("Acorn Bank");
  await content.getByTestId("aeps-customer-mobile").fill(mobile);
  await content.getByTestId("aeps-customer-aadhaar").fill(aadhaar);
  if (amount) await content.getByTestId("aeps-customer-amount").fill(amount);
  await content.getByTestId("aeps-customer-consent").check();
  await content.getByTestId("aeps-transaction-form-next").click();
  await expect(content.getByTestId("aeps-transaction-form-heading")).toHaveText("Fingerprint");
  await expect(content.getByTestId("aeps-customer-aadhaar")).toHaveCount(0);
  await captureFingerprint(content, "aeps-customer-proof-fingerprint");

  const tpin = page.getByTestId("aeps-transaction-tpin");
  await tpin
    .getByTestId("aeps-transaction-tpin-input")
    .fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/transactions",
    ),
    tpin.getByTestId("aeps-transaction-tpin-confirm").click(),
  ]);
  expect(response.status()).toBe(201);
  const outcome = (await response.json()) as Outcome;
  outcomes.push(outcome);
  return outcome;
}

test.describe.configure({ mode: "serial" });

let page: Page;
let credentials: Secrets;
const aadhaar = fictionalAadhaar();

test.beforeAll(async ({ browser, credentials: secrets }) => {
  credentials = secrets;
  outcomes.length = 0;
  await resetFixtures();
  page = await browser.newPage({
    baseURL: baseUrl(),
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  await mockRdService(page);
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "TEST_FIXTURE_PASSWORD"));
  const question = page.getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await button(page, "Sign in").click();
  await button(page, "Use sign-in PIN").click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await page.getByLabel(/^Sign-in PIN\b/).fill(credential(credentials, "TEST_FIXTURE_PIN"));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(
    page.getByTestId("home-header").getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
});

test.afterAll(async () => page?.close());

test("opens AePS behind the daily agent authentication gate", async () => {
  await main(page).getByTestId("home-service-aeps").click();
  await expect(page).toHaveURL(/\/aeps$/);
  const dialog = page.getByTestId("aeps-auth-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("aeps-auth-consent").check();
  await captureFingerprint(dialog, "aeps-agent-fingerprint");
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/v1/aeps/authenticate",
    ),
    dialog.getByTestId("aeps-auth-submit").click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(dialog).toBeHidden();
  await expect(main(page).getByTestId("aeps-authenticated")).toContainText(/Authenticated until/);
});

test("shows the customer's bank balance", async () => {
  const outcome = await transact(page, "balance");
  expect(outcome.amount).toBe(0);
  await expect(
    result(page, "Balance enquiry successful").getByText(/Customer's bank balance: ₹[\d,.]+/),
  ).toBeVisible(outcomeTimeout);
});

test("shows the customer's mini statement rows", async () => {
  const outcome = await transact(page, "mini_statement");
  expect(outcome.amount).toBe(0);
  const statement = result(page, "Mini statement successful").getByTestId(
    "aeps-mini-statement-list",
  );
  await expect(statement.getByRole("row", { name: /ATM withdrawal.*Debit/ })).toBeVisible(
    outcomeTimeout,
  );
  await expect(statement.getByRole("row", { name: /Bank deposit.*Credit/ })).toBeVisible();
});

test("credits ₹500 for a withdrawal and shows the receipt", async () => {
  const opening = await readBalance(page);
  const outcome = await transact(page, "withdrawal", "500");
  expect(outcome.state).toBe("success");
  expect(outcome.partnerRef).toBeTruthy();
  const dialog = result(page, "Cash withdrawal successful");
  await expect(dialog.getByText("Pay ₹500.00 cash to the customer.")).toBeVisible();
  await expectBalance(page, opening + 50_000);
  await dialog.getByTestId("payment-receipt-invoice").click();
  const receipt = page.getByTestId("payment-receipt-dialog").getByTestId("payment-receipt");
  await expect(receipt).toContainText(mobile);
  await expect(receipt).not.toContainText(aadhaar);
  await expect(receipt).toContainText("RRN");
  await expect(receipt).toContainText(outcome.partnerRef!);
  await expect(receipt).toContainText(outcome.id);
  await page.getByTestId("payment-receipt-dialog").getByTestId("payment-receipt-close").click();
});

test("completes an Aadhaar Pay transaction", async () => {
  const opening = await readBalance(page);
  const outcome = await transact(page, "aadhaar_pay", "250");
  expect(outcome.state).toBe("success");
  await expect(result(page, "Aadhaar Pay successful")).toBeVisible();
  await expectBalance(page, opening + 25_000);
});

test("moves a withdrawal from pending to failed", async () => {
  const opening = await readBalance(page);
  await simPost("/_sim/scenarios", {
    agentId: await agentId(page, apiUrl()),
    service: "aeps",
    scenario: "pending_failure",
    pendingMs: 2000,
    remaining: 1,
  });
  const outcome = await transact(page, "withdrawal", "500");
  expect(outcome.state).toBe("pending");
  await expect(result(page, "Cash withdrawal pending")).toBeVisible();
  await expect(result(page, "Cash withdrawal failed")).toBeVisible(outcomeTimeout);
  await expect(
    result(page, "Cash withdrawal failed").getByText(
      /The (bank|partner bank or operator) declined (the transaction|this request)/,
    ),
  ).toBeVisible();
  await expectBalance(page, opening);
});

test("lists today's transactions and opens an invoice from the report", async () => {
  await result(page, "Cash withdrawal failed").getByTestId("payment-receipt-close").click();
  const today = main(page).getByTestId("aeps-navigation-tab-today");
  const [response] = await Promise.all([
    page.waitForResponse((res) => {
      const url = new URL(res.url());
      return (
        res.request().method() === "GET" &&
        url.pathname === "/v1/reports" &&
        url.searchParams.get("service") === "aeps" &&
        url.searchParams.get("from") === url.searchParams.get("to") &&
        res.ok()
      );
    }),
    today.click(),
  ]);
  await expect(page).toHaveURL(/\/aeps\?tab=today$/);
  const { items } = (await response.json()) as {
    items: { id: string; service: string; state: string }[];
  };
  const report = main(page).getByTestId("aeps-today-list");
  // Reports are success-only (RULES §3): the last (failed) withdrawal is not listed.
  for (const [index, outcome] of outcomes.entries()) {
    const failed = index === outcomes.length - 1;
    const row = report.getByTestId(`aeps-today-row-${outcome.id}`);
    if (failed) {
      expect(items.map(({ id }) => id)).not.toContain(outcome.id);
      await expect(row).toHaveCount(0);
      continue;
    }
    expect(items).toContainEqual(
      expect.objectContaining({ id: outcome.id, service: "aeps", state: "success" }),
    );
    await expect(row).toBeVisible();
  }
  expect(items.every(({ state }) => state === "success")).toBe(true);

  const withdrawal = outcomes.find(({ amount }) => amount === 50_000)!;
  await report
    .getByTestId(`aeps-today-row-${withdrawal.id}`)
    .getByTestId(`aeps-today-invoice-${withdrawal.id}`)
    .click();
  const invoice = page.getByTestId("payment-receipt-dialog");
  await expect(invoice.getByTestId("payment-receipt")).toContainText(mobile);
  await invoice.getByTestId("payment-receipt-close").click();
  await page.reload();
  await expect(today).toBeVisible();
  await expect(today).toHaveAttribute("aria-selected", "true");
  await page.goto("/aeps/history");
  await expect(page).toHaveURL(/\/aeps\?tab=today$/);
});
