import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/platform/config.js";
import {
  assertTestAuth,
  assertTestAuthHost,
  TEST_AUTH_HOST_MARKER,
  testEmailSender,
  testInboxSender,
  withApplicantMobiles,
  applicantTestEmail,
  applicantTestMobile,
} from "../src/modules/test-auth/test-auth.js";
import { fakeEnv, testConfig } from "./helpers.js";

describe("test-server auth gates", () => {
  it("rejects TEST_AUTH_ENABLED outside DEPLOY_ENV=test", () => {
    for (const DEPLOY_ENV of ["local", "production"])
      expect(() => loadConfig({ ...fakeEnv, DEPLOY_ENV, TEST_AUTH_ENABLED: "true" })).toThrow(
        "Invalid configuration: TEST_AUTH_ENABLED",
      );
    const config = loadConfig({ ...fakeEnv, DEPLOY_ENV: "test", TEST_AUTH_ENABLED: "true" });
    expect(() => assertTestAuth(config)).not.toThrow();
    expect(() => assertTestAuth(testConfig())).toThrow("Test auth requires");
  });
  it("requires the host marker for production-mode test auth", () => {
    const config = {
      ...testConfig(),
      NODE_ENV: "production" as const,
      DEPLOY_ENV: "test" as const,
      TEST_AUTH_ENABLED: true,
    };
    const exists = vi.fn().mockReturnValue(false);
    expect(() => assertTestAuthHost(config, exists)).toThrow(TEST_AUTH_HOST_MARKER);
    expect(exists).toHaveBeenCalledWith(TEST_AUTH_HOST_MARKER);
    expect(() => assertTestAuthHost(config, () => true)).not.toThrow();
    expect(() => assertTestAuthHost({ ...config, TEST_AUTH_ENABLED: false }, exists)).not.toThrow();
  });
  it("reads an overridden marker once at module startup", async () => {
    vi.stubEnv("TEST_AUTH_HOST_MARKER", "/tmp/fictional-test-auth-marker");
    try {
      vi.resetModules();
      const module = await import("../src/modules/test-auth/test-auth.js");
      vi.stubEnv("TEST_AUTH_HOST_MARKER", "/tmp/changed-after-startup");
      const exists = vi.fn().mockReturnValue(false);
      const config = {
        ...testConfig(),
        NODE_ENV: "production" as const,
        DEPLOY_ENV: "test" as const,
        TEST_AUTH_ENABLED: true,
      };
      expect(() => module.assertTestAuthHost(config, exists)).toThrow(
        "/tmp/fictional-test-auth-marker",
      );
      expect(exists).toHaveBeenCalledWith("/tmp/fictional-test-auth-marker");
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
  it("refuses non-fixture delivery without touching the inbox", async () => {
    const inbox = { deliver: vi.fn(), take: vi.fn(), clear: vi.fn() };
    const sender = testInboxSender(inbox, async (mobile) => mobile === "9999000002");
    await expect(sender.send("9000000001", "123456", "id")).rejects.toMatchObject({
      status: 503,
    });
    expect(inbox.deliver).not.toHaveBeenCalled();
    await sender.send("9999000002", "123456", "id");
    expect(inbox.deliver).toHaveBeenCalledWith("9999000002", "id", "123456");
  });
  it("limits applicant delivery to the fictional ranges and the test environment", async () => {
    expect(applicantTestMobile.test("9999100001")).toBe(true);
    for (const mobile of ["9999000002", "9876543210", "99991000012", "9999200001"])
      expect(applicantTestMobile.test(mobile)).toBe(false);
    expect(applicantTestEmail.test("ravi.test@example.test")).toBe(true);
    for (const email of ["a@example.com", "a@example.test.org", "a b@example.test"])
      expect(applicantTestEmail.test(email)).toBe(false);
    const lookup = vi.fn().mockResolvedValue(false);
    const allowed = withApplicantMobiles(lookup);
    expect(await allowed("9999100001")).toBe(true);
    expect(lookup).not.toHaveBeenCalled();
    expect(await allowed("9876543210")).toBe(false);
    const inbox = { deliver: vi.fn(), take: vi.fn(), clear: vi.fn() };
    expect(() => testEmailSender(testConfig(), inbox)).toThrow("Test auth requires");
    const config = { ...testConfig(), DEPLOY_ENV: "test" as const, TEST_AUTH_ENABLED: true };
    const sender = testEmailSender(config, inbox);
    await expect(sender.send("a@gmail.com", "123456", "id", "9999100001")).rejects.toMatchObject({
      status: 503,
    });
    expect(inbox.deliver).not.toHaveBeenCalled();
    await sender.send("A@Example.test", "123456", "id", "9999100001");
    expect(inbox.deliver).toHaveBeenCalledWith("email:a@example.test", "id", "123456");
  });
});
