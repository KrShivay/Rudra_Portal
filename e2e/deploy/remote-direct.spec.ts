import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { baseUrl, fixtures, solveCaptcha } from "../support/helpers";

const dashboardOrigin = process.env.E2E_DASHBOARD_URL || "https://dashboard.v2.localhost:8443";
const creditOrigin = process.env.E2E_CREDIT_URL || "https://credit.v2.localhost:8443";
const bbpsOrigin = process.env.E2E_BBPS_URL || "https://bbps.v2.localhost:8443";
const aepsOrigin = process.env.E2E_AEPS_URL || "https://aeps.v2.localhost:8443";
const dmtOrigin = process.env.E2E_DMT_URL || "https://dmt.v2.localhost:8443";
const rechargeOrigin = process.env.E2E_RECHARGE_URL || "https://recharge.v2.localhost:8443";
const portalOrigin = new URL(baseUrl()).origin;
const heading = "Open the agent portal";
const button = "Go to the agent portal";
const csp =
  "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const sizes = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

for (const [size, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`direct visit at ${size} size in ${colorScheme} mode`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const response = await page.goto(dashboardOrigin);
      expect(response?.status()).toBe(200);
      expect(response?.headers()["cache-control"]).toBe("no-cache");
      expect(response?.headers()["content-security-policy"]).toBe(csp);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await expect(page.getByRole("link", { name: button })).toHaveAttribute("href", portalOrigin);
      await expect(page.locator("script")).toHaveCount(0);
      await expect(page.locator("html")).toHaveCSS("color-scheme", colorScheme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width,
      );
      await page.screenshot({
        path: join(
          __dirname,
          "../visual/__screens__",
          `${size}-${colorScheme}`,
          "remote-direct.png",
        ),
        animations: "disabled",
      });
    });
  }
}

for (const [remote, origin] of Object.entries({
  dashboard: dashboardOrigin,
  credit: creditOrigin,
  recharge: rechargeOrigin,
  dmt: dmtOrigin,
  aeps: aepsOrigin,
})) {
  test(`${remote} index and unknown paths serve the same static page`, async ({
    page,
    request,
  }) => {
    const root = await request.get(origin);
    const index = await request.get(new URL("/index.html", origin).href);
    expect(root.status()).toBe(200);
    expect(index.status()).toBe(200);
    expect(index.headers()["cache-control"]).toBe("no-cache");
    expect(index.headers()["content-security-policy"]).toBe(csp);
    const html = await root.text();
    expect(await index.text()).toBe(html);
    const missing = await page.goto(new URL("/anything", origin).href);
    expect(missing?.status()).toBe(404);
    expect(missing?.headers()["cache-control"]).toBe("no-cache");
    expect(missing?.headers()["content-security-policy"]).toBe(csp);
    expect(await missing?.text()).toBe(html);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByRole("link", { name: button })).toHaveAttribute("href", portalOrigin);
    await expect(page.locator("script")).toHaveCount(0);
  });
}

test("portal does not serve the old dashboard manifest URL", async ({ request }) => {
  const response = await request.get("/remotes/dashboard/mf-manifest.json");
  const contentType = response.headers()["content-type"] ?? "";
  expect(response.status() === 404 || contentType.includes("text/html")).toBe(true);
  expect(contentType).not.toContain("application/json");
});

test("portal sign-in loads dashboard home from the dashboard origin", async ({ page }) => {
  const [manifest] = await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.origin === new URL(dashboardOrigin).origin &&
        /^\/releases\/dashboard\/[^/]+\/mf-manifest\.json$/.test(url.pathname)
      );
    }),
    (async () => {
      await page.goto("/login");
      await page.getByLabel("Mobile number").fill(fixtures.ready);
      await page.getByLabel(/^Password\b/).fill(process.env.TEST_FIXTURE_PASSWORD!);
      const question = page.getByText("Captcha challenge:", { exact: false });
      await expect(question).toContainText(/\d+ \+ \d+/);
      const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
      await page.getByLabel("Captcha answer").fill(solveCaptcha(challenge));
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("button", { name: "Use sign-in PIN" }).click();
      await expect(page.getByRole("heading", { name: "Verify sign-in PIN" })).toBeVisible();
      await page.getByLabel(/^Sign-in PIN\b/).fill(process.env.TEST_FIXTURE_PIN!);
      await page.getByRole("button", { name: "Verify", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Home", exact: true, level: 1 }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Wallet balance", exact: true }),
      ).toBeVisible();
    })(),
  ]);
  expect(manifest.ok()).toBe(true);
  expect(manifest.headers()["access-control-allow-origin"]).toBe(portalOrigin);
});
