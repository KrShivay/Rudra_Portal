// Local: pnpm test:v2:auth (Docker, Node 22 and installed workspace dependencies required).
// Server: E2E_TARGET=test-server E2E_BASE_URL=https://portal.example
// E2E_API_URL=https://api.example E2E_INBOX_SSH=user@host and fixture credentials.
// Import test from support/fixtures for the local real-API runtime config.
import { defineConfig } from "@playwright/test";
import { baseUrl } from "./support/helpers";

export default defineConfig({
  testDir: "./auth",
  globalSetup: "./support/global-setup.ts",
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: baseUrl(),
    headless: true,
    ignoreHTTPSErrors: process.env.E2E_TARGET === "local-deploy",
  },
});
