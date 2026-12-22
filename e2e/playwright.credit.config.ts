import { defineConfig } from "@playwright/test";
import { baseUrl } from "./support/helpers";

if (process.env.E2E_TARGET !== "local-deploy")
  throw new Error("Run this config with E2E_TARGET=local-deploy");

const sizes = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

export default defineConfig({
  testDir: "./credit",
  timeout: 120_000,
  workers: 1,
  use: {
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ["geolocation"],
    baseURL: baseUrl(),
    browserName: "chromium",
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
  },
  projects: Object.entries(sizes).flatMap(([size, viewport]) =>
    (["light", "dark"] as const).map((colorScheme) => ({
      name: `${size}-${colorScheme}`,
      use: { viewport, colorScheme },
      grep:
        size === "mobile"
          ? /@agent-visual/
          : colorScheme === "dark"
            ? /@(?:agent|staff)-visual/
            : undefined,
    })),
  ),
});
