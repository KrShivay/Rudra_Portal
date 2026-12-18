import { describe, expect, it } from "vitest";
import { loadSimulatorConfig } from "../src/core/simulator/config.js";
import { loadConfig } from "../src/platform/config.js";

const validBffEnv = {
  PORTAL_ORIGIN: "http://localhost:3000",
  DATABASE_URL: "postgres://bff:pass@127.0.0.1:5432/bff",
  REDIS_URL: "redis://:pass@127.0.0.1:6379",
  SESSION_PEPPER: "fake-local-session-pepper-at-least-32-characters",
  IDENTITY_PEPPER_V1: "fake-local-identity-pepper-at-least-32-characters",
  DATA_KEY_V1: "0000000000000000000000000000000000000000000000000000000000000000",
};

const validSimEnv = {
  SIM_DATABASE_URL: "postgres://sim:pass@127.0.0.1:5432/sim",
};

describe("Sentry config", () => {
  it("keeps Sentry disabled by default and validates optional SENTRY_* settings", () => {
    const bff = loadConfig(validBffEnv);
    expect(bff.SENTRY_DSN).toBeUndefined();
    expect(bff.SENTRY_ENVIRONMENT).toBeUndefined();
    expect(bff.SENTRY_TRACES_SAMPLE_RATE).toBe(0);

    const bffEmpty = loadConfig({
      ...validBffEnv,
      SENTRY_DSN: "",
      SENTRY_ENVIRONMENT: "  ",
      SENTRY_TRACES_SAMPLE_RATE: "",
    });
    expect(bffEmpty.SENTRY_DSN).toBeUndefined();
    expect(bffEmpty.SENTRY_ENVIRONMENT).toBeUndefined();
    expect(bffEmpty.SENTRY_TRACES_SAMPLE_RATE).toBe(0);

    const bffConfigured = loadConfig({
      ...validBffEnv,
      SENTRY_DSN: "https://key@sentry.local/1",
      SENTRY_ENVIRONMENT: "test",
      SENTRY_TRACES_SAMPLE_RATE: "0.25",
    });
    expect(bffConfigured.SENTRY_DSN).toBe("https://key@sentry.local/1");
    expect(bffConfigured.SENTRY_ENVIRONMENT).toBe("test");
    expect(bffConfigured.SENTRY_TRACES_SAMPLE_RATE).toBe(0.25);

    expect(() => loadConfig({ ...validBffEnv, SENTRY_DSN: "not-a-url" })).toThrow();
    expect(() => loadConfig({ ...validBffEnv, SENTRY_TRACES_SAMPLE_RATE: "1.5" })).toThrow();

    const sim = loadSimulatorConfig(validSimEnv);
    expect(sim.SENTRY_DSN).toBeUndefined();
    expect(sim.SENTRY_TRACES_SAMPLE_RATE).toBe(0);
    expect(() => loadSimulatorConfig({ ...validSimEnv, SENTRY_DSN: "ftp://bad" })).toThrow();
  });
});
