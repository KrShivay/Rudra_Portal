import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
export default defineConfig({
  testDir: ".",
  testMatch: "frontend.smoke.spec.ts",
  timeout: 60_000,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: "http://127.0.0.1:4200",
    headless: true,
  },
  webServer: {
    command: "pnpm start:v2",
    cwd: resolve(__dirname, ".."),
    url: "http://127.0.0.1:4200",
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
