import { defineConfig } from "@playwright/test";
import { adminOrigin } from "./support/local-deploy";

export default defineConfig({
  testDir: "./admin",
  timeout: 90_000,
  workers: 1,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: adminOrigin(),
    headless: true,
    ignoreHTTPSErrors: process.env.E2E_TARGET === "local-deploy",
  },
});
