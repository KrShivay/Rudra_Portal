import { defineConfig } from "@playwright/test";
import { apiUrl } from "./support/helpers";

if (process.env.E2E_TARGET !== "local-deploy")
  throw new Error("Run this config with E2E_TARGET=local-deploy");

// API-only suite: request contexts against the BFF, no browser pages.
export default defineConfig({
  testDir: "./onboarding",
  timeout: 180_000,
  workers: 1,
  use: { baseURL: apiUrl(), ignoreHTTPSErrors: true },
});
