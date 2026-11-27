import { readdirSync, readFileSync } from "node:fs";
import Fastify from "fastify";
import { expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { appendAudit, auditContext } from "../src/platform/audit.js";
import type { Database } from "../src/platform/db.js";
import { auditLog } from "../src/platform/db-schema.js";
import { registerMetrics } from "../src/platform/metrics.js";
import { createRedis } from "../src/platform/redis.js";
import { createSealer } from "../src/platform/sealed.js";
import {
  classifySecurityEvent,
  securityActions,
  securityEventSamples,
} from "../src/platform/security-events.js";
import { testConfig } from "./helpers.js";

it("maps only reviewed audit actions emitted by admin source", () => {
  const src = new URL("../src/", import.meta.url);
  const source = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && file !== "platform/security-events.ts")
    .map((file) => readFileSync(new URL(file, src), "utf8"))
    .join("\n");
  const agents = readFileSync(new URL("modules/agents/service.ts", src), "utf8");
  for (const action of securityActions.keys()) {
    if (action.startsWith("agent.") && action !== "agent.create") {
      // The repository prepends the namespace to the service's verbs.
      expect(source).toContain("`agent.${verb}`");
      const verb = action.slice("agent.".length);
      if (verb === "pin_reset" || verb === "tpin_reset") {
        expect(agents).toContain("`${factor}_reset`");
        expect(agents).toContain('factor: "pin" | "tpin"');
      } else {
        expect(agents).toContain(JSON.stringify(verb));
      }
    } else {
      expect(source).toContain(JSON.stringify(action));
    }
  }
});

it.each([
  ["auth.login", "INVALID_CREDENTIALS", "auth_denied"],
  ["auth.login", "ACCOUNT_LOCKED", "lockout"],
  ["auth.login", "temporary_expired", "temporary_expired"],
  ["auth.login", undefined, undefined],
  ["auth.password_change", "INVALID_CREDENTIALS", "auth_denied"],
  ["auth.password_change", "ACCOUNT_LOCKED", "lockout"],
  ["auth.password_change", "WEAK_PASSWORD", "weak_password"],
  ["auth.password_change", undefined, undefined],
  ["agent.password_reset", undefined, "credential_reset"],
  ["agent.pin_reset", undefined, "credential_reset"],
  ["agent.tpin_reset", undefined, "credential_reset"],
  ["agent.create", undefined, "privileged_change"],
  ["agent.activate", undefined, "privileged_change"],
  ["agent.entitlements_replace", undefined, "privileged_change"],
  ["agent.proofs_write", undefined, "privileged_change"],
  ["agent.money_cooldown_clear", undefined, "privileged_change"],
  ["bootstrap.created", undefined, "privileged_change"],
  ["user.create", undefined, "privileged_change"],
  ["user.update", "privileges_changed", "privileged_change"],
  ["user.update", undefined, undefined],
  ["credit.slip_view_failed", "integrity_check", "integrity_failure"],
  ["data.unseal_failed", undefined, "integrity_failure"],
  ["credit.slip_view", undefined, undefined],
  ["__proto__", undefined, undefined],
] as const)("classifies %s with reason %s as %s", (action, reason, category) => {
  expect(classifySecurityEvent(action, reason)).toBe(category);
});

it("counts completed audit inserts and rethrows failed inserts", async () => {
  const app = Fastify();
  try {
    registerMetrics(app);
    const warn = vi.spyOn(app.log, "warn");
    const values = vi.fn().mockResolvedValue(undefined);
    const insert = vi.fn(() => ({ values }));
    const db = { insert } as unknown as Database["db"];
    const actor = { id: "private-staff", role: "manager" } as const;
    const privilege = 'admin_security_events_total{category="privileged_change",outcome="success"}';
    const failure = 'admin_security_events_total{category="audit_write_failed",outcome="failure"}';
    const error = new Error("Audit insert failed");
    app.get("/write", async (request) => {
      const context = auditContext(request, actor);
      const write = appendAudit(db, context, "user.create", "private-target");
      expect(securityEventSamples()).toContain(`${privilege} 0`);
      await write;
      await appendAudit(db, context, "private-action");
      values.mockRejectedValueOnce(error);
      await expect(appendAudit(db, context, "user.create", "private-target")).rejects.toBe(error);
      return {};
    });

    expect((await app.inject({ url: "/write", remoteAddress: "192.0.2.10" })).statusCode).toBe(200);
    expect(insert).toHaveBeenCalledWith(auditLog);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin.user.create", actorId: actor.id, ip: "192.0.2.10" }),
    );
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      { security: true, category: "privileged_change", action: "admin.user.create" },
      "Security audit event",
    );
    const { body } = await app.inject("/metrics");
    expect(body).toContain(`${privilege} 1`);
    expect(body).toContain(`${failure} 1`);
    expect(body).not.toMatch(/private-|192\.0\.2\.10/);
  } finally {
    await app.close();
  }
});

it("audits sealed-data failures without changing the error response", async () => {
  const config = { ...testConfig(), DATA_KEY_V1: "00".repeat(32) };
  const redis = createRedis(config);
  const values = vi.fn().mockResolvedValue(undefined);
  const database = { db: { insert: () => ({ values }) } } as unknown as Database;
  const app = await buildApp(config, { database, redis });
  try {
    app.get("/v1/test-unseal", async () =>
      createSealer(config).unseal(`1.${Buffer.alloc(28).toString("base64")}`),
    );
    const response = await app.inject("/v1/test-unseal");
    expect(response.statusCode).toBe(500);
    expect(response.json().code).toBe("INTERNAL_ERROR");
    expect(values).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ action: "admin.data.unseal_failed" }),
    );
    const { body } = await app.inject("/metrics");
    expect(body).toContain(
      'admin_security_events_total{category="integrity_failure",outcome="failure"} 1',
    );
  } finally {
    await app.close();
    redis.disconnect();
  }
});
