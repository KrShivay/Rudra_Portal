import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

const sizes = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

export default defineConfig({
  testDir: "./visual",
  testMatch: ["*.spec.ts"],
  timeout: 60_000,
  workers: process.env.E2E_TARGET === "local-deploy" ? 1 : 2,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: "http://127.0.0.1:4200",
    reducedMotion: "reduce",
  },
  projects: Object.entries(sizes).flatMap(([size, viewport]) =>
    (["light", "dark"] as const).map((colorScheme) => ({
      name: `${size}-${colorScheme}`,
      use: { viewport, colorScheme },
    })),
  ),
  webServer: [
    {
      name: "Shell",
      command: "pnpm --filter @rd/shell dev",
      url: "http://127.0.0.1:4200/config.json",
    },
    {
      name: "Dashboard",
      command: "pnpm --filter @rd/dashboard dev",
      url: "http://127.0.0.1:4201/mf-manifest.json",
    },
    {
      name: "Credit",
      command: "pnpm --filter @rd/credit dev",
      url: "http://127.0.0.1:4202/mf-manifest.json",
    },
    {
      name: "Recharge",
      command: "pnpm --filter @rd/recharge dev",
      url: "http://127.0.0.1:4203/mf-manifest.json",
    },
    {
      name: "BBPS",
      command: "pnpm --filter @rd/bbps dev",
      url: "http://127.0.0.1:4204/mf-manifest.json",
    },
    {
      name: "DMT",
      command: "pnpm --filter @rd/dmt dev",
      url: "http://127.0.0.1:4205/mf-manifest.json",
    },
    {
      name: "AePS",
      command: "pnpm --filter @rd/aeps dev",
      url: "http://127.0.0.1:4206/mf-manifest.json",
    },
    {
      name: "Settlement",
      command: "pnpm --filter @rd/settlement dev",
      url: "http://127.0.0.1:4207/mf-manifest.json",
    },
    {
      name: "PG",
      command: "pnpm --filter @rd/pg dev",
      port: 4209,
      reuseExistingServer: !process.env.CI,
    },
    {
      name: "Insurance",
      command: "pnpm --filter @rd/insurance dev",
      url: "http://127.0.0.1:4210/mf-manifest.json",
    },
    {
      name: "Cash collection",
      command: "pnpm --filter @rd/cms dev",
      url: "http://127.0.0.1:4211/mf-manifest.json",
    },
    {
      name: "Network transfers",
      command: "pnpm --filter @rd/network dev",
      url: "http://127.0.0.1:4212/mf-manifest.json",
    },
    {
      name: "Devices",
      command: "pnpm --filter @rd/devices dev",
      url: "http://127.0.0.1:4213/mf-manifest.json",
    },
    {
      name: "Registration",
      command: "pnpm --filter @rd/registration dev",
      url: "http://127.0.0.1:4214/mf-manifest.json",
    },
    {
      name: "UPI",
      command: "pnpm --filter @rd/upi dev",
      url: "http://127.0.0.1:4208/mf-manifest.json",
    },
  ].map((server) => ({ ...server, cwd: resolve(__dirname, ".."), timeout: 120_000 })),
});
