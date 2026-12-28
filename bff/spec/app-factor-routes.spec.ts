import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp, type Dependencies } from "../src/app.js";
import { accessKey } from "../src/modules/app-auth/auth.js";
import type { AuthRepository } from "../src/modules/auth/repository.js";
import type { FactorRepository } from "../src/modules/auth/factor-repository.js";
import type { AppRepository, AppSession } from "../src/modules/app-auth/repository.js";
import { ApplicationError } from "../src/platform/errors.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

vi.mock("bullmq", async (importOriginal) => ({
  ...(await importOriginal<typeof import("bullmq")>()),
  Queue: class {
    on() {}
    async add() {}
    async close() {}
  },
}));

const authHeader = (token: string) => ({ authorization: `Bearer ${token}` });

async function createAppFactorFixture() {
  const config = testConfig();
  config.MAX_EVENT_LOOP_DELAY_MS = Number.MAX_SAFE_INTEGER;
  config.MAX_HEAP_USED_BYTES = Number.MAX_SAFE_INTEGER;
  config.MAX_RSS_BYTES = Number.MAX_SAFE_INTEGER;
  let time = Date.now();
  const { redis } = memoryRedis(config, () => time);
  const otpRows = new Map<string, { value: string; expires: number }>();
  const baseEval = redis.eval.bind(redis);
  redis.eval = ((...args: unknown[]) => {
    const [script, , key, ...values] = args as [string, number, string, ...unknown[]];
    const now = time;
    const lookup = (k: string) => {
      const row = otpRows.get(k);
      if (!row || row.expires <= now) {
        otpRows.delete(k);
        return undefined;
      }
      return row;
    };
    if (script.includes("otp-consume")) {
      const [flowKey, binding, digest, maxAttempts, maxWrong] = values as string[];
      const current = lookup(key);
      const flow = lookup(flowKey!);
      if (!current || !flow) return Promise.resolve(["OTP_EXPIRED"]);
      const item = JSON.parse(current.value);
      const counts = JSON.parse(flow.value);
      if (item.binding !== binding) return Promise.resolve(["OTP_INVALID", -1]);
      if (counts.wrong >= Number(maxWrong)) return Promise.resolve(["OTP_LIMIT_REACHED"]);
      if (item.digest === digest) {
        otpRows.delete(key);
        return Promise.resolve(["OK", item.payload]);
      }
      counts.wrong++;
      item.attempts++;
      flow.value = JSON.stringify(counts);
      current.value = JSON.stringify(item);
      if (item.attempts >= Number(maxAttempts) || counts.wrong >= Number(maxWrong))
        otpRows.delete(key);
      return Promise.resolve(
        counts.wrong >= Number(maxWrong)
          ? ["OTP_LIMIT_REACHED"]
          : ["OTP_INVALID", Number(maxAttempts) - item.attempts],
      );
    }
    if (script.includes("otp-issue")) {
      const [pointer, otpKey, flowKey, cooldown, ttl, payload, maxSends, maxWrong, flowTtl] =
        values as string[];
      const flow = lookup(flowKey!);
      const counts = flow ? JSON.parse(flow.value) : { sends: 0, wrong: 0 };
      if (counts.sends >= Number(maxSends) || counts.wrong >= Number(maxWrong))
        return Promise.resolve(["exhausted", 0]);
      const held = lookup(key);
      if (held) return Promise.resolve(["cooldown", Math.ceil((held.expires - now) / 1000)]);
      counts.sends++;
      const expiry = flow?.expires ?? now + Number(flowTtl) * 1000;
      otpRows.set(flowKey!, { value: JSON.stringify(counts), expires: expiry });
      otpRows.set(key, { value: "1", expires: now + Number(cooldown) * 1000 });
      const old = lookup(pointer!);
      if (old) otpRows.delete(old.value);
      const expires = Math.min(expiry, now + Number(ttl) * 1000);
      otpRows.set(pointer!, { value: otpKey!, expires });
      otpRows.set(otpKey!, { value: payload!, expires });
      return Promise.resolve(["ok", counts.sends, Math.ceil((expires - now) / 1000)]);
    }
    return Reflect.apply(baseEval, redis, args);
  }) as typeof redis.eval;
  const agentId = randomUUID();
  const deviceId = randomUUID();
  const familyId = randomUUID();
  const mobile = "9000000001";
  const name = "App factor agent";
  let generation = 3;
  let currentPassword = "StrongPassword#2026";
  let hasTpin = true;
  let tpinLocked = false;
  const pinValue = "246810";
  let tpinValue: string | null = "952861";
  let required: Array<"pin_setup" | "tpin_setup" | "password_change"> = [];
  const smsCodes: string[] = [];

  const token = `app_${randomBytes(32).toString("base64url")}`;
  const otherToken = `app_${randomBytes(32).toString("base64url")}`;
  await redis.set(
    accessKey(token),
    JSON.stringify({ agentId, deviceId, familyId, generation } satisfies AppSession),
    "EX",
    600,
  );
  await redis.set(
    accessKey(otherToken),
    JSON.stringify({
      agentId,
      deviceId: randomUUID(),
      familyId: randomUUID(),
      generation,
    } satisfies AppSession),
    "EX",
    600,
  );

  const liveSession = async (session: AppSession) =>
    session.agentId === agentId && session.generation === generation
      ? {
          identity: {
            agentCode: "10000001",
            name,
            mobile,
            tpinSetupRequired: !hasTpin,
            biometricEnabled: false,
          },
        }
      : {
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "CREDENTIAL_CHANGED",
          }),
        };

  const rotateSession = async (session: AppSession, newGeneration: number) => {
    if (
      session.agentId !== agentId ||
      session.deviceId !== deviceId ||
      newGeneration !== generation
    )
      return { status: "stale" as const };
    return {
      status: "ok" as const,
      app: { ...session, generation: newGeneration },
      agentCode: "10000001",
      biometricOffer: true,
    };
  };

  const factorRepository = {
    identity: async (id: string) =>
      id === agentId
        ? {
            name,
            mobile,
            generation,
            hasPin: true,
            hasTpin,
            pinLocked: false,
            tpinLocked,
            pinChangedAt: null,
            tpinChangedAt: null,
          }
        : null,
    changePassword: async (id: string, current: string, next: string, gen: number) => {
      if (id !== agentId || gen !== generation) return { status: "stale" as const };
      if (current !== currentPassword)
        return { status: "invalid" as const, wrong: true, justLocked: false };
      if (next.toLowerCase().includes("password")) return { status: "weak" as const };
      currentPassword = next;
      generation += 1;
      return { status: "ok" as const, generation };
    },
    setFactor: async (kind: "pin" | "tpin", id: string, value: string, gen: number) => {
      if (id !== agentId || gen !== generation) return { status: "stale" as const };
      if (kind === "tpin" && hasTpin) return { status: "already_set" as const };
      if (value === pinValue) return { status: "same_as_other" as const };
      if (kind === "tpin") {
        hasTpin = true;
        tpinValue = value;
        required = required.filter((r) => r !== "tpin_setup");
      }
      generation += 1;
      return { status: "ok" as const, generation };
    },
    changeFactor: async (kind: "pin" | "tpin", id: string, value: string, gen: number) => {
      if (id !== agentId || gen !== generation) return { status: "stale" as const };
      if (kind === "tpin" && tpinLocked) return { status: "locked" as const };
      if (kind === "tpin" && !hasTpin) return { status: "unset" as const };
      if (value === pinValue) return { status: "same_as_other" as const };
      if (kind === "tpin") tpinValue = value;
      generation += 1;
      return { status: "ok" as const, generation };
    },
  } as unknown as FactorRepository;

  const authRepository = {
    profile: async (id: string) =>
      id === agentId
        ? {
            agentCode: "10000001",
            name,
            mobile,
            status: "active",
            generation,
            required: [...required],
            entitlements: [],
            moneyBlockedUntil: null,
          }
        : null,
  } as unknown as AuthRepository;

  const app = await buildApp(config, {
    redis,
    database: { ping: async () => {} } as unknown as Dependencies["database"],
    authRepository,
    factorRepository,
    appAuthRepository: {
      liveSession,
      rotateSession,
    } as unknown as AppRepository,
    smsSender: {
      available: () => true,
      send: async (_to: string, code: string) => {
        smsCodes.push(code);
      },
    },
    authAudit: async () => {},
  });

  return {
    app,
    config,
    token,
    otherToken,
    smsCodes,
    setRequired: (...items: Array<"pin_setup" | "tpin_setup" | "password_change">) => {
      required = items;
      hasTpin = !items.includes("tpin_setup");
    },
    lockTpin: () => {
      tpinLocked = true;
    },
    advancePastCooldown: () => {
      time += (config.OTP_RESEND_SECONDS + 1) * 1000;
    },
    getTpin: () => tpinValue,
  };
}

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
});

describe("app factor change routes", () => {
  it("rejects unauthenticated requests with 401 and omits portal-only routes", async () => {
    const f = await createAppFactorFixture();
    apps.push(f.app);

    for (const [url, payload] of [
      ["/app/auth/v1/password/change", { currentPassword: "x", newPassword: "Valid#LongPass2026" }],
      ["/app/auth/v1/tpin/change/otp", {}],
      ["/app/auth/v1/tpin/change", { id: randomUUID(), code: "123456", newTpin: "192837" }],
      ["/app/auth/v1/tpin/setup", { tpin: "192837" }],
    ] as const) {
      const res = await f.app.inject({ method: "POST", url, payload });
      expect(res.statusCode, url).toBe(401);
      expect(res.json().code).toBe("SESSION_EXPIRED");
    }

    for (const portalOnly of [
      "/app/auth/v1/2fa",
      "/app/auth/v1/pin/change",
      "/app/auth/v1/recovery/password",
      "/app/auth/v1/recovery/pin",
    ]) {
      expect(f.app.hasRoute({ method: "POST", url: portalOnly }), portalOnly).toBe(false);
    }
  });

  it("changes password, rotates current app session, and revokes other sessions", async () => {
    const f = await createAppFactorFixture();
    apps.push(f.app);

    const wrong = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/password/change",
      headers: authHeader(f.token),
      payload: { currentPassword: "WrongPassword#123", newPassword: "FreshUnique#2026Key" },
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().code).toBe("INVALID_CREDENTIALS");

    const weak = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/password/change",
      headers: authHeader(f.token),
      payload: { currentPassword: "StrongPassword#2026", newPassword: "weakpassword123" },
    });
    expect(weak.statusCode).toBe(422);
    expect(weak.json().code).toBe("WEAK_PASSWORD");

    const ok = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/password/change",
      headers: authHeader(f.token),
      payload: { currentPassword: "StrongPassword#2026", newPassword: "FreshUnique#2026Key" },
    });
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.status).toBe("ok");
    expect(body.accessToken).toMatch(/^app_/);
    expect(body.refreshToken).toMatch(/^apr_/);

    // Other sessions and the pre-rotation token are invalidated by generation bump.
    const oldRes = await f.app.inject({
      method: "GET",
      url: "/app/auth/v1/session",
      headers: authHeader(f.token),
    });
    expect(oldRes.statusCode).toBe(401);

    const otherRes = await f.app.inject({
      method: "GET",
      url: "/app/auth/v1/session",
      headers: authHeader(f.otherToken),
    });
    expect(otherRes.statusCode).toBe(401);

    // Rotated token remains active.
    const rotatedRes = await f.app.inject({
      method: "GET",
      url: "/app/auth/v1/session",
      headers: authHeader(body.accessToken),
    });
    expect(rotatedRes.statusCode).toBe(200);
  });

  it("handles TPIN change OTP, attempts, rate limit, lockout, and session rotation", async () => {
    const f = await createAppFactorFixture();
    apps.push(f.app);

    const otpRes = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change/otp",
      headers: authHeader(f.token),
    });
    expect(otpRes.statusCode, otpRes.body).toBe(200);
    const { id } = otpRes.json();
    const code = f.smsCodes[0]!;

    // Wrong OTP decrements attemptsLeft
    const wrongOtp = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change",
      headers: authHeader(f.token),
      payload: { id, code: "000000", newTpin: "192837" },
    });
    expect(wrongOtp.statusCode).toBe(422);
    expect(wrongOtp.json().code).toBe("OTP_INVALID");
    expect(typeof wrongOtp.json().attemptsLeft).toBe("number");

    // Weak TPIN and TPIN matching PIN are rejected
    const weak = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change",
      headers: authHeader(f.token),
      payload: { id, code, newTpin: "123456" },
    });
    expect(weak.statusCode).toBe(422);
    expect(weak.json().code).toBe("PIN_TOO_WEAK");

    // Re-issue OTP for same-as-PIN check and final success
    f.advancePastCooldown();
    const otpRes2 = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change/otp",
      headers: authHeader(f.token),
    });
    expect(otpRes2.statusCode).toBe(200);
    const id2 = otpRes2.json().id;
    const code2 = f.smsCodes[1]!;

    const sameAsPin = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change",
      headers: authHeader(f.token),
      payload: { id: id2, code: code2, newTpin: "246810" },
    });
    expect(sameAsPin.statusCode).toBe(422);
    expect(sameAsPin.json().code).toBe("TPIN_SAME_AS_PIN");

    f.advancePastCooldown();
    const otpRes3 = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change/otp",
      headers: authHeader(f.token),
    });
    expect(otpRes3.statusCode).toBe(200);
    const id3 = otpRes3.json().id;
    const code3 = f.smsCodes[2]!;

    const ok = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change",
      headers: authHeader(f.token),
      payload: { id: id3, code: code3, newTpin: "847261" },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe("ok");
    expect(ok.json().accessToken).toMatch(/^app_/);
    expect(f.getTpin()).toBe("847261");
  });

  it("rejects locked TPIN and rate-limits excessive TPIN OTP requests", async () => {
    const f = await createAppFactorFixture();
    apps.push(f.app);
    f.lockTpin();
    const otpRes = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change/otp",
      headers: authHeader(f.token),
    });
    expect(otpRes.statusCode).toBe(200);
    const locked = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/change",
      headers: authHeader(f.token),
      payload: { id: otpRes.json().id, code: f.smsCodes[0]!, newTpin: "394857" },
    });
    expect(locked.statusCode).toBe(403);
    expect(locked.json().code).toBe("TPIN_LOCKED");

    // Exceeding OTP issue limit returns 429 RATE_LIMITED
    let rateLimited = false;
    for (let i = 0; i < f.config.AUTH_MOBILE_LIMIT + 2; i++) {
      f.advancePastCooldown();
      const r = await f.app.inject({
        method: "POST",
        url: "/app/auth/v1/tpin/change/otp",
        headers: authHeader(f.token),
      });
      if (r.statusCode === 429) {
        rateLimited = true;
        expect(["RATE_LIMITED", "OTP_LIMIT_REACHED"]).toContain(r.json().code);
        break;
      }
    }
    expect(rateLimited).toBe(true);
  });

  it("supports TPIN setup when unset and rejects when already set or password change required", async () => {
    const f = await createAppFactorFixture();
    apps.push(f.app);

    const alreadySet = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/setup",
      headers: authHeader(f.token),
      payload: { tpin: "847261" },
    });
    expect(alreadySet.statusCode).toBe(409);
    expect(alreadySet.json().code).toBe("ALREADY_SET");

    f.setRequired("password_change", "tpin_setup");
    const blocked = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/setup",
      headers: authHeader(f.token),
      payload: { tpin: "847261" },
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().code).toBe("SETUP_REQUIRED");

    f.setRequired("tpin_setup");
    const ok = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/tpin/setup",
      headers: authHeader(f.token),
      payload: { tpin: "847261" },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe("ok");
    expect(ok.json().accessToken).toMatch(/^app_/);
    expect(f.getTpin()).toBe("847261");
  });
});

describe("new password rule on every agent setter", () => {
  const surfaces = [
    ["web", "/portal/auth/v1/password/change", "/portal/auth/v1/recovery/password/reset"],
    ["app", "/app/auth/v1/password/change", "/app/auth/v1/recover/password/reset"],
  ] as const;
  const origin = { origin: "http://localhost:3000", "x-requested-with": "portal" };
  const invalid = [
    ["abcde12", "FIELD_PASSWORD_LENGTH"],
    ["abcdefghij12345678901", "FIELD_PASSWORD_LENGTH"],
    ["abcdefgh", "FIELD_PASSWORD_COMPOSITION"],
    ["12345678", "FIELD_PASSWORD_COMPOSITION"],
  ] as const;
  const valid = ["kv7!mq2z", "kv7!mq2zrt9?wx4&ph6L"];

  it.each(surfaces)("%s change and recovery reset", async (surface, change, reset) => {
    const f = await createAppFactorFixture();
    apps.push(f.app);
    const post = (url: string, payload: object) =>
      f.app.inject({
        method: "POST",
        url,
        headers: surface === "app" ? authHeader(f.token) : origin,
        payload,
      });
    const changeBody = (newPassword: string) => ({ currentPassword: "Wrong#1", newPassword });
    const resetBody = (newPassword: string) => ({
      resetToken: "a".repeat(43),
      secret: { type: "pin", value: "246810" },
      proof: { type: "pan", value: "ABCDE1234F" },
      newPassword,
    });

    for (const [newPassword, fieldCode] of invalid) {
      for (const [url, body] of [
        [change, changeBody(newPassword)],
        [reset, resetBody(newPassword)],
      ] as const) {
        const response = await post(url, body);
        expect(response.statusCode, `${url} ${newPassword}`).toBe(422);
        expect(response.json()).toMatchObject({
          code: "VALIDATION_ERROR",
          fieldErrors: { newPassword: fieldCode },
        });
      }
    }
    for (const newPassword of valid) {
      expect((await post(change, changeBody(newPassword))).json().code).not.toBe(
        "VALIDATION_ERROR",
      );
      expect((await post(reset, resetBody(newPassword))).json().code).not.toBe("VALIDATION_ERROR");
    }
  });
});
