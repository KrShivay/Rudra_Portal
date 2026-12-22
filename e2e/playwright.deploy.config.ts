import { defineConfig } from "@playwright/test";
import { baseUrl } from "./support/helpers";

if (process.env.E2E_TARGET !== "local-deploy")
  throw new Error("Run this config with pnpm test:deploy:local");

export default defineConfig({
  testDir: "./deploy",
  globalSetup: "./support/global-setup.ts",
  timeout: 60_000,
  workers: 1,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: baseUrl(),
    ignoreHTTPSErrors: true,
  },
});
