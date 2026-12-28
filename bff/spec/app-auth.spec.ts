import { ApplicationError } from "../src/platform/errors.js";
import {
  createHmac,
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomInt,
  randomUUID,
  sign,
} from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppAccess, AppRepository } from "../src/modules/app-auth/repository.js";
import type { DevicePurpose } from "../src/modules/app-auth/service.js";
import { createSessionStore, sessionCookieName } from "../src/platform/session.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

type Device = NonNullable<Awaited<ReturnType<AppRepository["device"]>>>;
type Refresh = NonNullable<Awaited<ReturnType<AppRepository["findRefresh"]>>>;
type Outcome = Awaited<ReturnType<AppRepository["unlock"]>>;
type Pair = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  biometricOffer: boolean;
};
const prefix = "/app/auth/v1";
const validPin = "492761";
const tpin = "784193";
const mobile = "9000000001";
const simNumber = "+919000000009";
const deviceKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const exportKey = (keys: ReturnType<typeof deviceKey>) =>
  keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

function appRedis(config: ReturnType<typeof testConfig>, now: () => number) {
  const { redis, rows } = memoryRedis(config, now);
  const lookup = (key: string) => {
    const entry = rows.get(key);
    return entry && entry.expires > now() ? entry : undefined;
  };
  const base = vi.mocked(redis.eval).getMockImplementation()!;
  vi.mocked(redis.eval).mockImplementation((...args: unknown[]) => {
    const [script, , key, ...values] = args.map(String) as [string, string, string, ...string[]];
    if (script.includes("app-challenge-compare")) {
      const current = lookup(key);
      if (!current || current.value !== values[0]) return Promise.resolve(0);
      if (values[1]) current.value = values[1];
      else rows.delete(key);
      return Promise.resolve(1);
    }
    if (script.includes("otp-consume")) {
      const [flowKey, binding, digest, maxAttempts, maxWrong] = values as [
        string,
        string,
        string,
        string,
        string,
      ];
      const current = lookup(key);
      const flow = lookup(flowKey);
      if (!current || !flow) return Promise.resolve(["OTP_EXPIRED"]);
      const item = JSON.parse(current.value);
      const counts = JSON.parse(flow.value);
      if (item.binding !== binding) return Promise.resolve(["OTP_INVALID", -1]);
      if (counts.wrong >= Number(maxWrong)) return Promise.resolve(["OTP_LIMIT_REACHED"]);
      if (item.digest === digest) {
        rows.delete(key);
        return Promise.resolve(["OK", item.payload]);
      }
      counts.wrong++;
      item.attempts++;
      flow.value = JSON.stringify(counts);
      current.value = JSON.stringify(item);
      if (item.attempts >= Number(maxAttempts) || counts.wrong >= Number(maxWrong))
        rows.delete(key);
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
      if (held) return Promise.resolve(["cooldown", Math.ceil((held.expires - now()) / 1000)]);
      counts.sends++;
      const expiry = flow?.expires ?? now() + Number(flowTtl) * 1000;
      rows.set(flowKey!, { value: JSON.stringify(counts), expires: expiry });
      rows.set(key, { value: "1", expires: now() + Number(cooldown) * 1000 });
      const old = lookup(pointer!);
      if (old) rows.delete(old.value);
      const expires = Math.min(expiry, now() + Number(ttl) * 1000);
      rows.set(pointer!, { value: otpKey!, expires });
      rows.set(otpKey!, { value: payload!, expires });
      return Promise.resolve(["ok", counts.sends, Math.ceil((expires - now()) / 1000)]);
    }
    return Reflect.apply(base, redis, args);
  });
  return { redis, rows };
}

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
});

async function fixture(options: Partial<ReturnType<typeof testConfig>> = {}, sim = false) {
  let time = Date.now();
  const config = {
    ...testConfig(),
    APP_SIM_BINDING_NUMBER: simNumber,
    APP_SMS_INBOUND_SECRET: randomBytes(32).toString("hex"),
    ...options,
  };
  const { redis, rows } = appRedis(config, () => time);
  const agentId = randomUUID(),
    agentCode = "10000001";
  const deviceRows = new Map<string, Device>();
  const refreshRows = new Map<string, Refresh>();
  let generation = 0;
  let moneyBlockedUntil: Date | null = null;
  const entitlements = [
    { serviceCode: "recharge", enabled: true },
    { serviceCode: "bbps", enabled: false },
  ];
  let pin: string | undefined;
  let failures = 0;
  let locked = false;
  const revoke = (filter: (row: Refresh) => boolean, reason: string) => {
    for (const row of refreshRows.values()) {
      if (filter(row))
        Object.assign(row, { status: "revoked", revokedReason: reason, revokedAt: new Date(time) });
    }
  };
  function insertToken(app: AppAccess, tokenHash: string) {
    refreshRows.set(tokenHash, {
      ...app,
      id: randomUUID(),
      tokenHash,
      status: "active",
      createdAt: new Date(time),
      expiresAt: new Date(time + config.SESSION_IDLE_SECONDS * 1000),
      rotatedAt: null,
      revokedReason: null,
      revokedAt: null,
    });
  }
  function makePair(device: Device, tokenHash: string, familyId: string = randomUUID()) {
    const app = { agentId, deviceId: device.id, generation, familyId };
    insertToken(app, tokenHash);
    return {
      status: "ok" as const,
      app,
      agentCode,
      biometricOffer: !device.biometricPublicKey,
      revokedFamilies: 0,
    };
  }
  const repository: AppRepository = {
    async rotateSession() {
      return { status: "stale" as const };
    },
    async revokeActiveAppTokens() {
      return 0;
    },
    async simBinding() {
      return sim ? "required" : "off";
    },
    async findRefresh(hash) {
      return refreshRows.get(hash);
    },
    async device(id) {
      return deviceRows.get(id);
    },
    async liveSession(app) {
      if (app.generation !== undefined && app.generation !== generation)
        return {
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "CREDENTIAL_CHANGED",
          }),
        };
      const device = await this.device(app.deviceId);
      const active = [...refreshRows.values()].find(
        (row) =>
          row.agentId === app.agentId &&
          row.deviceId === app.deviceId &&
          row.familyId === app.familyId &&
          row.status === "active" &&
          row.generation === generation &&
          row.expiresAt.getTime() > time,
      );
      return device?.status === "active" && active
        ? {
            identity: {
              agentCode,
              name: "App test agent",
              mobile,
              tpinSetupRequired: false,
              biometricEnabled: !!device.biometricPublicKey,
            },
          }
        : {
            error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
              reason: "APP_SESSION_IDENTITY_MISSING",
            }),
          };
    },
    async bind(input) {
      if (input.generation !== generation) return null;
      for (const previous of deviceRows.values()) {
        if (previous.status !== "active") continue;
        previous.status = "revoked";
        previous.revokedReason = "replaced";
        revoke((row) => row.deviceId === previous.id, "replaced");
        if (input.installId === previous.installId || locked) pin = undefined;
      }
      const id = randomUUID();
      deviceRows.set(id, {
        id,
        agentId,
        installId: input.installId,
        model: input.model,
        appVersion: input.appVersion,
        publicKey: input.publicKey,
        biometricPublicKey: null,
        status: "active",
        revokedReason: null,
        revokedAt: null,
        lastSeenAt: new Date(time),
        boundAt: new Date(time),
      });
      return { deviceId: id, pin: pin ? "verify" : "setup", tpinSetupRequired: false };
    },
    async setupPin(app, value, tokenHash) {
      const device = await this.device(app.deviceId);
      if (pin || device?.status !== "active" || app.generation !== generation)
        return { status: "stale" };
      if (value === tpin) return { status: "same" };
      pin = value;
      locked = false;
      failures = 0;
      return makePair(device, tokenHash);
    },
    async unlock(device, input, tokenHash): Promise<Outcome> {
      if (!pin) return { status: "stale" };
      if (locked) return { status: "locked", justLocked: false };
      if ("pin" in input && input.pin !== pin) {
        const attemptsLeft = config.FACTOR_DAILY_LOCK_THRESHOLD - ++failures;
        if (!attemptsLeft) {
          locked = true;
          return { status: "locked", justLocked: true };
        }
        return { status: "invalid", attemptsLeft };
      }
      return makePair(device, tokenHash);
    },
    async rotate(prior, hash) {
      const device = await this.device(prior.deviceId);
      if (device?.status !== "active" || prior.generation !== generation)
        return { status: "stale" };
      if (prior.status === "rotated") {
        revoke((row) => row.familyId === prior.familyId, "reuse");
        return { status: "reuse" };
      }
      if (!hash || prior.status !== "active") return { status: "stale" };
      prior.status = "rotated";
      return makePair(device, hash, prior.familyId);
    },
    async revokeFamily(app) {
      revoke((row) => row.familyId === app.familyId, "logout");
    },
    async biometric(app, key) {
      const device = await this.device(app.deviceId);
      if (device?.status !== "active") return false;
      device.biometricPublicKey = key;
      return true;
    },
  };
  let latestOtp = "";
  const send = vi.fn(async (_mobile: string, code: string) => {
    latestOtp = code;
  });
  const audit = vi.fn(async () => {});
  const password = randomBytes(24).toString("base64url");
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    appAuthRepository: repository,
    authRepository: {
      async authenticate(_mobile, candidate) {
        return candidate === password ? { agentId, generation } : { reason: "INVALID_CREDENTIALS" };
      },
      async completeLogin() {
        return true;
      },
      async profile() {
        return {
          id: agentId,
          agentCode,
          name: "App test agent",
          mobile,
          role: "agent",
          status: "active",
          entitlements,
          required: [],
          moneyBlockedUntil,
          tpinChangedAt: null,
          createdAt: new Date(time),
          generation,
        };
      },
    },
    smsSender: { available: () => true, send },
    authAudit: audit,
  });
  apps.push(app);
  const post = (
    path: string,
    payload?: object,
    token?: string,
    extraHeaders?: Record<string, string>,
  ) =>
    app.inject({
      method: "POST",
      url: prefix + path,
      ...(payload && { payload }),
      ...((token || extraHeaders) && {
        headers: { ...(token && bearer(token)), ...extraHeaders },
      }),
    });
  const session = (token: string) =>
    app.inject({ url: prefix + "/session", headers: bearer(token) });
  async function loginResponse(installId: string) {
    const issued = await app.inject(prefix + "/captcha");
    const captcha = issued.json<{ id: string; image: string; length: number }>();
    expect(captcha.image).toMatch(/^data:image\/png;base64,/);
    expect(captcha.length).toBe(5);
    const answer = "12345";
    await redis.set(
      `captcha:${captcha.id}`,
      createHash("sha256").update(answer).digest("hex"),
      "EX",
      60,
    );
    return post(
      "/login",
      {
        mobile,
        password,
        captcha: { id: captcha.id, answer },
        installId,
      },
      undefined,
      config.APP_MIN_VERSION_CODE > 0
        ? { "x-app-version-code": String(config.APP_MIN_VERSION_CODE) }
        : undefined,
    );
  }
  async function login(installId: string) {
    const result = await loginResponse(installId);
    expect(result.statusCode).toBe(200);
    expect(result.headers["set-cookie"]).toBeUndefined();
    return result.json<{
      challengeId: string;
      method: string;
      simBinding: { destination: string; payload: string };
    }>();
  }
  async function bind(installId: string) {
    const keys = deviceKey();
    const { challengeId } = await login(installId);
    const verified = await post(`/challenge/${challengeId}/otp/verify`, { code: latestOtp });
    expect(verified.statusCode).toBe(200);
    const body = {
      challengeId,
      installId,
      publicKey: exportKey(keys),
      model: "Test phone",
      appVersion: "1.0",
    };
    const bound = await post("/device", body);
    expect(bound.statusCode).toBe(200);
    expect((await post("/device", body)).json().code).toBe("APP_CHALLENGE_INVALID");
    return { ...bound.json<{ deviceId: string; pin: string }>(), challengeId, keys };
  }
  async function signed(id: string, purpose: DevicePurpose, keys: ReturnType<typeof deviceKey>) {
    const issued = await post("/nonce", { deviceId: id, purpose });
    expect(issued.statusCode).toBe(200);
    const { nonceId, nonce, expiresIn } = issued.json<{
      nonceId: string;
      nonce: string;
      expiresIn: number;
    }>();
    expect(expiresIn).toBe(60);
    return {
      nonceId,
      signature: sign("sha256", Buffer.from(`${nonce}.${id}.${purpose}`), keys.privateKey).toString(
        "base64",
      ),
    };
  }
  async function enrolled() {
    const bound = await bind(randomUUID());
    const setup = await post("/pin/setup", {
      challengeId: bound.challengeId,
      deviceId: bound.deviceId,
      pin: validPin,
    });
    expect(setup.statusCode).toBe(200);
    return { ...bound, ...setup.json<Pair>() };
  }
  const poll = (id: string) => app.inject(prefix + `/challenge/${id}`);
  const advance = (ms: number) => {
    time += ms;
  };
  const inbound = async (
    binding: { destination: string; payload: string },
    from: string,
    valid = true,
  ) => {
    const payload = JSON.stringify(
      {
        from,
        to: binding.destination,
        text: binding.payload,
        receivedAt: new Date(time).toISOString(),
      },
      null,
      2,
    );
    const signature = createHmac("sha256", valid ? config.APP_SMS_INBOUND_SECRET : randomBytes(32))
      .update(payload)
      .digest("hex");
    return app.inject({
      method: "POST",
      url: "/partner/sms/v1/inbound",
      payload,
      headers: { "content-type": "application/json", "x-signature": signature },
    });
  };
  return {
    app,
    password,
    setMoneyBlockedUntil: (until: Date) => {
      moneyBlockedUntil = until;
    },
    redis,
    rows,
    config,
    agentId,
    login,
    loginResponse,
    bind,
    post,
    session,
    signed,
    enrolled,
    inbound,
    poll,
    advance,
    audit,
    send,
    getOtp: () => latestOtp,
    changeGeneration: () => {
      generation++;
    },
  };
}

describe("agent app auth", () => {
  it("keeps the App, portal and SDK credentials on their own surfaces and skips portal CSRF on App writes", async () => {
    const f = await fixture();
    for (const path of ["/portal/auth/v1/me", "/sdk/config/v1", "/admin/agents", "/unknown"]) {
      const response = await f.app.inject({
        url: path,
        headers: bearer(`app_${randomBytes(32).toString("base64url")}`),
      });
      expect(response.statusCode).toBe(401);
      expect(response.json().code).toBe("APP_TOKEN_WRONG_SURFACE");
    }
    const sdk = await f.app.inject({
      url: prefix + "/session",
      headers: bearer(`sdk_${randomBytes(32).toString("base64url")}`),
    });
    expect(sdk.json().code).toBe("SDK_TOKEN_WRONG_SURFACE");
    const portal = await createSessionStore(f.redis, f.config).create(f.agentId, "active");
    const cookie = `${sessionCookieName(f.config)}=${portal.id}`;
    expect(
      (await f.app.inject({ url: "/portal/auth/v1/me", headers: { cookie } })).statusCode,
    ).toBe(200);
    const response = await f.app.inject({ url: prefix + "/session", headers: { cookie } });
    expect(response.statusCode).toBe(401);
    expect(response.headers["cache-control"]).toBe("no-store");
    for (const url of [prefix + "/logout", "/portal/auth/v1/logout"]) {
      const res = await f.app.inject({ method: "POST", url, headers: { cookie } });
      expect(res.json().code).toBe(url.startsWith("/app/") ? "SESSION_EXPIRED" : "CSRF_INVALID");
    }
  });

  it("enrols with OTP, sets a distinct PIN, unlocks, and invalidates tokens on credential generation changes", async () => {
    const f = await fixture();
    const bound = await f.bind(randomUUID());
    const { challengeId, deviceId, keys } = bound;
    expect(bound.pin).toBe("setup");
    const setup = (pin: string) => f.post("/pin/setup", { challengeId, deviceId, pin });
    expect((await setup("123456")).json().code).toBe("PIN_TOO_WEAK");
    expect((await setup(tpin)).json().code).toBe("APP_PIN_SAME_AS_TPIN");
    const first = (await setup(validPin)).json<Pair>();
    expect(first.expiresIn).toBe(600);
    expect(first.biometricOffer).toBe(true);
    expect([...f.rows.keys()].some((key) => key.includes(first.accessToken))).toBe(false);
    expect((await setup(validPin)).json().code).toBe("APP_CHALLENGE_INVALID");
    const unlock = await f.post("/unlock", {
      deviceId,
      pin: validPin,
      ...(await f.signed(deviceId, "unlock", keys)),
    });
    expect(unlock.statusCode).toBe(200);
    const { accessToken } = unlock.json<Pair>();
    expect((await f.session(accessToken)).json()).toMatchObject({
      deviceId,
      maskedMobile: "******0001",
      entitlements: [
        { serviceCode: "recharge", enabled: true },
        { serviceCode: "bbps", enabled: false },
      ],
      moneyBlockedUntil: null,
    });
    const blockedUntil = new Date(Date.now() + 60_000);
    f.setMoneyBlockedUntil(blockedUntil);
    expect((await f.session(accessToken)).json().moneyBlockedUntil).toBe(
      blockedUntil.toISOString(),
    );
    f.setMoneyBlockedUntil(new Date(Date.now() - 60_000));
    expect((await f.session(accessToken)).json().moneyBlockedUntil).toBeNull();
    f.changeGeneration();
    expect((await f.session(first.accessToken)).statusCode).toBe(401);
    expect(
      (
        await f.post("/refresh", {
          refreshToken: first.refreshToken,
          ...(await f.signed(deviceId, "refresh", keys)),
        })
      ).statusCode,
    ).toBe(401);
  });

  it("enforces OTP cooldown, expiry and attempts with the stable App challenge ID", async () => {
    const f = await fixture();
    const { challengeId } = await f.login(randomUUID());
    const path = `/challenge/${challengeId}/otp`;
    expect(f.send).toHaveBeenCalledTimes(1);
    expect((await f.post(path + "/resend")).json().code).toBe("OTP_RESEND_COOLDOWN");
    f.advance(f.config.OTP_RESEND_SECONDS * 1000 + 1);
    const resent = await f.post(path + "/resend");
    expect(resent.statusCode).toBe(200);
    expect(resent.json().sendsLeft).toBe(f.config.OTP_FLOW_MAX_SENDS - 2);
    const incorrect = String((Number(f.getOtp()) + randomInt(1, 1_000_000)) % 1_000_000).padStart(
      6,
      "0",
    );
    const wrong = await f.post(path + "/verify", { code: incorrect });
    expect(wrong.json()).toMatchObject({
      code: "OTP_INVALID",
      attemptsLeft: f.config.OTP_ATTEMPTS - 1,
    });
    f.advance(f.config.OTP_TTL_SECONDS * 1000 + 1);
    expect((await f.post(path + "/verify", { code: f.getOtp() })).json().code).toBe("OTP_EXPIRED");
  });

  it("revokes the first device and its access and refresh tokens at the second device binding", async () => {
    const f = await fixture();
    const first = await f.enrolled();
    const proof = await f.signed(first.deviceId, "refresh", first.keys);
    const second = await f.bind(randomUUID());
    expect(second.deviceId).not.toBe(first.deviceId);
    expect(second.pin).toBe("verify");
    expect((await f.session(first.accessToken)).statusCode).toBe(401);
    expect(
      (await f.post("/refresh", { ...proof, refreshToken: first.refreshToken })).statusCode,
    ).toBe(401);
  });

  it("rotates refresh and revokes every access token in the family on reuse", async () => {
    const f = await fixture();
    const first = await f.enrolled();
    const refresh = (refreshToken: string) =>
      f
        .signed(first.deviceId, "refresh", first.keys)
        .then((proof) => f.post("/refresh", { ...proof, refreshToken }));
    const request = {
      refreshToken: first.refreshToken,
      ...(await f.signed(first.deviceId, "refresh", first.keys)),
    };
    const rotated = await f.post("/refresh", request);
    expect(rotated.statusCode).toBe(200);
    const nextToken = rotated.json<Pair>();
    expect(nextToken.refreshToken).not.toBe(first.refreshToken);
    expect((await f.session(first.accessToken)).statusCode).toBe(200);
    expect((await f.post("/refresh", request)).statusCode).toBe(401);
    expect((await f.session(nextToken.accessToken)).statusCode).toBe(401);
    expect((await f.session(first.accessToken)).statusCode).toBe(401);
    expect((await refresh(nextToken.refreshToken)).statusCode).toBe(401);
    expect(f.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "app.auth.refresh.reuse" }),
    );
  });

  it("rejects wrong signatures, wrong purpose, expired nonces and replayed proofs", async () => {
    const f = await fixture();
    const { deviceId, keys } = await f.enrolled();
    const unlock = (proof: { nonceId: string; signature: string }) =>
      f.post("/unlock", { ...proof, deviceId, pin: validPin });
    expect((await unlock(await f.signed(deviceId, "unlock", deviceKey()))).json().code).toBe(
      "APP_DEVICE_PROOF_INVALID",
    );
    expect((await unlock(await f.signed(deviceId, "refresh", keys))).json().code).toBe(
      "APP_DEVICE_PROOF_INVALID",
    );
    const expired = await f.signed(deviceId, "unlock", keys);
    f.advance(60_001);
    expect((await unlock(expired)).json().code).toBe("APP_DEVICE_PROOF_INVALID");
    const proof = await f.signed(deviceId, "unlock", keys);
    expect((await unlock(proof)).statusCode).toBe(200);
    expect((await unlock(proof)).json().code).toBe("APP_DEVICE_PROOF_INVALID");
  });

  it("locks the app PIN, then permits setup again following full sign-in on the same installation", async () => {
    const f = await fixture();
    const installId = randomUUID();
    const { deviceId, challengeId, keys } = await f.bind(installId);
    expect((await f.post("/pin/setup", { challengeId, deviceId, pin: validPin })).statusCode).toBe(
      200,
    );
    const unlock = async (pin: string) =>
      f.post("/unlock", { deviceId, pin, ...(await f.signed(deviceId, "unlock", keys)) });
    for (let left = f.config.FACTOR_DAILY_LOCK_THRESHOLD - 1; left > 0; left--) {
      expect((await unlock(tpin)).json()).toMatchObject({
        code: "APP_PIN_INVALID",
        attemptsLeft: left,
      });
    }
    expect((await unlock(tpin)).json().code).toBe("APP_PIN_LOCKED");
    expect((await unlock(validPin)).json().code).toBe("APP_PIN_LOCKED");
    const rebound = await f.bind(installId);
    expect(rebound.pin).toBe("setup");
    expect(
      (
        await f.post("/pin/setup", {
          deviceId: rebound.deviceId,
          challengeId: rebound.challengeId,
          pin: validPin,
        })
      ).statusCode,
    ).toBe(200);
  });

  it("requires the SIM configuration only when SIM binding is enabled", async () => {
    const disabled = await fixture({ APP_SIM_BINDING_NUMBER: "", APP_SMS_INBOUND_SECRET: "" });
    expect((await disabled.login(randomUUID())).method).toBe("sms_otp");
    const required = await fixture(
      { APP_SIM_BINDING_NUMBER: "", APP_SMS_INBOUND_SECRET: "" },
      true,
    );
    const result = await required.loginResponse(randomUUID());
    expect(result.statusCode).toBe(503);
    expect(result.json().code).toBe("APP_SIM_BINDING_UNAVAILABLE");
    expect(required.send).not.toHaveBeenCalled();
    const simulation = await fixture({ APP_SMS_INBOUND_SECRET: "" }, true);
    expect((await simulation.login(randomUUID())).method).toBe("sim_binding");
    const production = await fixture({ NODE_ENV: "production", APP_SMS_INBOUND_SECRET: "" }, true);
    expect((await production.loginResponse(randomUUID())).statusCode).toBe(503);
  });

  it("expires access tokens after ten minutes while leaving the current refresh token usable", async () => {
    const f = await fixture();
    const { deviceId, keys, accessToken, refreshToken } = await f.enrolled();
    f.advance(600_000);
    expect((await f.session(accessToken)).statusCode).toBe(401);
    const proof = await f.signed(deviceId, "refresh", keys);
    expect((await f.post("/refresh", { ...proof, refreshToken })).statusCode).toBe(200);
  });

  it("authenticates the exact inbound SMS body and ends SIM challenges on match or mismatch", async () => {
    const f = await fixture({}, true);
    const first = await f.login(randomUUID());
    expect(first.method).toBe("sim_binding");
    expect(first.simBinding.payload).toMatch(/^RDA [A-Z0-9]{10}$/);
    expect(f.send).not.toHaveBeenCalled();
    expect((await f.inbound(first.simBinding, mobile, false)).statusCode).toBe(401);
    expect((await f.poll(first.challengeId)).json().status).toBe("pending");
    expect((await f.inbound(first.simBinding, "9000000002")).statusCode).toBe(200);
    expect((await f.poll(first.challengeId)).json().status).toBe("mismatch");
    await f.inbound(first.simBinding, mobile);
    expect((await f.poll(first.challengeId)).json().status).toBe("mismatch");
    const second = await f.login(randomUUID());
    expect((await f.inbound(second.simBinding, "+91" + mobile)).statusCode).toBe(200);
    expect((await f.poll(second.challengeId)).json().status).toBe("verified");
    const third = await f.login(randomUUID());
    f.advance(60_001);
    expect((await f.poll(third.challengeId)).json().status).toBe("expired");
  });

  it("gates the development inbound SMS route on both environments", async () => {
    for (const config of [{ NODE_ENV: "production" }, { DEPLOY_ENV: "production" }] as const) {
      const f = await fixture(config, true);
      await f.app.ready();
      expect(f.app.hasRoute({ method: "POST", url: "/_sim/app/sms/inbound" })).toBe(false);
    }
    const f = await fixture({}, true);
    const { challengeId } = await f.login(randomUUID());
    const result = await f.app.inject({
      method: "POST",
      url: "/_sim/app/sms/inbound",
      payload: { challengeId, from: mobile },
    });
    expect(result.statusCode).toBe(200);
    expect((await f.poll(challengeId)).json().status).toBe("verified");
  });

  it("unlocks biometrically only with the registered key and stops after disabling it", async () => {
    const f = await fixture();
    const { deviceId, keys, accessToken } = await f.enrolled();
    const biometric = deviceKey();
    const unlock = async (key: ReturnType<typeof deviceKey>) =>
      f.post("/unlock/biometric", { deviceId, ...(await f.signed(deviceId, "unlock", key)) });
    expect((await unlock(biometric)).statusCode).toBe(401);
    const register = async (key: ReturnType<typeof deviceKey>) =>
      f.post(
        "/biometric",
        { publicKey: exportKey(key), ...(await f.signed(deviceId, "biometric", keys)) },
        accessToken,
      );
    expect((await register(keys)).json().code).toBe("APP_KEY_INVALID");
    expect((await register(biometric)).statusCode).toBe(200);
    expect((await unlock(keys)).statusCode).toBe(401);
    const unlocked = await unlock(biometric);
    expect(unlocked.statusCode).toBe(200);
    expect(unlocked.json<Pair>().biometricOffer).toBe(false);
    expect((await f.session(accessToken)).json().biometricEnabled).toBe(true);
    expect((await f.post("/biometric/disable", undefined, accessToken)).statusCode).toBe(200);
    expect((await unlock(biometric)).statusCode).toBe(401);
    expect((await f.post("/logout", undefined, accessToken)).statusCode).toBe(200);
    expect((await f.session(accessToken)).statusCode).toBe(401);
  });

  it("enforces APP_MIN_VERSION_CODE only on login, unlock and biometric unlock without consuming state", async () => {
    // Off by default (APP_MIN_VERSION_CODE=0): missing, malformed, or low version code is not blocked with 426.
    const off = await fixture();
    expect(off.config.APP_MIN_VERSION_CODE).toBe(0);
    const offEnrolled = await off.enrolled();
    const offSigned = await off.signed(offEnrolled.deviceId, "unlock", offEnrolled.keys);
    expect(
      (
        await off.app.inject({
          method: "POST",
          url: `${prefix}/unlock`,
          headers: { "x-geo": "19.076,72.8777,10,1700000000000,precise" },
          payload: { deviceId: offEnrolled.deviceId, ...offSigned, pin: validPin },
        })
      ).statusCode,
    ).not.toBe(426);

    // Enabled (APP_MIN_VERSION_CODE=10)
    const f = await fixture({ APP_MIN_VERSION_CODE: 10 });
    const { deviceId, keys, accessToken, refreshToken } = await f.enrolled();
    const biometric = deviceKey();
    await f.post(
      "/biometric",
      { publicKey: exportKey(biometric), ...(await f.signed(deviceId, "biometric", keys)) },
      accessToken,
    );

    const captcha = await f.app.inject({ method: "GET", url: `${prefix}/captcha` });
    expect(captcha.statusCode).toBe(200);
    const captchaId = captcha.json<{ id: string }>().id;
    await f.redis.set(
      `captcha:${captchaId}`,
      createHash("sha256").update("TEST1").digest("hex"),
      "EX",
      60,
    );

    const geoHeaders = { "x-geo": `19.076,72.8777,10,${Date.now()},precise` };
    const loginPayload = {
      mobile,
      password: f.password,
      captcha: { id: captchaId, answer: "TEST1" },
      installId: randomUUID(),
    };

    // Missing, malformed, and below-minimum headers return 426 APP_UPDATE_REQUIRED on appLogin
    for (const versionHeader of [undefined, "", "0", "-1", "abc", "1.5", "010", "9"]) {
      const headers =
        versionHeader === undefined
          ? geoHeaders
          : { ...geoHeaders, "x-app-version-code": versionHeader };
      const res = await f.app.inject({
        method: "POST",
        url: `${prefix}/login`,
        headers,
        payload: loginPayload,
      });
      expect(res.statusCode).toBe(426);
      expect(res.json().code).toBe("APP_UPDATE_REQUIRED");
    }

    // Captcha was not consumed by the 426s on appLogin: equal (10) and above (11) succeed.
    const equalLogin = await f.app.inject({
      method: "POST",
      url: `${prefix}/login`,
      headers: { ...geoHeaders, "x-app-version-code": "10" },
      payload: loginPayload,
    });
    expect(equalLogin.statusCode).toBe(200);

    // Nonce and PIN attempts are untouched after 426 on appUnlock and appBiometricUnlock.
    const unlockSigned = await f.signed(deviceId, "unlock", keys);
    const blockedUnlock = await f.app.inject({
      method: "POST",
      url: `${prefix}/unlock`,
      headers: { ...geoHeaders, "x-app-version-code": "9" },
      payload: { deviceId, ...unlockSigned, pin: "000000" },
    });
    expect(blockedUnlock.statusCode).toBe(426);
    expect(blockedUnlock.json().code).toBe("APP_UPDATE_REQUIRED");

    // Same nonce still works when version is >= min (11 > 10), and wrong-PIN counter was not incremented.
    const allowedUnlock = await f.app.inject({
      method: "POST",
      url: `${prefix}/unlock`,
      headers: { ...geoHeaders, "x-app-version-code": "11" },
      payload: { deviceId, ...unlockSigned, pin: validPin },
    });
    expect(allowedUnlock.statusCode).toBe(200);

    // appBiometricUnlock returns 426 when below min and 200 when >= min, without consuming nonce.
    const bioSigned = await f.signed(deviceId, "unlock", biometric);
    const blockedBio = await f.app.inject({
      method: "POST",
      url: `${prefix}/unlock/biometric`,
      headers: { ...geoHeaders, "x-app-version-code": "9" },
      payload: { deviceId, ...bioSigned },
    });
    expect(blockedBio.statusCode).toBe(426);
    expect(blockedBio.json().code).toBe("APP_UPDATE_REQUIRED");

    const allowedBio = await f.app.inject({
      method: "POST",
      url: `${prefix}/unlock/biometric`,
      headers: { ...geoHeaders, "x-app-version-code": "10" },
      payload: { deviceId, ...bioSigned },
    });
    expect(allowedBio.statusCode).toBe(200);

    // Other routes remain unaffected even without X-App-Version-Code.
    expect((await f.app.inject({ method: "GET", url: `${prefix}/captcha` })).statusCode).toBe(200);
    expect(
      (
        await f.app.inject({
          method: "POST",
          url: `${prefix}/nonce`,
          headers: geoHeaders,
          payload: { deviceId, purpose: "refresh" },
        })
      ).statusCode,
    ).toBe(200);
    const refreshSigned = await f.signed(deviceId, "refresh", keys);
    expect(
      (
        await f.app.inject({
          method: "POST",
          url: `${prefix}/refresh`,
          headers: geoHeaders,
          payload: { ...refreshSigned, refreshToken },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: `${prefix}/session`,
          headers: { ...geoHeaders, ...bearer(accessToken) },
        })
      ).statusCode,
    ).toBe(200);
  });
});
