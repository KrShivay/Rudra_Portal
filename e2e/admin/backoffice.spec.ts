import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  apiUrl,
  baseUrl,
  fixtures,
  readTemporaryPassword,
  resetFixtures,
  solvePageCaptcha,
} from "../support/helpers";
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
  await page.getByTestId("admin-auth-email").focus();
  await page.getByTestId("admin-auth-email").fill(`${role}@backoffice.example`);
  await page.getByTestId("admin-auth-password").focus();
  await page.getByTestId("admin-auth-password").fill(credential("ADMIN_FIXTURE_PASSWORD"));
  await page.getByTestId("admin-auth-submit").click();
  await expect(
    page.getByRole("heading", { name: role === "admin" ? "Users" : "Credit requests" }),
  ).toBeVisible();
}

const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main navigation" });

async function searchAgent(page: Page) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Agents", exact: true })
    .click();
  await page.getByTestId("admin-agents-search-input").fill(fixtures.pinLocked);
  await page.getByTestId("agents-filters-submit").click();
  await page.getByTestId(/^admin-agent-open-/).click();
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
  await page.getByTestId("admin-agent-reset-pin").click();
  await page.getByTestId("admin-agent-dialog-pin-submit").click();
  await expect(detail(page, "PIN set")).toHaveText("No");
  await expect(detail(page, "PIN locked")).toHaveText("No");
});

test("officer can save proofs and cannot see reset actions", async ({ page }) => {
  await signIn(page, "officer");
  await searchAgent(page);
  await expect(page.getByTestId(/^admin-agent-reset-/)).toHaveCount(0);
  await expect(page.getByTestId("admin-agent-action-cooldown")).toHaveCount(0);
  await page.getByTestId("admin-agent-action-proofs").click();
  const dialog = page.getByTestId("admin-agent-dialog-proofs");
  await expect(dialog.getByTestId("admin-agent-proofs-pan")).toHaveValue("");
  await dialog.getByTestId("admin-agent-proofs-pan").fill("ABCDE1234F");
  await dialog.getByTestId("admin-agent-proofs-dob").fill("1990-01-01");
  const save = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().endsWith("/proofs"),
  );
  await dialog.getByTestId("admin-agent-dialog-proofs-submit").click();
  expect((await save).ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  await expect(detail(page, "PAN present")).toHaveText("Yes");
  await expect(detail(page, "Date of birth present")).toHaveText("Yes");
  await expect(page.getByText("ABCDE1234F")).toHaveCount(0);
});

test("manager creates, edits and deletes a banner", async ({ page }) => {
  await signIn(page, "manager");
  await mainNav(page).getByRole("link", { name: "Banners" }).click();
  await page.getByTestId("admin-banners-create").click();
  const title = `Test banner ${randomUUID()}`;
  const dialog = page.getByTestId("admin-banners-dialog");
  await dialog.getByTestId("admin-banners-title").fill(title);
  await dialog.getByTestId("admin-banners-body").fill("Fictional test announcement");
  await dialog.getByTestId("admin-banners-link-route").fill("/dashboard");
  await dialog.getByTestId("admin-banners-starts-at").fill("2026-01-01T00:00");
  await dialog.getByTestId("admin-banners-ends-at").fill("2027-01-01T00:00");
  await dialog.getByTestId("admin-banners-sort-order").fill("0");
  await dialog.getByTestId("admin-banners-dialog-submit").click();
  await page.getByTestId("admin-outcome-close").click();
  const banner = page
    .getByTestId(/^admin-banners-table-row-/)
    .filter({ has: page.getByRole("rowheader").getByText(title, { exact: true }) });
  await banner.getByTestId(/^admin-banners-edit-/).click();
  await expect(dialog.getByTestId("admin-banners-title")).toHaveValue(title);
  await expect(dialog.getByTestId("admin-banners-body")).toHaveValue("Fictional test announcement");
  await expect(dialog.getByTestId("admin-banners-starts-at")).toHaveValue("2026-01-01T00:00");
  await expect(dialog.getByTestId("admin-banners-ends-at")).toHaveValue("2027-01-01T00:00");
  await expect(dialog.getByTestId("admin-banners-link-route")).toHaveValue("/dashboard");
  await expect(dialog.getByTestId("admin-banners-sort-order")).toHaveValue("0");
  const edited = `${title} edited`;
  await dialog.getByTestId("admin-banners-title").fill(edited);
  await dialog.getByTestId("admin-banners-ends-at").clear();
  await dialog.getByTestId("admin-banners-link-route").clear();
  await dialog.getByTestId("admin-banners-dialog-submit").click();
  await page.getByTestId("admin-outcome-close").click();
  const updated = page
    .getByTestId(/^admin-banners-table-row-/)
    .filter({ has: page.getByRole("rowheader").getByText(edited, { exact: true }) });
  await expect(updated).toBeVisible();
  await expect(updated.getByText("Ends at", { exact: false })).toHaveCount(0);
  await expect(updated.getByText("/dashboard", { exact: true })).toHaveCount(0);
  await updated.getByTestId(/^admin-banners-delete-/).click();
  await page.getByTestId("admin-banners-delete-dialog-submit").click();
  await page.getByTestId("admin-outcome-close").click();
  await expect(updated).toHaveCount(0);
});

test("admin delivers a new user's temporary password without showing it on screen", async ({
  page,
}) => {
  await signIn(page, "admin");
  await page.getByTestId("admin-users-create").click();
  const dialog = page.getByTestId("admin-user-dialog");
  const email = `test-${randomUUID()}@backoffice.example`;
  await dialog.getByTestId("admin-user-email").fill(email);
  await dialog.getByTestId("admin-user-name").fill("Fictional test staff");
  const createResponsePromise = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/admin/users/v1" && r.request().method() === "POST",
  );
  await dialog.getByTestId("admin-user-dialog-submit").click();
  const createResponse = await createResponsePromise;
  expect(createResponse.status()).toBe(201);
  const createdBody = (await createResponse.json()) as {
    user: { id: string };
    temporaryPassword?: string;
    delivery: { email: string; sms: string };
  };
  expect(createdBody.temporaryPassword).toBeUndefined();
  expect(createdBody.delivery.email).toBe("sent");

  const deliveryDialog = page.getByTestId("admin-temp-password-delivery-dialog");
  await expect(deliveryDialog.getByTestId("admin-temp-password-delivery-status")).toBeVisible();
  await expect(deliveryDialog.getByTestId("admin-temp-password-value")).toHaveCount(0);
  await expect(deliveryDialog.getByTestId("admin-temp-password-copy")).toHaveCount(0);
  await deliveryDialog.getByTestId("admin-temp-password-close").click();
  await expect(deliveryDialog).toHaveCount(0);

  const temporaryPassword = await readTemporaryPassword(createdBody.user.id);
  expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);

  // Earlier runs leave users behind, so the new row can sit beyond the first table page.
  await page.getByTestId("admin-users-search-input").fill(email);
  await page
    .getByTestId(/^admin-users-table-row-/)
    .filter({ hasText: email })
    .getByTestId(/^admin-user-edit-/)
    .click();
  await expect(dialog.locator("code")).toHaveCount(0);
});

test("a portal session cookie does not authorize the admin API", async ({ page, context }) => {
  await page.goto(new URL("/login", baseUrl()).href);
  await page.getByLabel("Mobile number").focus();
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).focus();
  await page.getByLabel(/^Password\b/).fill(credential("TEST_FIXTURE_PASSWORD"));
  await page.getByLabel("Captcha answer").fill(await solvePageCaptcha(page));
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
    .get(new URL("/admin/auth/v1/me", adminApiOrigin()).href, {
      headers: { Cookie: `${portalCookie.name}=${portalCookie.value}` },
    })
    .catch(() => {
      throw new Error("Admin API request failed");
    });
  expect(response.status()).toBe(401);
});

test("admin edits and deactivates a company bank account", async ({ page }) => {
  await signIn(page, "admin");
  await mainNav(page).getByRole("link", { name: "Bank accounts" }).click();
  await expect(page.getByRole("heading", { name: "Bank accounts" })).toBeVisible();
  const account = page
    .getByTestId(/^admin-bank-accounts-table-row-/)
    .filter({ hasText: "fict-bank-0001" });
  await expect(account.getByTestId(/^admin-bank-account-active-/)).toBeChecked();
  await account.getByTestId(/^admin-bank-account-edit-/).click();
  const dialog = page.getByTestId("admin-bank-account-dialog");
  await expect(dialog.getByTestId("admin-bank-account-name")).toHaveValue("Fictional Bank");
  await dialog.getByTestId("admin-bank-account-name").fill("Fictional Bank Test Edit");
  await dialog.getByTestId("admin-bank-account-mode-rtgs").uncheck();
  await dialog.getByTestId("admin-bank-account-mode-cash").check();
  await dialog.getByTestId("admin-bank-account-dialog-submit").click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("admin-outcome-close").click();
  await expect(account.getByText(/Fictional Bank Test Edit/).first()).toBeVisible();
  // UX7b shows payment modes as one "A · B" string per row.
  await expect(account).not.toContainText("RTGS");
  await expect(account).toContainText("· Cash");
  const active = account.getByTestId(/^admin-bank-account-active-/);
  await active.click();
  await expect(active).not.toBeChecked();
  await expect(account.getByText("Inactive", { exact: true })).toBeVisible();
});

test("manager can open Credit requests and use its search filters", async ({ page }) => {
  await signIn(page, "manager");
  await page.getByRole("link", { name: "Credit requests" }).click();
  await expect(page.getByRole("heading", { name: "Credit requests" })).toBeVisible();
  await expect(mainNav(page).getByRole("link", { name: "Bank accounts" })).toHaveCount(0);
  await expect(page.getByTestId("admin-credit-date-from")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByTestId("admin-credit-date-to")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  const agent = randomUUID();
  await page.getByTestId("admin-credit-agent-search").fill(agent);
  const searched = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/admin/credit/v1/requests" && url.searchParams.get("agent") === agent;
  });
  await page.getByTestId("credit-requests-filters-submit").click();
  expect((await searched).ok()).toBe(true);
  await expect(page.getByText("No credit requests found.")).toBeVisible();
});
