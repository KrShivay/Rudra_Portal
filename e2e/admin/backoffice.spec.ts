import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { apiUrl, baseUrl, fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { adminApiOrigin, localSecrets } from "../support/local-deploy";

let fixtureEnv: Awaited<ReturnType<typeof localSecrets>>;

function credential(key: string) {
  const value = fixtureEnv[key];
  if (!value) throw new Error(`Missing fixture setting ${key}`);
  return value;
}

test.beforeEach(async () => {
  // The local fixture script resets both sets of accounts in one invocation.
  await resetFixtures();
  fixtureEnv = await localSecrets("fixtures.env.enc");
});

async function signIn(page: Page, role: "admin" | "manager" | "officer" | "support") {
  await page.goto("/login");
  await page.getByLabel("Email").focus();
  await page.getByLabel("Email").fill(`${role}@backoffice.example`);
  await page.getByLabel(/^Password\b/).focus();
  await page.getByLabel(/^Password\b/).fill(credential("ADMIN_FIXTURE_PASSWORD"));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: role === "admin" ? "Users" : "Credit requests" }),
  ).toBeVisible();
}

async function openConfiguration(page: Page) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Configuration" })
    .click();
  return page.getByRole("dialog", { name: "Configuration" });
}

async function searchAgent(page: Page) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Agents", exact: true })
    .click();
  await page.getByLabel("Mobile, PAN, or agent code").fill(fixtures.pinLocked);
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  await page.locator("main a[href^='/agents/']").click();
  await expect(page.locator("dd").getByText(fixtures.pinLocked, { exact: true })).toBeVisible();
}

const detail = (page: Page, label: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("dd");

test("support resets the PIN of a locked agent", async ({ page }) => {
  await signIn(page, "support");
  await searchAgent(page);
  await expect(detail(page, "PIN locked")).toHaveText("Yes");
  await page.getByRole("button", { name: "Reset PIN", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
  await expect(detail(page, "PIN set")).toHaveText("No");
  await expect(detail(page, "PIN locked")).toHaveText("No");
});

test("officer can save proofs and cannot see reset actions", async ({ page }) => {
  await signIn(page, "officer");
  await searchAgent(page);
  await expect(page.getByRole("button", { name: /^(Reset |Clear money cooldown)/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit proofs" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("PAN", { exact: true })).toHaveValue("");
  await dialog.getByLabel("PAN", { exact: true }).fill("ABCDE1234F");
  await dialog.getByLabel("Date of birth").fill("1990-01-01");
  const save = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().endsWith("/proofs"),
  );
  await dialog.getByRole("button", { name: "Save" }).click();
  expect((await save).ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  await expect(detail(page, "PAN present")).toHaveText("Yes");
  await expect(detail(page, "Date of birth present")).toHaveText("Yes");
  await expect(page.getByText("ABCDE1234F")).toHaveCount(0);
});

test("manager creates, edits and deletes a banner", async ({ page }) => {
  await signIn(page, "manager");
  await (await openConfiguration(page)).getByRole("link", { name: "Banners" }).click();
  await page.getByRole("button", { name: "Create banner" }).click();
  const title = `Test banner ${randomUUID()}`;
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Body").fill("Fictional test announcement");
  await dialog.getByLabel("Link route").fill("/dashboard");
  await dialog.getByLabel("Starts at").fill("2026-01-01T00:00");
  await dialog.getByLabel("Ends at").fill("2027-01-01T00:00");
  await dialog.getByLabel("Sort order").fill("0");
  await dialog.getByRole("button", { name: "Save" }).click();
  await page
    .getByRole("alertdialog", { name: "Banner created" })
    .getByRole("button", { name: "Close" })
    .click();
  const banner = page
    .getByRole("main")
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader").getByText(title, { exact: true }) });
  await banner.getByRole("button", { name: "Edit" }).click();
  await expect(dialog.getByLabel("Title")).toHaveValue(title);
  await expect(dialog.getByLabel("Body")).toHaveValue("Fictional test announcement");
  await expect(dialog.getByLabel("Starts at")).toHaveValue("2026-01-01T00:00");
  await expect(dialog.getByLabel("Ends at")).toHaveValue("2027-01-01T00:00");
  await expect(dialog.getByLabel("Link route")).toHaveValue("/dashboard");
  await expect(dialog.getByLabel("Sort order")).toHaveValue("0");
  const edited = `${title} edited`;
  await dialog.getByLabel("Title").fill(edited);
  await dialog.getByLabel("Ends at").clear();
  await dialog.getByLabel("Link route").clear();
  await dialog.getByRole("button", { name: "Save" }).click();
  await page
    .getByRole("alertdialog", { name: "Banner updated" })
    .getByRole("button", { name: "Close" })
    .click();
  const updated = page
    .getByRole("main")
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader").getByText(edited, { exact: true }) });
  await expect(updated).toBeVisible();
  await expect(updated.getByText("Ends at", { exact: false })).toHaveCount(0);
  await expect(updated.getByText("/dashboard", { exact: true })).toHaveCount(0);
  await updated.getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("alertdialog", { name: "Banner deleted" })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(updated).toHaveCount(0);
});

test("admin sees a new user's temporary password once", async ({ page }) => {
  await signIn(page, "admin");
  await page.getByRole("button", { name: "Create user" }).click();
  const dialog = page.getByRole("dialog");
  const email = `test-${randomUUID()}@backoffice.example`;
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Name").fill("Fictional test staff");
  await dialog.getByRole("button", { name: "Save" }).click();
  const passwordDialog = page.getByRole("dialog", { name: "Temporary password" });
  await expect(passwordDialog.locator("code")).toBeVisible();
  expect(
    ((await passwordDialog.locator("code").textContent()) ?? "").length,
  ).toBeGreaterThanOrEqual(12);
  await expect(passwordDialog.getByRole("button", { name: "Copy password" })).toBeVisible();
  await passwordDialog.getByRole("button", { name: "Close" }).click();
  await expect(passwordDialog).toHaveCount(0);
  // Earlier runs leave users behind, so the new row can sit beyond the first table page.
  await page.getByRole("main").getByRole("searchbox", { name: "Search" }).fill(email);
  await page
    .getByRole("main")
    .getByRole("row")
    .filter({ hasText: email })
    .getByRole("button", { name: "Edit" })
    .click();
  await expect(dialog.locator("code")).toHaveCount(0);
});

test("a portal session cookie does not authorize the admin API", async ({ page, context }) => {
  await page.goto(new URL("/login", baseUrl()).href);
  await page.getByLabel("Mobile number").focus();
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).focus();
  await page.getByLabel(/^Password\b/).fill(credential("TEST_FIXTURE_PASSWORD"));
  const question = await page.getByText("Captcha challenge:", { exact: false }).innerText();
  const expression = question.match(/\d+ \+ \d+/)?.[0];
  if (!expression) throw new Error("Captcha question missing");
  await page.getByLabel("Captcha answer").fill(solveCaptcha(expression));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Use sign-in PIN" }).click();
  await page.getByLabel(/^Sign-in PIN\b/).fill(credential("TEST_FIXTURE_PIN"));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();

  const portalCookie = (await context.cookies(apiUrl())).find(({ name }) =>
    ["__Host-sid", "sid"].includes(name),
  );
  if (!portalCookie) throw new Error("Portal session cookie missing");
  expect(
    (await context.cookies(adminApiOrigin())).some(({ name }) => name === portalCookie.name),
  ).toBe(false);
  const response = await context.request
    .get(new URL("/v1/me", adminApiOrigin()).href, {
      headers: { Cookie: `${portalCookie.name}=${portalCookie.value}` },
    })
    .catch(() => {
      throw new Error("Admin API request failed");
    });
  expect(response.status()).toBe(401);
});

test("admin edits and deactivates a company bank account", async ({ page }) => {
  await signIn(page, "admin");
  await (await openConfiguration(page)).getByRole("link", { name: "Bank accounts" }).click();
  await expect(page.getByRole("heading", { name: "Bank accounts" })).toBeVisible();
  const account = page.getByRole("main").getByRole("row").filter({ hasText: "fict-bank-0001" });
  await expect(account.getByRole("checkbox", { name: "Active · Fictional Bank" })).toBeChecked();
  await account.getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit bank account" });
  await expect(dialog.getByLabel("Bank name")).toHaveValue("Fictional Bank");
  await dialog.getByLabel("Bank name").fill("Fictional Bank Test Edit");
  await dialog.getByLabel("RTGS").uncheck();
  await dialog.getByRole("checkbox", { name: "Cash", exact: true }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await page
    .getByRole("alertdialog", { name: "Bank account updated" })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(account.getByText(/Fictional Bank Test Edit/).first()).toBeVisible();
  // UX7b shows payment modes as one "A · B" string per row.
  await expect(account).not.toContainText("RTGS");
  await expect(account).toContainText("· Cash");
  const active = account.getByRole("checkbox", { name: "Active · Fictional Bank Test Edit" });
  await active.click();
  await expect(active).not.toBeChecked();
  await expect(account.getByText("Inactive", { exact: true })).toBeVisible();
});

test("manager can open Credit requests and use its search filters", async ({ page }) => {
  await signIn(page, "manager");
  await page.getByRole("link", { name: "Credit requests" }).click();
  await expect(page.getByRole("heading", { name: "Credit requests" })).toBeVisible();
  const configuration = await openConfiguration(page);
  await expect(configuration.getByRole("link", { name: "Bank accounts" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("From (IST)")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByLabel("To (IST)")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  const agent = randomUUID();
  await page.getByLabel("Agent name or mobile").fill(agent);
  const searched = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/v1/credit/requests" && url.searchParams.get("agent") === agent;
  });
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  expect((await searched).ok()).toBe(true);
  await expect(page.getByText("No credit requests found.")).toBeVisible();
});
