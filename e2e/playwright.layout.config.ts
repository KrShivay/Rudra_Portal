import { defineConfig } from "@playwright/test";
import { baseUrl } from "./support/helpers";

if (process.env.E2E_TARGET !== "local-deploy")
  throw new Error("Run this config with E2E_TARGET=local-deploy");

const mobileWidths = [320, 360, 390] as const;

export default defineConfig({
  testDir: "./layout",
  testMatch: ["layout.spec.ts", "location.spec.ts"],
  timeout: 180_000,
  workers: 1,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: baseUrl(),
    browserName: "chromium",
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
  },
  projects: [
    ...mobileWidths.map((width) => ({
      name: `mobile-${width}`,
      use: {
        viewport: { width, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    })),
    {
      name: "desktop-1280-text200",
      use: {
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
});
