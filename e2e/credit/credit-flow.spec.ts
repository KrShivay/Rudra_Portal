import { randomInt, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { geoHeaders } from "../support/geo";
import { apiUrl, baseUrl, fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { adminApiOrigin, adminOrigin, localSecrets } from "../support/local-deploy";
import { primaryNavigation } from "../support/navigation";
import { expectBalance, money, readBalance } from "../support/wallet";

type Credentials = Awaited<ReturnType<typeof localSecrets>>;
type Request = { id: string; createdAt: string; utrLast4: string | null };
type StaffRole = "manager" | "officer" | "admin";
type StaffCookies = Awaited<ReturnType<BrowserContext["cookies"]>>;

const slipPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMwqToKAAJZAXQwi3E6AAAAAElFTkSuQmCC",
  "base64",
);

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
    try {
      await writeFile(path, slipPng);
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
const main = (page: Page) => page.getByRole("main");
const submitted = (page: Page) => page.getByTestId("credit-request-outcome-pending");
const agentInvoice = (page: Page) => page.getByTestId("credit-request-slip-dialog");
const staffDetail = (page: Page) => page.getByRole("dialog", { name: "Credit request details" });
const decisionButtons = (page: Page) =>
  staffDetail(page).getByTestId(/^admin-credit-request-(approve|reject)$/);
const staffRows = (page: Page) => page.getByTestId(/^admin-credit-requests-table-row-/);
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
  await page.getByTestId("admin-auth-email").fill(`${role}@backoffice.example`);
  await page
    .getByTestId("admin-auth-password")
    .fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
  await page.getByTestId("admin-auth-submit").click();
  await expect(staffHome(page, role)).toBeVisible();
}

async function openAccountSheet(page: Page) {
  await page
    .getByRole("navigation", { name: "Bottom navigation" })
    .getByRole("button", { name: "Account", exact: true })
    .click();
  return page.getByRole("dialog", { name: "Account", exact: true });
}

function uniqueUtr() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join("");
}

async function openLoadWallet(page: Page) {
  await main(page)
    .getByRole("link", { name: /^(Load wallet|Add money)$/ })
    .click();
  await expect(main(page).getByTestId("credit-header-title")).toBeVisible();
}

type Deposit = { utr: string; slipPath?: string } | { branch: string };

async function fillDeposit(page: Page, deposit: Deposit) {
  const isTransfer = "utr" in deposit;
  const content = page.getByTestId("credit-request");
  const bank = isTransfer ? "Fictional Bank" : "Fictional Cooperative Bank";
  // Account rows are keyed by opaque IDs; the radio's accessible name is the bank name.
  await content
    .getByTestId(/^credit-account-option-/)
    .and(page.getByRole("radio", { name: bank, exact: true }))
    .check();
  await content.getByTestId("credit-request-next").click();
  await content.getByTestId(isTransfer ? "credit-mode-tab-neft" : "credit-mode-tab-cash").click();
  await content.getByTestId("credit-amount").fill(isTransfer ? transferAmount : cashAmount);
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  await content.getByTestId("credit-deposit-date").fill(today);
  const utrField = content.getByTestId("credit-utr");
  if (isTransfer) await utrField.fill(deposit.utr);
  else await expect(utrField).toHaveValue("");
  await content
    .getByTestId("credit-branch-name")
    .fill(isTransfer ? "Fictional Main Branch" : deposit.branch);
  await content.getByTestId("credit-branch-code").fill("MAIN01");
  await content.getByTestId("credit-request-next").click();
  await expect(content.getByTestId("credit-slip-input")).toBeAttached();
  await content
    .getByTestId("credit-slip-input")
    .setInputFiles(
      isTransfer && deposit.slipPath
        ? deposit.slipPath
        : { name: "deposit-slip.png", mimeType: "image/png", buffer: slipPng },
    );
  await content.getByTestId("credit-remarks").fill("E2E deposit");
}

async function confirmSubmission(page: Page, credentials: Credentials) {
  await page.getByTestId("credit-request-submit").click();
  await page.getByTestId("credit-tpin-input").fill(credential(credentials, "TEST_FIXTURE_TPIN"));
  await page.getByTestId("credit-tpin-confirm").click();
}

async function submitRequest(page: Page, credentials: Credentials): Promise<Request> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/v1/credit/requests",
    ),
    confirmSubmission(page, credentials),
  ]);
  expect(response.status()).toBe(201);
  const request: Request = await response.json();
  await expect(submitted(page).getByText(request.id, { exact: true })).toBeVisible();
  return request;
}

async function trackRequest(page: Page, result = submitted(page)) {
  await result.getByTestId(/^credit-request-outcome-.*-track$/).click();
  await expect(page).toHaveURL(/\/credit\?tab=today\b/);
  return page.getByTestId("credit-request-status");
}

async function openHistory(page: Page, request: Request, result = submitted(page)) {
  await trackRequest(page, result);
  const row = page.getByTestId(`credit-today-row-${request.id}`);
  if (test.info().project.name.startsWith("mobile-")) {
    await row.getByTestId(`credit-today-details-${request.id}`).click();
  }
  return row;
}

async function openStaffRequests(page: Page) {
  await page.getByRole("link", { name: "Credit requests", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Credit requests", exact: true })).toBeVisible();
}

async function openBankAccounts(page: Page) {
  await page.getByRole("link", { name: "Bank accounts", exact: true }).click();
}

async function viewSlip(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/v1/credit/slips/view",
    ),
    staffDetail(page).getByTestId("admin-credit-slip-view").click(),
  ]);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toBe("image/png");
  const preview = staffDetail(page).getByTestId("admin-credit-slip-preview");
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
    const request = await submitRequest(page, credentials);
    await capture(page, "credit-deployed-pending");

    const staff = await staffPage("manager");
    await setStaffTheme(staff);
    await openStaffRequests(staff);
    const row = staffTransferRow(staff, utr);
    await expect(row.getByRole("cell", { name: "Pending", exact: true })).toBeVisible();
    if (project.startsWith("desktop-")) await capture(staff, "admin-credit-requests");
    await row.getByTestId(/^admin-credit-request-open-/).click();
    await expect(
      staffDetail(staff).getByRole("definition").filter({ hasText: request.id }),
    ).toBeVisible();
    await viewSlip(staff);
    if (project.startsWith("desktop-")) await capture(staff, "admin-credit-detail");
    await staffDetail(staff).getByTestId("admin-credit-request-approve").click();
    const confirm = staff.getByTestId("admin-credit-approve-dialog");
    await confirm.getByTestId("admin-credit-approve-dialog-submit").click();

    await Promise.all([
      expect(async () => {
        const outcome = staff.getByTestId("admin-outcome");
        if (await outcome.isVisible()) {
          await outcome.getByTestId("admin-outcome-close").click();
        }
        await expect(staffDetail(staff).getByText("Approved", { exact: true })).toBeVisible({
          timeout: 1000,
        });
      }).toPass(decisionTimeout),
      expect.poll(() => approved.has(request.id), decisionTimeout).toBe(true),
      expect(page.getByTestId("credit-request-outcome-success")).toBeVisible(decisionTimeout),
      ...(!mobile
        ? [expectBalance(page, openingBalance + transferPaise, decisionTimeout.timeout)]
        : []),
    ]);

    const agentRow = await openHistory(
      page,
      request,
      page.getByTestId("credit-request-outcome-success"),
    );
    await expect(agentRow).toHaveAttribute("data-status", "success");
    await capture(page, "credit-deployed-today");
    await agentRow.getByTestId(/^credit-today-invoice-/).click();
    await expect(
      agentInvoice(page).getByRole("definition").filter({ hasText: request.id }),
    ).toBeVisible();
    await expect(agentInvoice(page).getByRole("definition").filter({ hasText: utr })).toBeVisible();
    await capture(page, "credit-deployed-invoice");
    await agentInvoice(page).getByTestId("credit-request-slip-close").click();

    if (mobile) {
      const sheet = await openAccountSheet(page);
      await expectBalance(page, openingBalance + transferPaise, decisionTimeout.timeout);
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
    await expect(entry.getByText("+₹1,234.00", { exact: true })).toBeVisible();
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
  const request = await submitRequest(page, credentials);
  expect(request.utrLast4).toBeNull();
  const staff = await staffPage("manager");
  await openStaffRequests(staff);
  await staff.getByTestId("admin-credit-agent-search").fill(fixtures.ready);
  const [results] = await Promise.all([
    staff.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/v1/credit/requests" && url.searchParams.get("agent") === fixtures.ready
      );
    }),
    staff.getByTestId("credit-requests-filters-submit").click(),
  ]);
  expect(results.ok()).toBe(true);
  const cashRow = staffRows(staff)
    .filter({ has: staff.getByRole("cell", { name: /^Cash\b/ }) })
    .first();
  await cashRow.getByTestId(/^admin-credit-request-open-/).click();
  await expect(
    staffDetail(staff).getByRole("definition").filter({ hasText: request.id }),
  ).toBeVisible();
  await expect(staffDetail(staff).getByText(cashBranch, { exact: true })).toBeVisible();
  await staffDetail(staff).getByTestId("admin-credit-request-reject").click();
  const confirm = staff.getByTestId("admin-credit-reject-dialog");
  await confirm
    .getByTestId("admin-credit-reject-reason")
    .selectOption({ label: "Amount mismatch" });
  await confirm
    .getByTestId("admin-credit-reject-note")
    .fill("The deposit amount differs from the request.");
  const [refreshedWallet] = await Promise.all([
    page.waitForResponse(
      (response) => response.ok() && new URL(response.url()).pathname === "/v1/wallet",
      decisionTimeout,
    ),
    confirm.getByTestId("admin-credit-reject-dialog-submit").click(),
  ]);
  expect((await refreshedWallet.json()).available).toBe(openingBalance);
  const rejected = page.getByTestId("credit-request-outcome-failed");
  await expect(
    rejected.getByText("Credit request could not be completed.", { exact: true }),
  ).toBeVisible(decisionTimeout);
  const status = await trackRequest(page, rejected);
  await expect(status).toHaveAttribute("data-status", "failed");
  await expect(page.getByTestId(`credit-today-cancel-${request.id}`)).toHaveCount(0);
  await expectBalance(page, openingBalance);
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
  const request = await submitRequest(page, credentials);
  const status = await trackRequest(page);
  await expect(status).toHaveAttribute("data-status", "pending");

  // Today only exposes a tracked pending request's status. Use the authenticated agent
  // endpoint to exercise cancellation and then verify the portal and staff views.
  const cancellation = await page.request.post(
    new URL(`/v1/credit/requests/${request.id}/cancel`, apiUrl()).href,
    {
      headers: geoHeaders({ Origin: new URL(baseUrl()).origin, "X-Requested-With": "portal" }),
      data: { remarks: "Cancelled by agent" },
    },
  );
  expect(cancellation.ok()).toBe(true);
  await page.reload();
  await expect(status).toHaveAttribute("data-status", "failed", decisionTimeout);
  await expect(page.getByTestId(`credit-today-cancel-${request.id}`)).toHaveCount(0);

  const staff = await staffPage("manager");
  await openStaffRequests(staff);
  const row = staffTransferRow(staff, utr);
  await expect(row.getByText("Cancelled by agent", { exact: true })).toBeVisible();
  await expect(row.getByRole("cell", { name: "—", exact: true })).toBeVisible();
  await row.getByTestId(/^admin-credit-request-open-/).click();
  await expect(staffDetail(staff).getByText("Cancelled by agent")).toBeVisible();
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
  const request = await submitRequest(page, credentials);
  const status = await trackRequest(page);
  await expect(status).toHaveAttribute("data-status", "pending");
  await page.goto("/credit");
  await fillDeposit(page, { utr });
  await confirmSubmission(page, credentials);
  const field = main(page).getByTestId("credit-utr");
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(
    "Enter a UTR that has not been used for this account.",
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
  await submitRequest(page, credentials);

  const staff = await staffPage("officer");
  await openStaffRequests(staff);
  const row = staffTransferRow(staff, utr);
  await expect(row.getByRole("cell", { name: "Pending", exact: true })).toBeVisible();
  await row.getByTestId(/^admin-credit-request-open-/).click();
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
    await expect(
      staff.getByTestId(/^admin-bank-accounts-table-row-/).filter({ hasText: "fict-bank-0001" }),
    ).toBeVisible();
    await expect(
      staff.getByTestId(/^admin-bank-accounts-table-row-/).filter({ hasText: "fict-coop-0002" }),
    ).toBeVisible();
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
    await staff.getByTestId("admin-bank-accounts-add").click();
    const editor = staff.getByTestId("admin-bank-account-dialog");
    await editor.getByTestId("admin-bank-account-name").fill(bankName);
    await editor.getByTestId("admin-bank-account-last4").fill(suffix);
    await editor.getByTestId("admin-bank-account-ifsc").fill(`FICT000${suffix}`);
    await editor.getByTestId("admin-bank-account-ref").fill(accountRef);
    await editor.getByTestId("admin-bank-account-mode-cash").check();
    await editor.getByTestId("admin-deposit-account-number").fill(accountNumber);
    await editor.getByTestId("admin-deposit-account-holder").fill("Fictional Wallet Company");
    await editor.getByTestId("admin-deposit-account-branch").fill("Central branch");
    await editor.getByTestId("admin-deposit-challan-template").selectOption("indian_bank");
    await editor.getByTestId("admin-deposit-branch-csv").setInputFiles({
      name: "cash-branches.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "name,city,state,address,pinCode\nCentral,Pune,Maharashtra,10 Test Road,411001",
      ),
    });
    await editor.getByTestId("admin-bank-account-dialog-submit").click();
    await expect(editor).toBeHidden();
    await staff.getByTestId("admin-outcome-close").click();
    await staff.getByTestId("admin-bank-accounts-search-input").fill(accountRef);
    await staff.getByTestId("bank-accounts-filters-submit").click();
    const row = staff
      .getByTestId(/^admin-bank-accounts-table-row-/)
      .filter({ hasText: accountRef });
    await expect(row).toBeVisible();

    try {
      await signInAgent(page, credentials);
      await openLoadWallet(page);
      await page.getByTestId("credit-deposit-link").click();
      const bank = page.getByTestId(/^credit-deposit-row-/).filter({ hasText: bankName });
      await expect(bank.getByRole("definition").filter({ hasText: accountNumber })).toBeVisible();
      await capture(page, "credit-deposit-banks", true);
      await bank.getByTestId(/^credit-deposit-branches-/).click();
      const branches = page.getByTestId("credit-branches-dialog");
      await branches.getByTestId("credit-branches-search").fill("411001");
      await branches.getByTestId("credit-branches-search-submit").click();
      await expect(branches.getByText("10 Test Road")).toBeVisible();
      await branches.getByTestId("credit-branches-close").click();

      await bank.getByTestId(/^credit-deposit-challan-/).click();
      const challan = page.getByTestId("credit-challan-dialog");
      await expect(challan.locator('dt:text-is("Depositor") + dd')).toHaveText(/\S/);
      await capture(page, "credit-deposit-challan");
      const downloaded = page.waitForEvent("download");
      await challan.getByTestId("credit-challan-download").click();
      const pdf = await downloaded;
      expect(pdf.suggestedFilename()).toBe("indian-bank-cash-challan.pdf");
      expect(await pdf.failure()).toBeNull();
    } finally {
      await row.getByTestId(/^admin-bank-account-active-/).click();
      await expect(row.getByText("Inactive", { exact: true })).toBeVisible();
    }
  },
);
