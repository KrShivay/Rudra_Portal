import { test as base, expect } from "@playwright/test";
import { apiUrl } from "./helpers";

export const fixtureProofs = { pan: "ABCDE1234F", dob: "1990-01-01" };

// Auth specs import this test so the local shell talks to the real BFF.
export const test = base.extend({
  page: async ({ page }, use) => {
    if (!process.env.E2E_TARGET || process.env.E2E_TARGET === "local") {
      await page.route("**/config.json", async (route) => {
        await route.fulfill({
          json: {
            apiUrl: apiUrl(),
            remotes: { dashboard: "http://127.0.0.1:4201/mf-manifest.json" },
            flags: { mockApi: false },
          },
        });
      });
    }
    await use(page);
  },
});
export { expect };
