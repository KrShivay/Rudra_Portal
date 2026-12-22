import { expect, test } from "@playwright/test";
import { geoHeaders } from "../support/geo";
import { apiUrl, fixtures, resetFixtures, solveCaptcha } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";

test("reads a seeded wallet reversal and commission from the dashboard", async ({
  page,
  request,
}) => {
  await resetFixtures();
  const secrets = await localSecrets("fixtures.env.enc");
  const password = secrets.TEST_FIXTURE_PASSWORD;
  const pin = secrets.TEST_FIXTURE_PIN;
  if (!password || !pin) throw new Error("Missing local test fixture credentials");
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(fixtures.ready);
  await page.getByLabel(/^Password\b/).fill(password);
  const captcha = page.getByText("Captcha challenge:", { exact: false });
  await expect(captcha).toContainText(/\d+ \+ \d+/);
  const challenge = (await captcha.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Use sign-in PIN", exact: true }).click();
  await page.getByLabel(/^Sign-in PIN\b/).fill(pin);
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(
    page.getByTestId("home-header").getByRole("heading", { name: "Home", exact: true, level: 1 }),
  ).toBeVisible();
  const profile = await page.request.get(`${apiUrl()}/v1/me`, { headers: geoHeaders() });
  expect(profile.ok()).toBe(true);
  const { id: agentId } = await profile.json();
  const seed = await request.post("http://127.0.0.1:3201/_sim/dashboard/seed", {
    data: { agentId },
  });
  expect(seed.status()).toBe(204);

  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  await expect
    .poll(async () => {
      const response = await page.request.get(`${apiUrl()}/v1/refunds`, {
        headers: geoHeaders(),
        params: { from: today, to: today, status: "reversed" },
      });
      return response.ok() ? (await response.json()).items.length : 0;
    })
    .toBeGreaterThan(0);

  const main = page.getByRole("main");
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Refunds", exact: true })
    .click();
  const refund = main
    .getByTestId("refunds-list")
    .getByTestId(/^refunds-row-/)
    .and(main.locator('[data-status="reversed"]'))
    .first();
  await refund.getByTestId(/^refunds-details-/).click();
  const drawer = page.getByTestId("refund-details");
  await expect(drawer.getByText(/^SIM-RF-/)).toBeVisible();
  await expect(drawer.getByText("Credited to wallet (IST)", { exact: true })).toBeVisible();
  await drawer.getByTestId("refund-details-close").click();

  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "My commission", exact: true })
    .click();
  await expect(main.getByTestId("commission-slabs-bbps")).toBeVisible();
  const serviceEarnings = main.getByTestId("commission-earnings-list");
  await expect(serviceEarnings.getByTestId("commission-earnings-row-bbps")).toContainText(
    // Seeded BBPS commission grows as other suites pay bills today, so check the format only.
    /₹[1-9][\d,]*\.\d{2}/,
  );
  await main.getByTestId("commission-range-tab-thisMonth").click();
  await expect(serviceEarnings.getByTestId("commission-earnings-row-bbps")).toBeVisible();
});
