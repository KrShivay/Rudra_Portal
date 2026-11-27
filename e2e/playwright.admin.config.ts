import { defineConfig } from "@playwright/test";
import { adminOrigin } from "./support/local-deploy";

export default defineConfig({
  testDir: "./admin",
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL: adminOrigin(),
    headless: true,
    ignoreHTTPSErrors: process.env.E2E_TARGET === "local-deploy",
  },
});
