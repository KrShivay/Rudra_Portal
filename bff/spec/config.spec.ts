import { describe, expect, it } from "vitest";
import { configSchema, loadConfig } from "../src/platform/config.js";
import { loadSettlementLimits } from "../src/config.js";
import { fakeEnv } from "./helpers.js";

const tlsFiles = {
  CORE_TLS_CA_FILE: "/path/to/core-ca.pem",
  CORE_TLS_CERT_FILE: "/path/to/bff-client.pem",
  CORE_TLS_KEY_FILE: "/path/to/bff-client-key.pem",
};
const logDefaults = {
  LOG_FILE_MAX_BYTES: 52_428_800,
  LOG_FILE_KEEP: 5,
};
const smtpEnv = {
  EMAIL_TRANSPORT: "smtp",
  SMTP_HOST: "smtp.example.test",
  EMAIL_FROM: "no-reply@example.test",
};
const productionCoreEnv = {
  ...fakeEnv,
  DEPLOY_ENV: "production",
  CORE_BASE_URL: "https://core.invalid",
  ...tlsFiles,
};

describe("configuration", () => {
  it("defaults settlement limits and validates optional overrides in paise", () => {
    expect(loadSettlementLimits({})).toEqual({
      minPaise: 10_000,
      impsMaxPaise: 50_000_000,
      neftMaxPaise: 100_000_000,
      dailyMaxPaise: 100_000_000,
    });
    expect(loadSettlementLimits({ SETTLEMENT_MIN_PAISE: "20000" }).minPaise).toBe(20_000);
    expect(() => loadSettlementLimits({ SETTLEMENT_DAILY_MAX_PAISE: "1.5" })).toThrow(
      "Invalid configuration: SETTLEMENT_DAILY_MAX_PAISE",
    );
    expect(() => loadSettlementLimits({ SETTLEMENT_IMPS_MAX_PAISE: "9999" })).toThrow(
      "Invalid configuration: SETTLEMENT_MIN_PAISE",
    );
  });
  it("accepts the documented keys and applies the P3a defaults", () => {
    expect(Object.keys(configSchema.shape).sort()).toEqual(
      Object.keys({ ...fakeEnv, ...tlsFiles, LOG_FILE: undefined, ...logDefaults }).sort(),
    );
    const config = loadConfig({
      ...fakeEnv,
      AUTH_LOCK_SECONDS: undefined,
      CAPTCHA_TTL_SECONDS: undefined,
      OTP_TTL_SECONDS: undefined,
      OTP_ATTEMPTS: undefined,
      OTP_FLOW_MAX_SENDS: undefined,
      OTP_FLOW_MAX_WRONG: undefined,
      OTP_FLOW_TTL_SECONDS: undefined,
      FACTOR_DAILY_LOCK_THRESHOLD: undefined,
      MONEY_COOLDOWN_SECONDS: undefined,
      ALERT_COALESCE_SECONDS: undefined,
      IDENTITY_PEPPER_CURRENT_VERSION: undefined,
      IDENTITY_PEPPER_V2: undefined,
    });
    expect(config).toMatchObject({
      AUTH_LOCK_THRESHOLD: 5,
      AUTH_LOCK_SECONDS: 3600,
      CAPTCHA_TTL_SECONDS: 300,
      OTP_TTL_SECONDS: 300,
      OTP_ATTEMPTS: 3,
      OTP_FLOW_MAX_SENDS: 3,
      OTP_FLOW_MAX_WRONG: 6,
      OTP_FLOW_TTL_SECONDS: 900,
      FACTOR_DAILY_LOCK_THRESHOLD: 3,
      MONEY_COOLDOWN_SECONDS: 21_600,
      ALERT_COALESCE_SECONDS: 900,
      IDENTITY_PEPPER_CURRENT_VERSION: "1",
      IDENTITY_PEPPER_V2: "",
      ONBOARDING_REDIRECT_ORIGINS: [],
    });
    expect("CORE_ADAPTER" in config || "STEP_UP_SECONDS" in config).toBe(false);
  });
  it("defaults to stdout and parses optional log file settings", () => {
    const config = loadConfig(fakeEnv);
    expect(config.LOG_FILE).toBeUndefined();
    expect(config).toMatchObject(logDefaults);
    expect(
      loadConfig({
        ...fakeEnv,
        LOG_FILE: "/var/log/rudra/bff.log",
        LOG_FILE_MAX_BYTES: "2048",
        LOG_FILE_KEEP: "2",
      }),
    ).toMatchObject({
      LOG_FILE: "/var/log/rudra/bff.log",
      LOG_FILE_MAX_BYTES: 2048,
      LOG_FILE_KEEP: 2,
    });
  });
  it("defaults to fake email, port 587 and optional STARTTLS", () => {
    expect(
      loadConfig({
        ...fakeEnv,
        EMAIL_TRANSPORT: undefined,
        SMTP_PORT: undefined,
        SMTP_SECURE: undefined,
      }),
    ).toMatchObject({ EMAIL_TRANSPORT: "fake", SMTP_PORT: 587, SMTP_SECURE: false });
  });
  it("requires SMTP in production mode except under test auth", () => {
    const env = { ...fakeEnv, NODE_ENV: "production", EMAIL_TRANSPORT: "fake" };
    expect(() => loadConfig(env)).toThrow(
      "Invalid configuration: EMAIL_TRANSPORT (SMTP required in production)",
    );
    expect(
      loadConfig({ ...env, DEPLOY_ENV: "test", TEST_AUTH_ENABLED: "true" }).EMAIL_TRANSPORT,
    ).toBe("fake");
    expect(loadConfig({ ...env, ...smtpEnv }).EMAIL_TRANSPORT).toBe("smtp");
  });
  it.each(["SMTP_HOST", "EMAIL_FROM"])("requires %s with SMTP", (key) => {
    expect(() => loadConfig({ ...fakeEnv, ...smtpEnv, [key]: " " })).toThrow(
      `Invalid configuration: ${key} (required for SMTP)`,
    );
  });
  it("requires SMTP credentials as a pair", () => {
    const env = { ...fakeEnv, ...smtpEnv };
    for (const credentials of [{ SMTP_USER: "sender" }, { SMTP_PASSWORD: "fictional-password" }]) {
      expect(() => loadConfig({ ...env, ...credentials })).toThrow(
        "Invalid configuration: SMTP_USER, SMTP_PASSWORD (configure both or neither)",
      );
    }
    expect(
      loadConfig({
        ...env,
        SMTP_USER: "sender",
        SMTP_PASSWORD: "fictional-password",
        SMTP_SECURE: "true",
      }),
    ).toMatchObject({
      SMTP_USER: "sender",
      SMTP_PASSWORD: "fictional-password",
      SMTP_SECURE: true,
    });
  });
  it("parses PG_REDIRECT_ORIGINS into origins and rejects paths", () => {
    expect(loadConfig(fakeEnv).PG_REDIRECT_ORIGINS).toEqual([]);
    expect(
      loadConfig({ ...fakeEnv, PG_REDIRECT_ORIGINS: "https://a.test, https://b.test:8443" })
        .PG_REDIRECT_ORIGINS,
    ).toEqual(["https://a.test", "https://b.test:8443"]);
    expect(() => loadConfig({ ...fakeEnv, PG_REDIRECT_ORIGINS: "https://a.test/pay" })).toThrow(
      "PG_REDIRECT_ORIGINS",
    );
  });
  it("requires an HTTPS Core URL in production", () => {
    expect(() =>
      loadConfig({ ...productionCoreEnv, CORE_BASE_URL: fakeEnv.CORE_BASE_URL }),
    ).toThrow("Invalid configuration: CORE_BASE_URL (HTTPS required in production)");
  });
  it.each(Object.keys(tlsFiles))("requires %s for Core mTLS in production", (key) => {
    expect(() => loadConfig({ ...productionCoreEnv, [key]: undefined })).toThrow(
      `Invalid configuration: ${key} (mTLS files required in production)`,
    );
  });
  it.each(Object.keys(tlsFiles))("rejects an empty %s in production", (key) => {
    expect(() => loadConfig({ ...productionCoreEnv, [key]: "" })).toThrow(
      `Invalid configuration: ${key} (mTLS files required in production)`,
    );
  });
  it("treats empty TLS paths as unset locally", () => {
    expect(
      loadConfig({
        ...fakeEnv,
        CORE_TLS_CA_FILE: "",
        CORE_TLS_CERT_FILE: "",
        CORE_TLS_KEY_FILE: "",
      }),
    ).toMatchObject({
      CORE_TLS_CA_FILE: undefined,
      CORE_TLS_CERT_FILE: undefined,
      CORE_TLS_KEY_FILE: undefined,
    });
  });
  it("accepts an HTTPS Core URL and all TLS paths in production", () => {
    expect(loadConfig(productionCoreEnv)).toMatchObject({
      CORE_BASE_URL: "https://core.invalid",
      ...tlsFiles,
    });
  });
  it.each(["local", "test"])("allows HTTP Core with no TLS files in %s", (deployEnv) => {
    expect(loadConfig({ ...fakeEnv, DEPLOY_ENV: deployEnv, NODE_ENV: "production" })).toMatchObject(
      {
        CORE_BASE_URL: "http://127.0.0.1:3201",
      },
    );
  });
  it("defaults the credit limits and rejects inverted or excessive ranges", () => {
    expect(
      loadConfig({ ...fakeEnv, CREDIT_MIN_PAISE: undefined, CREDIT_MAX_PAISE: undefined }),
    ).toMatchObject({ CREDIT_MIN_PAISE: 10_000, CREDIT_MAX_PAISE: 50_000_000 });
    expect(() => loadConfig({ ...fakeEnv, CREDIT_MAX_PAISE: "9999" })).toThrow(/CREDIT_MIN_PAISE/);
    expect(() => loadConfig({ ...fakeEnv, CREDIT_MAX_PAISE: "100000001" })).toThrow(
      /CREDIT_MAX_PAISE/,
    );
  });
  it("requires the selected identity pepper and permits retiring V1 when V2 is current", () => {
    const env = { ...fakeEnv, IDENTITY_PEPPER_CURRENT_VERSION: "2", IDENTITY_PEPPER_V1: undefined };
    expect(() => loadConfig(env)).toThrow("Invalid configuration: IDENTITY_PEPPER_V2");
    expect(loadConfig({ ...env, IDENTITY_PEPPER_V2: "v".repeat(32) }).IDENTITY_PEPPER_V1).toBe("");
  });
  it.each([
    [undefined, false],
    ["false", false],
    ["true", true],
    ["0", 0],
    ["1", 1],
    ["2", 2],
  ])("parses TRUST_PROXY=%s as %s", (value, expected) => {
    expect(loadConfig({ ...fakeEnv, TRUST_PROXY: value }).TRUST_PROXY).toBe(expected);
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
    ["TRUST_PROXY", "yes"],
    ["TRUST_PROXY", ""],
    ["TRUST_PROXY", "-1"],
    ["TRUST_PROXY", "1.5"],
    ["TRUST_PROXY", "9007199254740992"],
    ["DATABASE_URL", undefined],
    ["DATABASE_URL", "https://db.invalid"],
    ["REDIS_URL", "not-a-url"],
    ["SESSION_PEPPER", "short"],
    ["IDENTITY_PEPPER_V1", "short"],
    ["IDENTITY_PEPPER_V1", undefined],
    ["IDENTITY_PEPPER_V2", "short"],
    ["DATA_KEY_V1", "invalid"],
    ["PORTAL_ORIGIN", "*"],
    ["PORTAL_ORIGIN", "https://portal.invalid/path"],
    ["PORT", "70000"],
    ["DB_POOL_MAX", "0"],
    ["DB_STATEMENT_TIMEOUT_MS", "-1"],
    ["HOST", "0.0.0.0"],
    ["FACTOR_DAILY_LOCK_THRESHOLD", "0"],
    ["CAPTCHA_TTL_SECONDS", "601"],
    ["OTP_TTL_SECONDS", "301"],
    ["EMAIL_TRANSPORT", "http"],
    ["SMTP_PORT", "65536"],
    ["SMTP_SECURE", "yes"],
  ])("rejects invalid %s without revealing its value", (key, value) => {
    expect(() => loadConfig({ ...fakeEnv, [key!]: value })).toThrow(
      `Invalid configuration: ${key}`,
    );
  });
});
