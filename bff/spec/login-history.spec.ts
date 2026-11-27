import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { maskLoginIp, summarizeDevice } from "../src/modules/auth/login-activity.js";
import { loginHistoryItem } from "../src/modules/auth/login-history.js";
import type { Session } from "../src/platform/session.js";

it("masks IP addresses and emits only a coarse user-agent label", () => {
  expect(maskLoginIp("192.0.2.19/32")).toBe("192.0.×.×");
  expect(maskLoginIp("::ffff:203.0.113.19")).toBe("203.0.×.×");
  expect(maskLoginIp("2001:db8:0:3::a")).toBe("2001:db8:…");
  expect(maskLoginIp("::1")).toBe("::…");
  expect(maskLoginIp("invalid")).toBeNull();
  expect(summarizeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Edg/130.0")).toBe(
    "Edge · Windows",
  );
  expect(summarizeDevice("Mozilla/5.0 (Linux; Android 15; Model 123) Chrome/130.0")).toBe(
    "Chrome · Android",
  );
  expect(summarizeDevice("custom-identifier/1.0")).toBe("Unknown device");
});

it("classifies audit outcomes without exposing audit metadata or access tokens", () => {
  const session: Session = {
    agentId: randomUUID(),
    state: "active",
    generation: 2,
    mfaAt: 1_000,
    createdAt: 2_000,
    lastSeen: 2_000,
    expiresAt: 10_000,
  };
  const common = { id: randomUUID(), at: new Date(), ip: "192.0.2.1" };
  const signIn = { signIn: "1000/10000", device: "Safari · iOS" };
  expect(
    loginHistoryItem({ ...common, action: "auth.factor.accepted", meta: signIn }, session),
  ).toEqual({
    id: common.id,
    at: common.at.toISOString(),
    ipMasked: "192.0.×.×",
    result: "success",
    current: true,
    device: "Safari · iOS",
  });
  for (const [action, meta, result] of [
    ["auth.factor.accepted", {}, "success"],
    ["auth.login.denied", { reason: "INVALID_CREDENTIALS" }, "wrong_password"],
    ["auth.login.denied", { reason: "ACCOUNT_LOCKED" }, "locked"],
    ["auth.factor.denied", { reason: "PIN_INVALID" }, "two_factor_failed"],
    ["auth.logout", {}, "signed_out"],
    ["auth.sessions.revoked", { scope: "others" }, "other_sessions_revoked"],
    ["auth.sessions.revoked", { scope: "all" }, "all_sessions_revoked"],
  ] as const) {
    expect(loginHistoryItem({ ...common, action, meta }, session)).toMatchObject({
      current: false,
      device: "Unknown device",
      result,
    });
  }
});
