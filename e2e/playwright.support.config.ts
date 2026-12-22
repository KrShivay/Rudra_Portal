import { defineConfig } from "@playwright/test";
import { baseUrl } from "./support/helpers";

if (process.env.E2E_TARGET !== "local-deploy")
  throw new Error("Run this config with E2E_TARGET=local-deploy");

export default defineConfig({
  testDir: "./support",
  testMatch: "support-flow.spec.ts",
  timeout: 120_000,
  workers: 1,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: baseUrl(),
    browserName: "chromium",
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  },
});
