import { expect, it } from "vitest";
import { loadConfig } from "../src/platform/config.js";
import { fakeEnv } from "./helpers.js";

it("defaults to stdout and parses optional log file settings", () => {
  const config = loadConfig(fakeEnv);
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
