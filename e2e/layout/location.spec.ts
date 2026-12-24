import { expect, test } from "@playwright/test";
import { geoHeaders } from "../support/geo";
import { apiUrl, fixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { signInAgent } from "../support/session";

test.describe("location gate", () => {
  test("blocks sign-in when geolocation is denied, but keeps legal pages open", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      permissions: [],
    });
    const page = await context.newPage();
    try {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "geolocation", {
          value: {
            watchPosition: (_ok: PositionCallback, err?: PositionErrorCallback) => {
              queueMicrotask(() =>
                err?.({
                  code: 1,
                  message: "Permission denied",
                  PERMISSION_DENIED: 1,
                  POSITION_UNAVAILABLE: 2,
                  TIMEOUT: 3,
                } as GeolocationPositionError),
              );
              return 1;
            },
            clearWatch: () => {},
          },
          configurable: true,
        });
      });

      await page.goto("/login");
      await expect(page.getByTestId("location-gate")).toBeVisible();
      await expect(page.getByTestId("location-gate-status-denied")).toBeVisible();
      await expect(page.getByTestId("location-gate-steps")).toBeVisible();
      await expect(page.getByTestId("location-gate-retry")).toBeVisible();

      await page.goto("/legal/privacy");
      await expect(page.getByTestId("location-gate")).toHaveCount(0);
      await expect(page.getByTestId("legal-back")).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("attaches X-Geo header to BFF requests when geolocation is granted", async ({ page }) => {
    const geoHeaders: string[] = [];
    page.on("request", (request) => {
      const geo = request.headers()["x-geo"];
      if (geo && request.url().includes("/portal/")) {
        geoHeaders.push(geo);
      }
    });

    await page.goto("/login");
    await expect(page.getByTestId("signin-submit")).toBeVisible();
    await expect(page.getByTestId("location-gate")).toHaveCount(0);

    expect(geoHeaders.length).toBeGreaterThan(0);
    for (const value of geoHeaders) {
      expect(value).toMatch(
        /^-?\d+(?:\.\d{1,6})?,-?\d+(?:\.\d{1,6})?,\d+,\d+,(precise|approximate)$/,
      );
    }
  });

  test("rejects API-only authenticated request without X-Geo (428) and accepts it with X-Geo", async ({
    page,
  }) => {
    const credentials = await localSecrets("fixtures.env.enc");
    await signInAgent(page, credentials, fixtures.ready);

    const missing = await page.request.get(`${apiUrl()}/portal/auth/v1/me`);
    expect(missing.status()).toBe(428);
    expect(await missing.json()).toMatchObject({ code: "LOCATION_REQUIRED" });

    const ok = await page.request.get(`${apiUrl()}/portal/auth/v1/me`, { headers: geoHeaders() });
    expect(ok.ok()).toBe(true);
  });
});
