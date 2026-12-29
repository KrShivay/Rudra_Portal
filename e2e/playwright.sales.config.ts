import { defineConfig } from "@playwright/test";
import { salesOrigin } from "./support/local-deploy";

if (process.env.E2E_TARGET !== "local-deploy") {
  throw new Error("Run this config with E2E_TARGET=local-deploy");
}

export default defineConfig({
  testDir: "./sales",
  timeout: 120_000,
  workers: 1,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: salesOrigin(),
    browserName: "chromium",
    headless: true,
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  },
});
