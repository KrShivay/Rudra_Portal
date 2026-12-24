import { expect, test as base, type Browser } from "@playwright/test";
import { geoHeaders, newGeoRequestContext } from "../support/geo";
import { apiUrl, baseUrl, fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { credential, signInAgent, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

async function signInNewContext(browser: Browser, credentials: Credentials, mobile: string) {
  const context = await browser.newContext({
    baseURL: baseUrl(),
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await signInAgent(page, credentials, mobile);
  return { context, page };
}

test.beforeEach(async () => {
  await resetFixtures();
});

test("lists active sessions, revokes other devices, and signs out everywhere", async ({
  page,
  browser,
  credentials,
}) => {
  await signInAgent(page, credentials, fixtures.ready);
  const other = await signInNewContext(browser, credentials, fixtures.ready);

  try {
    await page.goto("/profile/security");

    const sessionsTable = page.getByTestId("profile-security-sessions");
    await expect(
      sessionsTable.getByTestId(/^profile-security-(sessions-header|session-row)$/),
    ).toHaveCount(3);
    await expect(sessionsTable.getByText("This device", { exact: true })).toHaveCount(1);

    const historyTable = page.getByTestId("profile-security-history");
    await expect(historyTable).toBeVisible();
    await expect(historyTable.getByText("Successful sign-in").first()).toBeVisible();

    const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
    const wrongTpin = tpin === "111111" ? "222222" : "111111";

    await page.getByTestId("profile-security-revoke-others").click();
    const otherDialog = page.getByTestId("profile-security-tpin-others");
    await otherDialog.getByTestId("profile-security-tpin-others-input").fill(wrongTpin);
    await otherDialog.getByTestId("profile-security-tpin-others-confirm").click();

    await expect(otherDialog).toBeVisible();
    await expect(otherDialog.getByText(/attempts? left/i)).toBeVisible();
    await expect(
      sessionsTable.getByTestId(/^profile-security-(sessions-header|session-row)$/),
    ).toHaveCount(3);
    await expect(page.getByTestId("profile-security-revoked")).toHaveCount(0);

    const stillValid = await other.page.request.get(`${apiUrl()}/portal/auth/v1/me`, {
      headers: geoHeaders(),
    });
    expect(stillValid.ok()).toBe(true);

    await otherDialog.getByTestId("profile-security-tpin-others-input").fill(tpin);
    await otherDialog.getByTestId("profile-security-tpin-others-confirm").click();

    await expect(otherDialog).toBeHidden();
    await expect(page.getByTestId("profile-security-revoked")).toHaveText(
      "Other devices signed out.",
    );
    await expect(
      sessionsTable.getByTestId(/^profile-security-(sessions-header|session-row)$/),
    ).toHaveCount(2);
    await expect(sessionsTable.getByText("This device", { exact: true })).toBeVisible();
    await expect(historyTable.getByText("Other devices signed out")).toBeVisible();
    await expect(page).toHaveURL(/\/profile\/security$/);

    const expired = other.page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/portal/auth/v1/me",
    );
    await other.page.reload();
    expect((await expired).status()).toBe(401);
    await expect(other.page).toHaveURL(/\/login$/);

    const cookies = await page.context().cookies(apiUrl());
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    expect(cookieHeader).not.toBe("");

    await page.getByTestId("profile-security-revoke-all").click();
    const allDialog = page.getByTestId("profile-security-tpin-all");
    await allDialog.getByTestId("profile-security-tpin-all-input").fill(tpin);
    await allDialog.getByTestId("profile-security-tpin-all-confirm").click();

    await expect(page).toHaveURL(/\/login$/);

    const oldCookieApi = await newGeoRequestContext({
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: { Cookie: cookieHeader },
    });
    try {
      const meAfter = await oldCookieApi.get(`${apiUrl()}/portal/auth/v1/me`);
      expect(meAfter.status()).toBe(401);
    } finally {
      await oldCookieApi.dispose();
    }
  } finally {
    await other.context.close();
  }
});
