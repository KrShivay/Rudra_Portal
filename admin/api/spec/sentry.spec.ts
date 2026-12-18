import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config.js";

const validAdminEnv = {
  ADMIN_WEB_ORIGIN: "https://admin.v2.localhost:8443",
  DATABASE_URL: "postgres://admin_app:pass@127.0.0.1:5432/bff",
  REDIS_URL: "redis://:pass@127.0.0.1:6379",
  ADMIN_SESSION_PEPPER: "fake-admin-session-pepper-development-only",
  IDENTITY_PEPPER_V1: "fake-local-identity-pepper-at-least-32-characters",
};

describe("Admin API Sentry config", () => {
  it("keeps Sentry disabled by default and validates optional SENTRY_* settings", () => {
    const cfg = loadConfig(validAdminEnv);
    expect(cfg.SENTRY_DSN).toBeUndefined();
    expect(cfg.SENTRY_ENVIRONMENT).toBeUndefined();
    expect(cfg.SENTRY_TRACES_SAMPLE_RATE).toBe(0);

    const configured = loadConfig({
      ...validAdminEnv,
      SENTRY_DSN: "https://key@sentry.local/2",
      SENTRY_ENVIRONMENT: "production",
      SENTRY_TRACES_SAMPLE_RATE: "0.1",
    });
    expect(configured.SENTRY_DSN).toBe("https://key@sentry.local/2");
    expect(configured.SENTRY_ENVIRONMENT).toBe("production");
    expect(configured.SENTRY_TRACES_SAMPLE_RATE).toBe(0.1);

    expect(() => loadConfig({ ...validAdminEnv, SENTRY_DSN: "invalid" })).toThrow();
    expect(() => loadConfig({ ...validAdminEnv, SENTRY_TRACES_SAMPLE_RATE: "-0.1" })).toThrow();
  });
});
