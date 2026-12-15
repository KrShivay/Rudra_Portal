import { randomInt, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { adminApiOrigin, adminOrigin, localSecrets } from "../support/local-deploy";
import { primaryNavigation } from "../support/navigation";

type Credentials = Awaited<ReturnType<typeof localSecrets>>;
type Request = { id: string; createdAt: string; utrLast4: string | null };
type StaffRole = "manager" | "officer" | "admin";
type StaffCookies = Awaited<ReturnType<BrowserContext["cookies"]>>;

const test = base.extend<
  { credentials: Credentials; staffPage: (role: StaffRole) => Promise<Page>; slipPath: string },
  { staffCookies: Map<StaffRole, StaffCookies> }
>({
  credentials: async ({}, use) => {
    await use(await localSecrets("fixtures.env.enc"));
  },
  staffCookies: [async ({}, use) => use(new Map()), { scope: "worker" }],
  staffPage: async ({ browser, credentials, staffCookies }, use) => {
    const context = await browser.newContext({
      baseURL: adminOrigin(),
      viewport: { width: 1440, height: 900 },
    });
    try {
      await use(async (role) => {
        const page = await context.newPage();
        const cached = staffCookies.get(role);
        if (cached?.length) {
          await context.addCookies(cached);
          const session = await context.request.get(new URL("/v1/me", adminApiOrigin()).href);
          if (session.ok()) {
            await page.goto("/");
            await expect(staffHome(page, role)).toBeVisible();
            return page;
          }
          if (session.status() !== 401)
            throw new Error(`Staff session check failed (${session.status()})`);
          await context.clearCookies();
        }
        await signInStaff(page, credentials, role);
        staffCookies.set(role, await context.cookies(adminApiOrigin()));
        return page;
      });
    } finally {
      await context.close();
    }
  },
  slipPath: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), "credit-slip-"));
    const path = join(directory, "deposit-slip.png");
    // A generated 1×1 RGB PNG that exercises actual image decoding.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMwqToKAAJZAXQwi3E6AAAAAElFTkSuQmCC",
      "base64",
    );
    try {
      await writeFile(path, png);
      await use(path);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});

test.beforeAll(async () => {
  // Resetting staff fixtures invalidates existing sessions.
  await resetFixtures();
});

const bank = "Fictional Bank";
const cooperative = "Fictional Cooperative Bank";
const transferAmount = "1234.00";
const transferPaise = 123_400;
const cashAmount = "678.90";
const cashBranch = "Fictional Central Branch";
const decisionTimeout = { timeout: 30_000 };
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => inr.format(paise / 100);
const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);
const main = (page: Page) => page.getByRole("main");
const submitted = (page: Page) => page.getByRole("dialog", { name: "Request submitted" });
const agentInvoice = (page: Page) => page.getByRole("dialog", { name: "Credit request slip" });
const staffDetail = (page: Page) => page.getByRole("region", { name: "Credit request details" });
const decisionButtons = (page: Page) =>
  staffDetail(page).getByRole("button", { name: /^(Approve|Reject)$/ });
const staffRows = (page: Page) =>
  page.getByRole("table", { name: "Credit requests" }).getByRole("row");
const staffTransferRow = (page: Page, utr: string) => staffRows(page).filter({ hasText: utr });

function credential(credentials: Credentials, name: string) {
  const value = credentials[name];
  if (!value) throw new Error(`Missing fixture setting ${name}`);
  return value;
}

async function signInAgent(page: Page, credentials: Credentials) {
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "TEST_FIXTURE_PASSWORD"));
  const question = page.getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
  await page.getByLabel(/^Sign-in PIN\b/).fill(credential(credentials, "TEST_FIXTURE_PIN"));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
}

const staffHome = (page: Page, role: StaffRole) =>
  page.getByRole("heading", { name: role === "admin" ? "Users" : "Credit requests" });

async function signInStaff(page: Page, credentials: Credentials, role: StaffRole) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${role}@backoffice.example`);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(staffHome(page, role)).toBeVisible();
}

async function openAccountSheet(page: Page) {
  await page
    .getByRole("navigation", { name: "Bottom navigation" })
    .getByRole("button", { name: "Account", exact: true })
    .click();
  return page.getByRole("dialog", { name: "Account", exact: true });
}

async function readBalance(page: Page) {
  const chip = balanceChip(page);
  await expect(chip).toBeVisible();
  const label = await chip.getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error(`Unexpected wallet balance label ${label}`);
  return Number(match[1].replaceAll(",", "")) * 100 + Number(match[2]);
}

function uniqueUtr() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join("");
}

async function openLoadWallet(page: Page) {
  await main(page)
    .getByRole("link", { name: /^(Load wallet|Add money)$/ })
    .click();
  await expect(main(page).getByRole("heading", { name: "Load wallet", exact: true })).toBeVisible();
}

type Deposit = { utr: string; slipPath?: string } | { branch: string };

async function fillDeposit(page: Page, deposit: Deposit) {
  const isTransfer = "utr" in deposit;
  const content = main(page);
  await content.getByRole("radio", { name: isTransfer ? bank : cooperative, exact: true }).check();
  await content.getByRole("button", { name: "Next", exact: true }).click();
  await content.getByRole("radio", { name: isTransfer ? "NEFT" : "Cash deposit" }).check();
  await content.getByLabel("Amount (₹)").fill(isTransfer ? transferAmount : cashAmount);
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  await content.getByLabel("Deposit date (IST)").fill(today);
  const utrField = content.getByLabel("UTR / reference");
  if (isTransfer) await utrField.fill(deposit.utr);
  else {
    await expect(utrField).toHaveCount(0);
    await content.getByLabel("Branch (optional)").fill(deposit.branch);
  }
  await content.getByRole("button", { name: "Next", exact: true }).click();
  await expect(content.getByRole("heading", { name: "Slip & review" })).toBeVisible();
  if (isTransfer && deposit.slipPath)
    await content.getByLabel("Deposit slip", { exact: true }).setInputFiles(deposit.slipPath);
}

async function submitRequest(page: Page): Promise<Request> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/v1/credit/requests",
    ),
    main(page).getByRole("button", { name: "Submit request" }).click(),
  ]);
  expect(response.status()).toBe(201);
  const request: Request = await response.json();
  await expect(submitted(page).getByText("Request ID", { exact: true })).toBeVisible();
  await expect(submitted(page).getByText(request.id, { exact: true })).toBeVisible();
  return request;
}

async function openHistory(page: Page, request: Request, result = submitted(page)) {
  await result.getByRole("button", { name: "Track this request", exact: true }).click();
  await expect(page).toHaveURL(/\/credit\?tab=today\b/);
  const mobile = test.info().project.name.startsWith("mobile-");
  if (mobile) {
    const item = main(page).getByRole("listitem").filter({ hasText: request.id });
    await item.getByText("Details", { exact: true }).click();
    return item;
  }
  const id = page.locator(`span[title="${request.id}"]`);
  return main(page).getByRole("row").filter({ has: id });
}

async function openStaffRequests(page: Page) {
  await page.getByRole("link", { name: "Credit requests", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Credit requests", exact: true })).toBeVisible();
}

async function openBankAccounts(page: Page) {
  await page.getByRole("button", { name: "Configuration", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Configuration", exact: true })
    .getByRole("link", { name: "Bank accounts", exact: true })
    .click();
}

async function viewSlip(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/v1/credit/slips/view",
    ),
    staffDetail(page).getByRole("button", { name: "View deposit slip" }).click(),
  ]);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toBe("image/png");
  const preview = staffDetail(page).getByRole("img", { name: "Deposit slip" });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveJSProperty("width", 1);
  await expect(preview).toHaveJSProperty("height", 1);
}

async function capture(page: Page, name: string, fullPage = false) {
  const project = test.info().project.name;
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({
    path: join(__dirname, "../visual/__screens__", project, `${name}.png`),
    animations: "disabled",
    fullPage,
  });
}

async function setStaffTheme(page: Page) {
  if (test.info().project.name.endsWith("-dark")) {
    await page.getByRole("button", { name: /^Theme: / }).click();
    await page.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
    await expect(page.getByRole("button", { name: "Theme: Dark", exact: true })).toBeVisible();
  }
}

test(
  "manager approves a transfer and the agent wallet updates live",
  { tag: "@agent-visual" },
  async ({ page, staffPage, credentials, slipPath }) => {
    const network = await page.context().newCDPSession(page);
    const approved = new Set<string>();
    network.on("Network.eventSourceMessageReceived", ({ eventName, data }) => {
      if (eventName !== "credit") return;
      const event = JSON.parse(data);
      if (event.state === "success") approved.add(event.id);
    });
    await network.send("Network.enable");

    await signInAgent(page, credentials);
    const project = test.info().project.name;
    const mobile = project.startsWith("mobile-");
    const account = mobile ? await openAccountSheet(page) : undefined;
    const openingBalance = await readBalance(page);
    await account?.getByRole("button", { name: "Close account" }).click();
    await openLoadWallet(page);
    const utr = uniqueUtr();
    await fillDeposit(page, { utr, slipPath });
    await expect(page.locator("html")).toHaveAttribute("data-rd-theme", project.split("-")[1]);
    await capture(page, "credit-deployed-review", true);
    const request = await submitRequest(page);
    await capture(page, "credit-deployed-pending");

    const staff = await staffPage("manager");
    await setStaffTheme(staff);
    await openStaffRequests(staff);
    const row = staffTransferRow(staff, utr);
    await expect(row.getByRole("cell", { name: "Pending", exact: true })).toBeVisible();
    if (project.startsWith("desktop-")) await capture(staff, "admin-credit-requests");
    await row.getByRole("rowheader").getByRole("button").click();
    await expect(
      staffDetail(staff).getByRole("definition").filter({ hasText: request.id }),
    ).toBeVisible();
    await viewSlip(staff);
    if (project.startsWith("desktop-")) await capture(staff, "admin-credit-detail");
    await staffDetail(staff).getByRole("button", { name: "Approve", exact: true }).click();
    const confirm = staff.getByRole("dialog", { name: /^Credit ₹1,234\.00 to / });
    await confirm.getByRole("button", { name: "Approve", exact: true }).click();

    await Promise.all([
      expect(async () => {
        const outcome = staff.getByRole("alertdialog");
        if (await outcome.isVisible()) {
          await outcome.getByRole("button", { name: "Close" }).click();
        }
        await expect(staffDetail(staff).getByText("Approved", { exact: true })).toBeVisible({
          timeout: 1000,
        });
      }).toPass(decisionTimeout),
      expect.poll(() => approved.has(request.id), decisionTimeout).toBe(true),
      expect(page.getByRole("dialog", { name: "Request approved" })).toBeVisible(decisionTimeout),
      ...(!mobile
        ? [
            expect(balanceChip(page)).toHaveAttribute(
              "aria-label",
              `Balance: ${money(openingBalance + transferPaise)}`,
              decisionTimeout,
            ),
          ]
        : []),
    ]);

    const agentRow = await openHistory(
      page,
      request,
      page.getByRole("dialog", { name: "Request approved" }),
    );
    await expect(agentRow.getByText("Successful", { exact: true })).toBeVisible();
    await capture(page, "credit-deployed-today");
    await agentRow.getByRole("button", { name: "Invoice" }).click();
    await expect(
      agentInvoice(page).getByRole("definition").filter({ hasText: request.id }),
    ).toBeVisible();
    await expect(agentInvoice(page).getByRole("definition").filter({ hasText: utr })).toBeVisible();
    await capture(page, "credit-deployed-invoice");
    await agentInvoice(page).getByRole("button", { name: "Close" }).click();

    if (mobile) {
      const sheet = await openAccountSheet(page);
      await expect(sheet.getByLabel(/^Balance: ₹/)).toHaveAttribute(
        "aria-label",
        `Balance: ${money(openingBalance + transferPaise)}`,
        decisionTimeout,
      );
      await sheet.getByRole("menuitem", { name: "Statement", exact: true }).click();
    } else {
      await primaryNavigation(page).getByRole("link", { name: "Statement", exact: true }).click();
    }
    await expect(main(page).getByRole("heading", { name: "Statement", exact: true })).toBeVisible();
    const statement = main(page).getByRole(project.startsWith("desktop-") ? "table" : "list", {
      name: "Statement entries",
    });
    const entry = statement
      .getByRole(project.startsWith("desktop-") ? "row" : "listitem")
      .filter({ hasText: "Wallet credit request" })
      .first();
    await expect(entry.getByText("Credit +₹1,234.00", { exact: true })).toBeVisible();
    const postedAt = await entry.locator("time").getAttribute("datetime");
    expect(Date.parse(postedAt ?? "")).toBeGreaterThanOrEqual(Date.parse(request.createdAt));
  },
);

test("manager rejects a cash deposit and the agent balance stays the same", async ({
  page,
  staffPage,
  credentials,
}) => {
  await signInAgent(page, credentials);
  const openingBalance = await readBalance(page);
  await openLoadWallet(page);
  await fillDeposit(page, { branch: cashBranch });
  const request = await submitRequest(page);
  expect(request.utrLast4).toBeNull();
  const staff = await staffPage("manager");
  await openStaffRequests(staff);
  await staff.getByLabel("Agent name or mobile").fill(fixtures.ready);
  const [results] = await Promise.all([
    staff.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/v1/credit/requests" && url.searchParams.get("agent") === fixtures.ready
      );
    }),
    staff.getByRole("button", { name: "Search", exact: true }).click(),
  ]);
  expect(results.ok()).toBe(true);
  const cashRow = staffRows(staff)
    .filter({ has: staff.getByRole("cell", { name: "Cash", exact: true }) })
    .first();
  await cashRow.getByRole("rowheader").getByRole("button").click();
  await expect(
    staffDetail(staff).getByRole("definition").filter({ hasText: request.id }),
  ).toBeVisible();
  await expect(staffDetail(staff).getByText(cashBranch, { exact: true })).toBeVisible();
  await staffDetail(staff).getByRole("button", { name: "Reject", exact: true }).click();
  const confirm = staff.getByRole("dialog", { name: "Reject credit request" });
  await confirm.getByRole("combobox").selectOption({ label: "Amount mismatch" });
  await confirm.getByLabel("Note (optional)").fill("The deposit amount differs from the request.");
  const [refreshedWallet] = await Promise.all([
    page.waitForResponse(
      (response) => response.ok() && new URL(response.url()).pathname === "/v1/wallet",
      decisionTimeout,
    ),
    confirm.getByRole("button", { name: "Reject", exact: true }).click(),
  ]);
  expect((await refreshedWallet.json()).available).toBe(openingBalance);
  const rejected = page.getByRole("dialog", { name: "Request rejected" });
  await expect(
    rejected.getByText("Credit request could not be completed.", { exact: true }),
  ).toBeVisible(decisionTimeout);
  const agentRow = await openHistory(page, request, rejected);
  await expect(agentRow.getByText("Failed", { exact: true })).toBeVisible();
  await expect(agentRow.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
  await expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(openingBalance)}`,
  );
});

test("agent cancels a pending request and the manager cannot decide it", async ({
  page,
  staffPage,
  credentials,
}) => {
  await signInAgent(page, credentials);
  await openLoadWallet(page);
  const utr = uniqueUtr();
  await fillDeposit(page, { utr });
  const request = await submitRequest(page);
  const agentRow = await openHistory(page, request);
  await expect(agentRow.getByText("Pending", { exact: true })).toBeVisible();
  await agentRow.getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Cancel this request?" })
    .getByRole("button", { name: "Confirm cancellation" })
    .click();
  await expect(agentRow.getByText("Failed", { exact: true })).toBeVisible(decisionTimeout);
  await expect(agentRow.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);

  const staff = await staffPage("manager");
  await openStaffRequests(staff);
  const row = staffTransferRow(staff, utr);
  await expect(row.getByText("Cancelled by agent", { exact: true })).toBeVisible();
  await expect(row.getByRole("cell", { name: "—", exact: true })).toBeVisible();
  await row.getByRole("rowheader").getByRole("button").click();
  await expect(staffDetail(staff).getByText("Cancelled by agent", { exact: true })).toBeVisible();
  await expect(decisionButtons(staff)).toHaveCount(0);
});

test("reusing a pending UTR on the same account marks the reference field invalid", async ({
  page,
  credentials,
}) => {
  await signInAgent(page, credentials);
  await openLoadWallet(page);
  const utr = uniqueUtr();
  await fillDeposit(page, { utr });
  const request = await submitRequest(page);
  const row = await openHistory(page, request);
  await expect(row.getByText("Pending", { exact: true })).toBeVisible();
  await page.goto("/credit");
  await fillDeposit(page, { utr });
  await main(page).getByRole("button", { name: "Submit request" }).click();
  const field = main(page).getByLabel("UTR / reference");
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(
    "This UTR or reference has already been used for this account.",
  );
});

test("officer can view a pending request and slip without decision controls", async ({
  page,
  staffPage,
  credentials,
  slipPath,
}) => {
  await signInAgent(page, credentials);
  await openLoadWallet(page);
  const utr = uniqueUtr();
  await fillDeposit(page, { utr, slipPath });
  await submitRequest(page);

  const staff = await staffPage("officer");
  await openStaffRequests(staff);
  const row = staffTransferRow(staff, utr);
  await expect(row.getByRole("cell", { name: "Pending", exact: true })).toBeVisible();
  await row.getByRole("rowheader").getByRole("button").click();
  await viewSlip(staff);
  await expect(decisionButtons(staff)).toHaveCount(0);
});

test(
  "administrator can open bank accounts and cannot open credit decisions",
  { tag: "@staff-visual" },
  async ({ staffPage }) => {
    const staff = await staffPage("admin");
    await setStaffTheme(staff);
    await expect(staff.getByRole("link", { name: "Credit requests" })).toHaveCount(0);
    await openBankAccounts(staff);
    await expect(staff.getByRole("heading", { name: "Bank accounts", exact: true })).toBeVisible();
    await expect(staff.getByRole("row").filter({ hasText: "fict-bank-0001" })).toBeVisible();
    await expect(staff.getByRole("row").filter({ hasText: "fict-coop-0002" })).toBeVisible();
    await capture(staff, "admin-bank-accounts");
    await staff.goto("/credit/requests");
    await expect(staff.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible();
  },
);

test(
  "admin publishes deposit directions and the agent finds a branch and downloads the challan",
  { tag: "@agent-visual" },
  async ({ page, staffPage, credentials }) => {
    const staff = await staffPage("admin");
    const suffix = String(randomInt(1000, 10_000));
    const bankName = `Fictional Deposit Bank ${suffix}`;
    const accountNumber = `10000000${suffix}`;
    const accountRef = `deposit-fixture-${suffix}-${randomUUID()}`;
    await openBankAccounts(staff);
    await staff.getByRole("button", { name: "Add bank account" }).click();
    const editor = staff.getByRole("dialog", { name: "Add bank account" });
    await editor.getByLabel("Bank name").fill(bankName);
    await editor.getByLabel("Last four digits").fill(suffix);
    await editor.getByLabel(/^IFSC\b/).fill(`FICT000${suffix}`);
    await editor.getByLabel("Account reference").fill(accountRef);
    await editor.getByRole("checkbox", { name: "Cash", exact: true }).check();
    await editor.getByLabel("Company account number").fill(accountNumber);
    await editor.getByLabel("Account holder").fill("Fictional Wallet Company");
    await editor.getByLabel("Account branch").fill("Central branch");
    await editor
      .getByRole("combobox", { name: "Cash challan template" })
      .selectOption("indian_bank");
    await editor.getByLabel("Cash branches CSV").setInputFiles({
      name: "cash-branches.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "name,city,state,address,pinCode\nCentral,Pune,Maharashtra,10 Test Road,411001",
      ),
    });
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toBeHidden();
    await staff
      .getByRole("alertdialog", { name: "Bank account added" })
      .getByRole("button", { name: "Close" })
      .click();
    await staff.getByRole("searchbox", { name: /bank name, ifsc/i }).fill(accountRef);
    await staff.getByRole("button", { name: "Search", exact: true }).click();
    const row = staff.getByRole("row").filter({ hasText: accountRef });
    await expect(row).toBeVisible();

    try {
      await signInAgent(page, credentials);
      await openLoadWallet(page);
      await main(page).getByRole("link", { name: "Where to deposit" }).click();
      const bank = main(page).getByRole("region", { name: bankName });
      await expect(bank.getByRole("definition").filter({ hasText: accountNumber })).toBeVisible();
      await capture(page, "credit-deposit-banks", true);
      await bank.getByRole("button", { name: "Find cash branches" }).click();
      const branches = page.getByRole("dialog", { name: `${bankName} cash branches` });
      await branches.getByRole("textbox", { name: "Search branches" }).fill("411001");
      await branches.getByRole("button", { name: "Search" }).click();
      await expect(branches.getByText("10 Test Road")).toBeVisible();
      await branches.getByRole("button", { name: "Close" }).click();

      await bank.getByRole("button", { name: "View cash challan" }).click();
      const challan = page.getByRole("dialog", { name: "Indian Bank deposit challan" });
      await expect(challan.getByText(/^Depositor: /)).toBeVisible();
      await capture(page, "credit-deposit-challan");
      const downloaded = page.waitForEvent("download");
      await challan.getByRole("button", { name: "Download PDF" }).click();
      const pdf = await downloaded;
      expect(pdf.suggestedFilename()).toBe("indian-bank-cash-challan.pdf");
      expect(await pdf.failure()).toBeNull();
    } finally {
      await row.getByRole("checkbox", { name: `Active · ${bankName}` }).click();
      await expect(row.getByText("Inactive", { exact: true })).toBeVisible();
    }
  },
);
