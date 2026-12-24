import { readdirSync, readFileSync } from "node:fs";
import Fastify from "fastify";
import { expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { appendAudit, type AuditEvent } from "../src/platform/audit.js";
import type { Database } from "../src/platform/db.js";
import { auditLog } from "../src/platform/db-schema.js";
import { ApplicationError } from "../src/platform/errors.js";
import { createKeyring } from "../src/platform/keyring.js";
import { registerMetrics } from "../src/platform/metrics.js";
import { unseal } from "../src/platform/sealed.js";
import { classifySecurityEvent, securityActions } from "../src/platform/security-events.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

it("maps only reviewed audit actions emitted by BFF source", () => {
  const src = new URL("../src/", import.meta.url);
  const source = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && file !== "platform/security-events.ts")
    .map((file) => readFileSync(new URL(file, src), "utf8"))
    .join("\n");
  for (const action of securityActions.keys()) expect(source).toContain(JSON.stringify(action));
});

it.each([
  ["auth.login.denied", { reason: "INVALID_CREDENTIALS" }, "auth_denied"],
  ["auth.login.denied", { reason: "INVALID_CREDENTIALS", justLocked: true }, "lockout"],
  ["auth.login.denied", { reason: "ACCOUNT_LOCKED" }, "lockout"],
  ["auth.login.denied", { reason: "temporary_expired" }, "temporary_expired"],
  ["auth.factor.denied", { reason: "PIN_LOCKED" }, "lockout"],
  ["auth.factor.denied", { reason: "PIN_INVALID" }, "auth_denied"],
  ["auth.factor.denied", { reason: "OTP_LIMIT_REACHED" }, "otp_limit"],
  ["auth.request.denied", { code: "WEAK_PASSWORD" }, "weak_password"],
  ["auth.request.denied", { code: "INTERNAL_ERROR" }, undefined],
  ["auth.otp.limit", {}, "otp_limit"],
  ["transaction.tpin.rejected", { reason: "invalid" }, "step_up_failed"],
  ["transaction.tpin.rejected", { reason: "locked" }, "lockout"],
  ["auth.sessions.revoke.denied", { reason: "TPIN_INVALID" }, "step_up_failed"],
  ["auth.sessions.revoke.denied", { reason: "TPIN_LOCKED" }, "lockout"],
  ["auth.sessions.revoked", { scope: "all" }, "session_revoked_all"],
  ["auth.sessions.revoked", { scope: "others" }, undefined],
  ["auth.recovery.reset", {}, "credential_reset"],
  ["data.unseal_failed", {}, "integrity_failure"],
  ["auth.login.accepted", {}, undefined],
  ["__proto__", {}, undefined],
] as const)("classifies %s with metadata %j as %s", (action, meta, category) => {
  expect(classifySecurityEvent(action, meta)).toBe(category);
});

it("counts completed audit inserts and rethrows failed inserts", async () => {
  const app = Fastify();
  try {
    const { countSecurityEvent } = registerMetrics(app);
    const count = vi.fn(countSecurityEvent);
    const logger = { warn: vi.fn() };
    const values = vi.fn().mockResolvedValue(undefined);
    const insert = vi.fn(() => ({ values }));
    const database = { db: { insert } } as unknown as Database;
    const event: AuditEvent = {
      requestId: "private-request",
      ip: "192.0.2.10",
      action: "auth.login.denied",
      meta: { reason: "ACCOUNT_LOCKED", mobile: "private-mobile" },
    };

    const write = appendAudit(database, event, count, logger);
    expect(count).not.toHaveBeenCalled();
    await write;
    expect(insert).toHaveBeenCalledWith(auditLog);
    expect(values).toHaveBeenCalledWith(event);
    expect(count).toHaveBeenCalledExactlyOnceWith("lockout");
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      { security: true, category: "lockout", action: event.action },
      "Security audit event",
    );

    await appendAudit(database, { ...event, action: "private-action" }, count, logger);
    expect(count).toHaveBeenCalledTimes(1);
    const error = new Error("Audit insert failed");
    values.mockRejectedValueOnce(error);
    await expect(appendAudit(database, event, count, logger)).rejects.toBe(error);
    expect(logger.warn).toHaveBeenCalledTimes(1);

    const { body } = await app.inject("/metrics");
    expect(body).toContain('bff_security_events_total{category="lockout",outcome="denied"} 1');
    expect(body).toContain(
      'bff_security_events_total{category="audit_write_failed",outcome="failure"} 1',
    );
    expect(body).not.toMatch(/private-|192\.0\.2\.10/);
  } finally {
    await app.close();
  }
});

it("audits sealed-data failures and OTP limits that lack a dedicated factor audit", async () => {
  const config = { ...testConfig(), DATA_KEY_V1: "00".repeat(32) };
  const { redis } = memoryRedis(config);
  const audit = vi.fn().mockResolvedValue(undefined);
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    authAudit: audit,
  });
  try {
    app.get("/portal/test-unseal", async () =>
      unseal(createKeyring(config), `1.${Buffer.alloc(28).toString("base64")}`),
    );
    app.get("/portal/test-otp-limit", async () => {
      throw new ApplicationError(429, "OTP_LIMIT_REACHED", "OTP limit reached", {
        reason: "TEST_OTP_LIMIT_REACHED",
      });
    });
    const unsealResponse = await app.inject("/portal/test-unseal");
    expect(unsealResponse.statusCode).toBe(500);
    expect(unsealResponse.json().code).toBe("INTERNAL_ERROR");
    const otpResponse = await app.inject("/portal/test-otp-limit");
    expect(otpResponse.statusCode).toBe(429);
    expect(otpResponse.json().code).toBe("OTP_LIMIT_REACHED");
    expect(audit.mock.calls.map(([event]) => event.action)).toEqual([
      "data.unseal_failed",
      "auth.otp.limit",
    ]);
  } finally {
    await app.close();
    redis.disconnect();
  }
});
