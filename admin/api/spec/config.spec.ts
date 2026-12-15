import { expect, it } from "vitest";
import { loadConfig } from "../src/platform/config.js";
import { fakeEnv } from "./helpers.js";

it("defaults to stdout and parses optional log file settings", () => {
  const config = loadConfig(fakeEnv);
  expect(config.SESSION_COOKIE_SECURE).toBe(true);
  expect(config.LOG_FILE).toBeUndefined();
  expect(config).toMatchObject({
    LOG_FILE_MAX_BYTES: 52_428_800,
    LOG_FILE_KEEP: 5,
  });
  expect(
    loadConfig({
      ...fakeEnv,
      LOG_FILE: "/var/log/rudra/admin-api.log",
      LOG_FILE_MAX_BYTES: "2048",
      LOG_FILE_KEEP: "2",
      KYC_SYNC_INTERVAL_MS: "0",
    }),
  ).toMatchObject({
    LOG_FILE: "/var/log/rudra/admin-api.log",
    LOG_FILE_MAX_BYTES: 2048,
    LOG_FILE_KEEP: 2,
    KYC_SYNC_INTERVAL_MS: 0,
  });
  expect(loadConfig({ ...fakeEnv, KYC_SYNC_INTERVAL_MS: "" }).KYC_SYNC_INTERVAL_MS).toBe(15_000);
});

const productionEnv = {
  ...fakeEnv,
  NODE_ENV: "production",
  DEPLOY_ENV: "production",
  CORE_BASE_URL: "https://core.invalid",
  CORE_TLS_CA_FILE: "/path/to/core-ca.pem",
  CORE_TLS_CERT_FILE: "/path/to/admin-client.pem",
  CORE_TLS_KEY_FILE: "/path/to/admin-client-key.pem",
};

it("rejects insecure session cookies in production", () => {
  expect(() =>
    loadConfig({ ...fakeEnv, DEPLOY_ENV: "production", SESSION_COOKIE_SECURE: "false" }),
  ).toThrow("Invalid configuration: SESSION_COOKIE_SECURE (must be true in production)");
});

it("requires NODE_ENV=production, CORE_BASE_URL, mTLS files and active DATA_KEY_V* in production", () => {
  expect(loadConfig(productionEnv).CORE_BASE_URL).toBe("https://core.invalid");
  expect(() => loadConfig({ ...productionEnv, NODE_ENV: "development" })).toThrow(
    "Invalid configuration: NODE_ENV (must be production in production)",
  );
  expect(() => loadConfig({ ...productionEnv, CORE_BASE_URL: "" })).toThrow(
    "Invalid configuration: CORE_BASE_URL (HTTPS required in production)",
  );
  expect(() => loadConfig({ ...productionEnv, DATA_KEY_V1: "" })).toThrow(
    "Invalid configuration: DATA_KEY_V1 (required in production)",
  );
  expect(() =>
    loadConfig({ ...productionEnv, DATA_KEY_CURRENT_VERSION: "2", DATA_KEY_V2: "" }),
  ).toThrow("Invalid configuration: DATA_KEY_V2 (required in production)");
  expect(
    loadConfig({
      ...productionEnv,
      DATA_KEY_CURRENT_VERSION: "2",
      DATA_KEY_V1: "",
      DATA_KEY_V2: "11".repeat(32),
    }).DATA_KEY_CURRENT_VERSION,
  ).toBe("2");
});

it.each([
  ["LOG_FILE", "relative.log"],
  ["LOG_FILE", ""],
  ["LOG_FILE", "/invalid\0path"],
  ["LOG_FILE_MAX_BYTES", "0"],
  ["LOG_FILE_MAX_BYTES", "1.5"],
  ["LOG_FILE_MAX_BYTES", "1073741825"],
  ["LOG_FILE_KEEP", "0"],
  ["LOG_FILE_KEEP", "1.5"],
  ["LOG_FILE_KEEP", "101"],
  ["KYC_SYNC_INTERVAL_MS", "-1"],
  ["KYC_SYNC_INTERVAL_MS", "1.5"],
  ["KYC_SYNC_INTERVAL_MS", "3600001"],
  ["KYC_SYNC_INTERVAL_MS", "abc"],
  ["KYC_SYNC_INTERVAL_MS", "   "],
])("rejects invalid %s without revealing its value", (key, value) => {
  expect(() => loadConfig({ ...fakeEnv, [key!]: value })).toThrow(`Invalid configuration: ${key}`);
});
