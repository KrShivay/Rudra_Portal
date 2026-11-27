import { expect, test as base, type Page } from "@playwright/test";
import { baseUrl, fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";

type Secrets = Awaited<ReturnType<typeof localSecrets>>;
const test = base.extend<{}, { credentials: Secrets }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const outcomeTimeout = { timeout: 30_000 };
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const main = (page: Page) => page.getByRole("main");
const mainButton = (page: Page, name: string | RegExp) =>
  main(page).getByRole("button", { name, exact: typeof name === "string" });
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

async function readBalance(page: Page) {
  const chip = balanceChip(page);
  await expect(chip).toBeVisible();
  const label = await chip.getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error(`Unexpected wallet balance label ${label}`);
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}
const expectBalance = (page: Page, paise: number) =>
  expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(paise)}`,
    outcomeTimeout,
  );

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

async function captureFingerprint(page: Page) {
  await mainButton(page, "Detect device").click();
  await mainButton(page, "Capture").click();
}

type Outcome = {
  id: string;
  amount: number;
  state: string;
  partnerRef: string | null;
};
const outcomes: Outcome[] = [];
async function transact(page: Page, kind: string, amount?: string) {
  if (outcomes.length) {
    await page.getByRole("dialog").getByRole("button", { name: "New transaction" }).click();
  }

  const content = main(page);
  const service = content.getByRole("tab", { name: kind, exact: true });
  await service.click();
  await expect(service).toHaveAttribute("aria-selected", "true");
  const bank = content.getByRole("combobox", { name: "Bank" });
  await expect(bank).toHaveValue("");
  await bank.fill("Acorn");
  await content.getByRole("option", { name: "Acorn Bank" }).click();
  await expect(bank).toHaveValue("Acorn Bank");
  await content.getByLabel("Customer mobile number").fill(mobile);
  await content.getByLabel("Aadhaar number").fill(aadhaar);
  if (amount) await content.getByLabel("Amount (₹)").fill(amount);
  await content.getByRole("checkbox", { name: /customer has consented/ }).check();
  await mainButton(page, "Next").click();
  await expect(content.getByRole("heading", { name: "Fingerprint" })).toBeVisible();
  await expect(content.getByLabel("Aadhaar number")).toHaveCount(0);
  await captureFingerprint(page);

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
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
});

test.afterAll(async () => page?.close());

test("opens AePS behind the daily agent authentication gate", async () => {
  await mainButton(page, /^aeps$/i).click();
  await expect(page).toHaveURL(/\/aeps$/);
  await expect(main(page).getByRole("heading", { name: "Authenticate for today" })).toBeVisible();
  await expect(main(page).getByRole("tab")).toHaveCount(0);
  await main(page)
    .getByRole("checkbox", { name: /my fingerprint/ })
    .check();
  await captureFingerprint(page);
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/v1/aeps/authenticate",
    ),
    mainButton(page, "Authenticate").click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(main(page).getByText("Authenticated until 11:59 pm IST")).toBeVisible();
});

test("shows the customer's bank balance", async () => {
  const outcome = await transact(page, "Balance enquiry");
  expect(outcome.amount).toBe(0);
  await expect(
    result(page, "Balance enquiry successful").getByText(/Customer's bank balance: ₹[\d,.]+/),
  ).toBeVisible(outcomeTimeout);
});

test("shows the customer's mini statement rows", async () => {
  const outcome = await transact(page, "Mini statement");
  expect(outcome.amount).toBe(0);
  const statement = result(page, "Mini statement successful").getByRole("table", {
    name: "Mini statement",
  });
  await expect(statement.getByRole("row", { name: /ATM withdrawal.*Debit/ })).toBeVisible(
    outcomeTimeout,
  );
  await expect(statement.getByRole("row", { name: /Bank deposit.*Credit/ })).toBeVisible();
});

test("credits ₹500 for a withdrawal and shows the receipt", async () => {
  const opening = await readBalance(page);
  const outcome = await transact(page, "Cash withdrawal", "500");
  expect(outcome.state).toBe("success");
  expect(outcome.partnerRef).toBeTruthy();
  const dialog = result(page, "Cash withdrawal successful");
  await expect(dialog.getByText("Pay ₹500.00 cash to the customer.")).toBeVisible();
  await expectBalance(page, opening + 50_000);
  await dialog.getByRole("button", { name: "View receipt" }).click();
  const receipt = result(page, "Receipt").getByRole("article", {
    name: "AePS cash withdrawal receipt",
  });
  await expect(receipt).toContainText(mobile);
  await expect(receipt).toContainText(`XXXX XXXX ${aadhaar.slice(-4)}`);
  await expect(receipt).not.toContainText(aadhaar);
  await expect(receipt).toContainText("RRN");
  await expect(receipt).toContainText(outcome.partnerRef!);
  await expect(receipt).toContainText(outcome.id);
  await page
    .getByRole("dialog", { name: "Receipt" })
    .getByRole("button", { name: "Close" })
    .click();
});

test("completes an Aadhaar Pay transaction", async () => {
  const opening = await readBalance(page);
  const outcome = await transact(page, "Aadhaar Pay", "250");
  expect(outcome.state).toBe("success");
  await expect(result(page, "Aadhaar Pay successful")).toBeVisible();
  await expectBalance(page, opening + 25_000);
});

test("moves a withdrawal with the .12 trigger from pending to failed", async () => {
  const opening = await readBalance(page);
  const outcome = await transact(page, "Cash withdrawal", "500.12");
  expect(outcome.state).toBe("pending");
  await expect(result(page, "Cash withdrawal pending")).toBeVisible();
  await expect(result(page, "Cash withdrawal failed")).toBeVisible(outcomeTimeout);
  await expect(
    result(page, "Cash withdrawal failed").getByText("The bank declined the transaction."),
  ).toBeVisible();
  await expectBalance(page, opening);
});

test("lists today's transactions and opens an invoice from the report", async () => {
  await result(page, "Cash withdrawal failed").getByRole("button", { name: "Close" }).click();
  const today = main(page).getByRole("tab", { name: "Today", exact: true });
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
  const report = main(page).getByRole("table", { name: "Report" });
  for (const [index, outcome] of outcomes.entries()) {
    const failed = index === outcomes.length - 1;
    expect(items).toContainEqual(
      expect.objectContaining({
        id: outcome.id,
        service: "aeps",
        state: failed ? "failed" : "success",
      }),
    );
    await expect(
      report.getByRole("row").filter({
        has: page.getByTitle(outcome.id, { exact: true }),
      }),
    ).toContainText(failed ? "Failed" : "Successful");
  }

  const withdrawal = outcomes.find(({ amount }) => amount === 50_000)!;
  await report
    .getByRole("row")
    .filter({
      has: page.getByTitle(withdrawal.id, { exact: true }),
    })
    .getByRole("button", { name: "Invoice" })
    .click();
  const invoice = result(page, "Receipt");
  await expect(
    invoice.getByRole("article", { name: "AePS cash withdrawal receipt" }),
  ).toContainText(mobile);
  await invoice.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(main(page).getByRole("tab", { name: "Today", selected: true })).toBeVisible();
  await page.goto("/aeps/history");
  await expect(page).toHaveURL(/\/aeps\?tab=today$/);
});
