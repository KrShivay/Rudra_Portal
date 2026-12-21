import { afterEach, expect, it, vi } from "vitest";
import { createFactorRepository } from "../src/modules/auth/factor-repository.js";
import { createAuthRepository } from "../src/modules/auth/repository.js";
import * as passwords from "@rd/server-kit/password";
import { agents, agentCredentials, authSettings, pushTokens } from "../src/platform/db-schema.js";
import type { Database } from "../src/platform/db.js";
import { testConfig } from "./helpers.js";

afterEach(() => vi.restoreAllMocks());

function fixture() {
  const agentId = "aeb07bb1-e0f1-43ae-b613-a2f369b42ae6";
  const mobile = "9000000001";
  const credential = {
    agentId,
    generation: 0,
    passwordHash: "hash:old-password",
    failedCount: 0,
    lockedUntil: null,
    mustChange: false,
    temporaryExpiresAt: null as Date | null,
    pinHash: "hash:246810" as string | null,
    tpinHash: "hash:135790" as string | null,
    tpinChangedAt: new Date(),
    passwordResetAt: null as Date | null,
    pinFailedCount: 0,
    pinFailedDay: "2026-11-17",
  };
  const settings = { passwordResetCoolOffMinutes: 1440 };
  const beforeLock = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();
  let locked = false;
  const db = {
    select: () => ({
      from: () => ({
        where: async () => [{ ...credential }],
        leftJoin: () => ({ where: async () => [{ ...credential }] }),
      }),
    }),
    async transaction(work: (tx: unknown) => Promise<unknown>) {
      const tx = {
        select: () => ({
          from: (table: typeof agents | typeof agentCredentials | typeof authSettings) => ({
            where: () =>
              table === authSettings
                ? Promise.resolve([settings])
                : {
                    for: async (mode: string) => {
                      expect(mode).toBe("update");
                      if (!locked) beforeLock();
                      locked = true;
                      return table === agents
                        ? [{ id: agentId, status: "active" }]
                        : [{ ...credential }];
                    },
                  },
          }),
        }),
        update: () => ({ set: (values: unknown) => ({ where: async () => update(values) }) }),
        delete: (table: typeof pushTokens) => ({
          where: () => {
            expect(locked).toBe(true);
            remove(table);
            return { returning: async () => [] };
          },
        }),
      };
      try {
        return await work(tx);
      } finally {
        locked = false;
      }
    },
  };
  const hash = vi.spyOn(passwords, "hashPassword").mockImplementation(async (secret) => {
    expect(locked).toBe(false);
    return `hash:${secret}`;
  });
  const verify = vi
    .spyOn(passwords, "verifyPassword")
    .mockImplementation(async (encoded, secret) => {
      expect(locked).toBe(false);
      return encoded === `hash:${secret}`;
    });
  const database = { db } as unknown as Database;
  const config = testConfig();
  const auth = createAuthRepository(database, config);
  const factors = createFactorRepository(database, config, () => new Date("2026-11-17T18:29:59Z"));
  return {
    agentId,
    mobile,
    credential,
    settings,
    beforeLock,
    update,
    remove,
    hash,
    verify,
    auth,
    factors,
  };
}

it("re-verifies a login outside the lock after a concurrent password replacement", async () => {
  const f = fixture();
  f.beforeLock.mockImplementationOnce(() => {
    f.credential.passwordHash = "hash:replacement";
    f.credential.generation++;
  });
  expect(await f.auth.authenticate(f.mobile, "old-password")).toMatchObject({
    reason: "INVALID_CREDENTIALS",
    wrongPasswordFor: f.agentId,
  });
  expect(f.verify.mock.calls).toEqual([
    ["hash:old-password", "old-password"],
    ["hash:replacement", "old-password"],
  ]);
  expect(f.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ failedCount: 1 }));
});

it("stops retrying concurrent password replacements without counting a failure", async () => {
  const f = fixture();
  f.beforeLock.mockImplementation(() => {
    f.credential.passwordHash += ":replacement";
  });
  expect(await f.auth.authenticate(f.mobile, "old-password")).toEqual({
    reason: "INVALID_CREDENTIALS",
  });
  expect(f.verify).toHaveBeenCalledTimes(3);
  expect(f.update).not.toHaveBeenCalled();
});

it.each([
  { mustChange: true, temporaryExpiresAt: new Date(0), expired: true },
  { mustChange: true, temporaryExpiresAt: null, expired: false },
  { mustChange: false, temporaryExpiresAt: new Date(0), expired: false },
])(
  "evaluates temporary password expiry for $mustChange and $temporaryExpiresAt",
  async ({ mustChange, temporaryExpiresAt, expired }) => {
    const f = fixture();
    Object.assign(f.credential, { mustChange, temporaryExpiresAt });
    expect(await f.auth.authenticate(f.mobile, "old-password")).toEqual(
      expired
        ? { reason: "temporary_expired", deniedAgentId: f.agentId }
        : { agentId: f.agentId, generation: 0 },
    );
    expect(f.update).not.toHaveBeenCalled();
  },
);

it("clears a temporary expiry when password recovery writes the replacement", async () => {
  const f = fixture();
  f.credential.temporaryExpiresAt = new Date(0);
  expect(await f.factors.reset(f.agentId, "password", "replacement", 0)).toMatchObject({
    status: "ok",
  });
  expect(f.update).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ passwordHash: "hash:replacement", temporaryExpiresAt: null }),
  );
});

it("blocks only money checks and reads cooling-off changes live", async () => {
  const f = fixture();
  f.credential.passwordResetAt = new Date("2026-11-17T18:00:00Z");
  const pay = () => f.factors.verifyFactor("tpin", f.agentId, "135790", 0, true);
  await expect(pay()).rejects.toMatchObject({
    code: "PASSWORD_RESET_COOL_OFF",
    extras: { moneyBlockedUntil: "2026-11-18T18:00:00.000Z" },
  });
  await expect(f.factors.verifyFactor("tpin", f.agentId, "135790", 0)).resolves.toEqual({
    status: "ok",
  });
  expect(f.update).not.toHaveBeenCalled();
  f.settings.passwordResetCoolOffMinutes = 0;
  await expect(pay()).resolves.toEqual({ status: "ok" });
  f.settings.passwordResetCoolOffMinutes = 10;
  await expect(pay()).resolves.toEqual({ status: "ok" });
});

it("counts a failed PIN against the counter read under lock", async () => {
  const f = fixture();
  f.beforeLock.mockImplementationOnce(() => {
    f.credential.pinFailedCount = 2;
  });
  expect(await f.factors.verifyFactor("pin", f.agentId, "000000", 0)).toEqual({
    status: "locked",
    justLocked: true,
  });
  expect(f.verify).toHaveBeenCalledExactlyOnceWith("hash:246810", "000000");
  expect(f.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ pinFailedCount: 3 }));
});

it("rejects a verified TPIN if its generation changes before the lock", async () => {
  const f = fixture();
  f.beforeLock.mockImplementationOnce(() => f.credential.generation++);
  expect(await f.factors.verifyFactor("tpin", f.agentId, "135790", 0)).toEqual({ status: "stale" });
  expect(f.verify).toHaveBeenCalledExactlyOnceWith("hash:135790", "135790");
  expect(f.update).not.toHaveBeenCalled();
});

it("verifies the current password before rejecting a weak replacement without writing it", async () => {
  const f = fixture();
  const identity = { mobile: f.mobile, name: "Test Agent" };
  const change = (current: string) =>
    f.factors.changePassword(f.agentId, current, "distributor2026!", 0, identity);

  expect(await change("wrong-password")).toMatchObject({ status: "invalid", wrong: true });
  expect(f.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ failedCount: 1 }));
  f.update.mockClear();

  expect(await change("old-password")).toEqual({ status: "weak" });
  expect(f.hash).not.toHaveBeenCalled();
  expect(f.update).not.toHaveBeenCalled();
});

it.each([
  [
    "password change",
    (f: ReturnType<typeof fixture>) =>
      f.factors.changePassword(f.agentId, "old-password", "new-password", 0, {
        mobile: f.mobile,
        name: "Test Agent",
      }),
    1,
    false,
  ],
  [
    "PIN change",
    (f: ReturnType<typeof fixture>) =>
      f.factors.changeFactor("pin", f.agentId, "864209", 0, "246810"),
    2,
    false,
  ],
  [
    "TPIN change",
    (f: ReturnType<typeof fixture>) => f.factors.changeFactor("tpin", f.agentId, "864209", 0),
    1,
    false,
  ],
  [
    "TPIN re-setup",
    (f: ReturnType<typeof fixture>) => {
      f.credential.tpinHash = null;
      return f.factors.setFactor("tpin", f.agentId, "864209", 0);
    },
    1,
    true,
  ],
  [
    "PIN recovery",
    (f: ReturnType<typeof fixture>) => f.factors.reset(f.agentId, "pin", "864209", 0),
    1,
    true,
  ],
  [
    "password recovery",
    (f: ReturnType<typeof fixture>) => f.factors.reset(f.agentId, "password", "new-password", 0),
    0,
    true,
  ],
] as const)(
  "performs Argon2 before locking for %s",
  async (_name, run, verifications, clearsTokens) => {
    const f = fixture();
    f.beforeLock.mockImplementationOnce(() => {
      expect(f.hash).toHaveBeenCalledTimes(1);
      expect(f.verify).toHaveBeenCalledTimes(verifications);
    });
    const result = await run(f);
    expect(result).toMatchObject({ status: "ok" });
    expect(f.beforeLock).toHaveBeenCalledTimes(1);
    expect(f.update).toHaveBeenCalledTimes(1);
    if (clearsTokens) expect(f.remove).toHaveBeenCalledExactlyOnceWith(pushTokens);
    else expect(f.remove).not.toHaveBeenCalled();
  },
);
