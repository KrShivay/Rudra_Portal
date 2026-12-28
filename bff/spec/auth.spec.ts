import { afterEach, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { buildApp } from "../src/app.js";
import { testConfig } from "./helpers.js";
import { memoryRedis } from "./auth-fixture.js";
import type { AuthRepository } from "../src/modules/auth/repository.js";
import { createSessionStore } from "../src/platform/session.js";
import { createCaptchaProvider } from "../src/modules/auth/captcha.js";
import { hashPassword, verifyPassword } from "@rd/server-kit/password";

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});
const headers = { origin: "http://localhost:3000", "x-requested-with": "portal" };
async function fixture(overrides = {}) {
  const config = { ...testConfig(), ...overrides },
    { redis, rows } = memoryRedis(config);
  const id = randomUUID();
  const sessions = createSessionStore(redis, config);
  const repository: AuthRepository = {
    completeLogin: vi.fn().mockResolvedValue(true),
    authenticate: vi.fn().mockResolvedValue({ agentId: id }),
    profile: vi.fn().mockResolvedValue({
      id,
      agentCode: "10000001",
      name: "Fictional Agent",
      mobile: "9000000001",
      role: "agent",
      status: "active",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      tpinChangedAt: null,
      generation: 0,
      entitlements: [],
      required: [],
      moneyBlockedUntil: null,
    }),
  };
  const audit = vi.fn().mockResolvedValue(undefined);
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    authRepository: repository,
    authAudit: audit,
  });
  closers.push(async () => {
    await app.close();
    redis.disconnect();
  });
  const challenge = async () => {
    const response = await app.inject("/portal/auth/v1/captcha");
    expect(response.statusCode).toBe(200);
    const body = response.json() as { id: string; image: string; length: number };
    expect(body.image).toMatch(/^data:image\/png;base64,/);
    expect(body.length).toBe(5);
    expect(body).not.toHaveProperty("challenge");
    const answer = "12345";
    await redis.set(
      `captcha:${body.id}`,
      createHash("sha256").update(answer).digest("hex"),
      "EX",
      config.CAPTCHA_TTL_SECONDS,
    );
    return { id: body.id, answer };
  };
  const login = async (cookie?: string) =>
    app.inject({
      method: "POST",
      url: "/portal/auth/v1/login",
      headers: { ...headers, ...(cookie ? { cookie } : {}) },
      payload: { mobile: "9000000001", password: "fake-password", captcha: await challenge() },
    });
  // Every login ends in pending_2fa; /me needs a session that already passed a factor.
  const activeCookie = async () => `__Host-sid=${(await sessions.create(id, "active")).id}`;
  return { app, id, repository, audit, rows, redis, sessions, challenge, login, activeCookie };
}

it("login rotates the prior cookie, /me reads profile, logout revokes and clears", async () => {
  const { app, id, login, rows, audit, activeCookie } = await fixture();
  const first = await login();
  expect(first.statusCode).toBe(403);
  expect(first.json().code).toBe("TWO_FACTOR_REQUIRED");
  const raw = String(first.headers["set-cookie"]),
    cookie = raw.split(";")[0]!;
  expect(raw).toContain("Secure");
  expect(raw).toContain("HttpOnly");
  expect(raw).toContain("SameSite=Lax");
  expect(raw).toContain("Path=/");
  expect(raw).not.toContain("Domain=");
  expect(JSON.stringify([...rows])).not.toContain(cookie.split("=")[1]);
  const ready = await activeCookie();
  expect(
    (await app.inject({ url: "/portal/auth/v1/me", headers: { cookie: ready } })).json(),
  ).toMatchObject({
    name: "Fictional Agent",
    role: "agent",
    entitlements: [],
    required: [],
    moneyBlockedUntil: null,
  });
  const next = await login(cookie),
    newCookie = String(next.headers["set-cookie"]).split(";")[0]!;
  expect(newCookie).not.toBe(cookie);
  const stale = await app.inject({ url: "/portal/auth/v1/me", headers: { cookie } });
  expect(stale.json()).toMatchObject({ code: "SESSION_EXPIRED" });
  expect(stale.headers["set-cookie"]).toBeUndefined();
  expect(
    (await app.inject({ url: "/portal/auth/v1/me", headers: { cookie: newCookie } })).statusCode,
  ).toBe(403);
  const logout = await app.inject({
    method: "POST",
    url: "/portal/auth/v1/logout",
    headers: { ...headers, cookie: ready },
  });
  expect(logout.statusCode).toBe(200);
  expect(logout.headers["set-cookie"]).toContain("Max-Age=0");
  expect(
    (await app.inject({ url: "/portal/auth/v1/me", headers: { cookie: ready } })).statusCode,
  ).toBe(401);
  expect(audit.mock.calls.flat()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ action: "auth.logout", actorId: id }),
      expect.objectContaining({ action: "auth.request.denied", meta: { code: "SESSION_EXPIRED" } }),
    ]),
  );
});

it("keeps anonymous and already-revoked logout idempotent without attributing an actor", async () => {
  const { app, audit, activeCookie } = await fixture();
  const cookie = await activeCookie();
  const logout = (logoutHeaders: Record<string, string>) =>
    app.inject({ method: "POST", url: "/portal/auth/v1/logout", headers: logoutHeaders });
  expect((await logout({ ...headers, cookie })).statusCode).toBe(200);
  audit.mockClear();
  expect((await logout({ ...headers, cookie })).statusCode).toBe(200);
  expect((await logout(headers)).statusCode).toBe(200);
  const events = audit.mock.calls.flat().filter((event) => event.action === "auth.logout");
  expect(events).toHaveLength(2);
  for (const event of events) expect(event.actorId).toBeUndefined();
});

it("pending 2FA cannot authorize /me", async () => {
  const { app, login } = await fixture();
  const response = await login();
  expect(response.statusCode).toBe(403);
  expect(response.json().code).toBe("TWO_FACTOR_REQUIRED");
  const cookie = String(response.headers["set-cookie"]).split(";")[0]!;
  const me = await app.inject({ url: "/portal/auth/v1/me", headers: { cookie } });
  expect(me.statusCode).toBe(403);
  expect(me.json()).toMatchObject({
    code: "TWO_FACTOR_REQUIRED",
  });
  expect(me.headers["set-cookie"]).toBeUndefined();
});

it.each(["disabled agent", "stale generation", "revoked session"] as const)(
  "/me returns SESSION_EXPIRED for %s in either session state",
  async (reason) => {
    const { app, id, repository, sessions } = await fixture();
    const profile = vi.mocked(repository.profile);
    if (reason === "disabled agent") profile.mockResolvedValue(null);
    if (reason === "stale generation")
      profile.mockResolvedValue({ ...(await repository.profile(id))!, generation: 1 });
    for (const state of ["active", "pending_2fa"] as const) {
      const { id: sessionId } = await sessions.create(id, state);
      if (reason === "revoked session") await sessions.revoke(sessionId);
      const response = await app.inject({
        url: "/portal/auth/v1/me",
        headers: { cookie: `__Host-sid=${sessionId}` },
      });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: "SESSION_EXPIRED" });
      expect(response.headers["set-cookie"]).toBeUndefined();
      expect(await sessions.peek(sessionId)).toBeNull();
    }
  },
);

it.each(["INVALID_CREDENTIALS", "ACCOUNT_LOCKED", "ACCOUNT_DISABLED"])(
  "hides account state %s",
  async (reason) => {
    const { repository, login, audit } = await fixture();
    vi.mocked(repository.authenticate).mockResolvedValue({ reason });
    const response = await login();
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      code: "INVALID_CREDENTIALS",
      detail: "Check your sign-in details and try again.",
    });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(JSON.stringify(audit.mock.calls)).not.toContain("9000000001");
    expect(
      audit.mock.calls.flat().filter((event) => event.requestId === response.json().requestId),
    ).toEqual([
      expect.objectContaining({
        action: "auth.login.denied",
        meta: { reason, mobile: "******0001" },
      }),
    ]);
  },
);

it("returns the temporary expiry error with a single login denial audit", async () => {
  const { id, repository, login, audit } = await fixture();
  vi.mocked(repository.authenticate).mockResolvedValue({
    reason: "temporary_expired",
    deniedAgentId: id,
  });
  const response = await login();
  expect(response.statusCode).toBe(401);
  expect(response.json()).toMatchObject({
    code: "TEMPORARY_PASSWORD_EXPIRED",
  });
  expect(response.headers["set-cookie"]).toBeUndefined();
  expect(
    audit.mock.calls.flat().filter((event) => event.requestId === response.json().requestId),
  ).toEqual([
    expect.objectContaining({
      action: "auth.login.denied",
      actorId: id,
      meta: { reason: "temporary_expired", mobile: "******0001" },
    }),
  ]);
});

it("rejects missing CSRF header, missing/bad Origin and foreign CORS; allows credentialed preflight", async () => {
  const { app, repository, audit } = await fixture();
  for (const h of [
    {},
    { origin: headers.origin },
    { "x-requested-with": "portal" },
    { ...headers, "x-requested-with": "rudra-portal" },
    { ...headers, origin: "https://other.invalid" },
  ]) {
    const response = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/login",
      headers: h,
      payload: {},
    });
    expect(response.statusCode).toBe(403);
  }
  expect(repository.authenticate).not.toHaveBeenCalled();
  expect(audit).toHaveBeenCalled();
  const response = await app.inject({
    method: "OPTIONS",
    url: "/portal/auth/v1/login",
    headers: {
      origin: headers.origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type,x-requested-with",
    },
  });
  expect(response.statusCode).toBe(204);
  expect(response.headers["access-control-allow-origin"]).toBe(headers.origin);
  expect(response.headers["access-control-allow-credentials"]).toBe("true");
  expect(
    (
      await app.inject({
        url: "/portal/auth/v1/captcha",
        headers: { origin: "https://other.invalid" },
      })
    ).statusCode,
  ).toBe(403);
});

it("consumes captcha even on wrong answer and on failed password", async () => {
  const { app, challenge, repository } = await fixture();
  const captcha = await challenge();
  for (const answer of ["wrong", captcha.answer]) {
    const response = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/login",
      headers,
      payload: { mobile: "9000000001", password: "fake", captcha: { ...captcha, answer } },
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().code).toBe("CAPTCHA_INVALID");
  }
  expect(repository.authenticate).not.toHaveBeenCalled();
});

it.each([{ AUTH_IP_LIMIT: 1 }, { AUTH_MOBILE_LIMIT: 1 }])(
  "rate limits login with Retry-After: %j",
  async (limits) => {
    const { login, app, redis, repository } = await fixture(limits);
    vi.mocked(repository.authenticate).mockResolvedValue({ reason: "INVALID_CREDENTIALS" });
    expect((await login()).statusCode).toBe(401);
    let answer = "";
    const captcha = await createCaptchaProvider(
      redis,
      testConfig().CAPTCHA_TTL_SECONDS,
      async (_id, code) => {
        answer = code;
      },
    ).issue();
    const result = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/login",
      headers,
      payload: {
        mobile: "9000000001",
        password: "fake",
        captcha: { id: captcha.id, answer },
      },
    });
    expect(result.statusCode).toBe(429);
    expect(result.headers["retry-after"]).toBe("900");
  },
);

it("captcha expires, is single use and uses no local state", async () => {
  let time = 0;
  const config = { ...testConfig(), CAPTCHA_TTL_SECONDS: 42 };
  const { redis } = memoryRedis(config, () => time);
  try {
    let issuedAnswer = "";
    const provider = createCaptchaProvider(redis, config.CAPTCHA_TTL_SECONDS, async (_id, code) => {
        issuedAnswer = code;
      }),
      challenge = await provider.issue();
    const firstAnswer = issuedAnswer;
    expect(challenge.expiresIn).toBe(42);
    time = 42_000;
    expect(await provider.consume(challenge.id, firstAnswer)).toBe(false);
    const next = await provider.issue();
    time = 83_999;
    const answer = issuedAnswer;
    expect(await provider.consume(next.id, answer)).toBe(true);
    expect(await provider.consume(next.id, answer)).toBe(false);
  } finally {
    redis.disconnect();
  }
});

it("returns the configured captcha lifetime from the auth route", async () => {
  const { app } = await fixture({ CAPTCHA_TTL_SECONDS: 480 });
  const response = await app.inject("/portal/auth/v1/captcha");
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ expiresIn: 480 });
});

it("uses argon2id with bounded OWASP baseline parameters", async () => {
  const encoded = await hashPassword("fake-password");
  expect(encoded).toContain("$argon2id$v=19$m=19456,t=2,p=1$");
  expect(await verifyPassword(encoded, "fake-password")).toBe(true);
  expect(await verifyPassword(encoded, "wrong")).toBe(false);
});

it.each(["idle", "absolute"])(
  "returns SESSION_EXPIRED without overwriting cookies on %s expiry",
  async (kind) => {
    const { app, login, rows } = await fixture();
    const result = await login();
    const cookie = String(result.headers["set-cookie"]).split(";")[0]!;
    const entry = [...rows].find(([key]) => key.startsWith("sess:"))!;
    const session = JSON.parse(entry[1].value);
    if (kind === "idle") session.lastSeen = Date.now() - 900_000;
    else session.expiresAt = Date.now() - 1;
    rows.set(entry[0], { ...entry[1], value: JSON.stringify(session) });
    const response = await app.inject({ url: "/portal/auth/v1/me", headers: { cookie } });
    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe("SESSION_EXPIRED");
    expect(response.headers["set-cookie"]).toBeUndefined();
  },
);

it("does not create an authenticated session when durable audit fails", async () => {
  const { app, audit, rows, challenge } = await fixture();
  const captcha = await challenge();
  audit.mockRejectedValue(new Error("fictional audit failure"));
  const response = await app.inject({
    method: "POST",
    url: "/portal/auth/v1/login",
    headers,
    payload: { mobile: "9000000001", password: "fake", captcha },
  });
  expect(response.statusCode).toBe(500);
  expect(response.body).not.toContain("fictional audit failure");
  expect(response.headers["set-cookie"]).toBeUndefined();
  expect([...rows.keys()].filter((key) => key.startsWith("sess:"))).toHaveLength(0);
});

it.each([
  "/%761/login",
  "/%76%31/logout",
  "/v1//login",
  "//v1/login",
  "/v1/logout/",
  "/%76%31/logout/",
  "/unmatched-write",
])("checks CSRF before dispatching path variant %s", async (url) => {
  const { app, repository, audit } = await fixture();
  for (const incomplete of [{}, { origin: headers.origin }, { "x-requested-with": "portal" }]) {
    audit.mockClear();
    const result = await app.inject({ method: "POST", url, headers: incomplete, payload: {} });
    expect(result.statusCode).toBe(403);
    expect(result.json().code).toBe("CSRF_INVALID");
    expect(audit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        action: "auth.request.denied",
        meta: { code: "CSRF_INVALID" },
      }),
    );
  }
  expect(repository.authenticate).not.toHaveBeenCalled();
});

it("dispatches encoded auth routes with valid CSRF and records one outcome", async () => {
  const { app, challenge, audit } = await fixture();
  const captcha = await challenge();
  audit.mockClear();
  const login = await app.inject({
    method: "POST",
    url: "/%70ortal/auth/v1/login",
    headers,
    payload: { mobile: "9000000001", password: "fake-password", captcha },
  });
  expect(login.statusCode).toBe(403);
  expect(audit).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ action: "auth.login.accepted" }),
  );
  audit.mockClear();
  const result = await app.inject({ method: "POST", url: "/%70%6frtal/auth/v1/logout", headers });
  expect(result.statusCode).toBe(200);
  expect(audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action: "auth.logout" }));
});

it.each(["/portal/auth/v1/me", "/%70ortal/auth/v1/me"])(
  "skips anonymous 401 audit for %s but audits a presented expired cookie",
  async (url) => {
    const { app, audit } = await fixture();
    expect((await app.inject(url)).statusCode).toBe(401);
    expect(audit).not.toHaveBeenCalled();
    const response = await app.inject({ url, headers: { cookie: `__Host-sid=${"X".repeat(43)}` } });
    expect(response.statusCode).toBe(401);
    expect(audit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ action: "auth.request.denied", meta: { code: "SESSION_EXPIRED" } }),
    );
  },
);

it("records one pending-factor login outcome", async () => {
  const { repository, login, audit } = await fixture();
  vi.mocked(repository.authenticate).mockResolvedValue({ agentId: randomUUID() });
  const result = await login();
  expect(result.statusCode).toBe(403);
  expect(
    audit.mock.calls.flat().filter((event) => event.requestId === result.json().requestId),
  ).toEqual([
    expect.objectContaining({ action: "auth.login.accepted", meta: { state: "pending_2fa" } }),
  ]);
});

it("reports pending setup and a future money cooldown on /me", async () => {
  const { app, id, repository, activeCookie } = await fixture();
  const until = new Date(Date.now() + 3_600_000);
  vi.mocked(repository.profile).mockResolvedValue({
    id,
    agentCode: "10000001",
    name: "Fictional Agent",
    mobile: "9000000001",
    role: "agent",
    entitlements: [],
    required: ["pin_setup", "tpin_setup"],
    status: "active",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    tpinChangedAt: null,
    moneyBlockedUntil: until,
  });
  const me = await app.inject({
    url: "/portal/auth/v1/me",
    headers: { cookie: await activeCookie() },
  });
  expect(me.statusCode).toBe(200);
  expect(me.json()).toEqual({
    id,
    agentCode: "10000001",
    name: "Fictional Agent",
    mobile: "9000000001",
    role: "agent",
    entitlements: [],
    required: ["pin_setup", "tpin_setup"],
    moneyBlockedUntil: until.toISOString(),
    termsAccepted: false,
  });
  vi.mocked(repository.profile).mockResolvedValue({
    ...(await repository.profile("x"))!,
    moneyBlockedUntil: new Date(Date.now() - 1000),
  });
  expect(
    (
      await app.inject({ url: "/portal/auth/v1/me", headers: { cookie: await activeCookie() } })
    ).json().moneyBlockedUntil,
  ).toBeNull();
});

it("documents the logout device body as optional for existing clients", async () => {
  const { app } = await fixture();
  await app.ready();
  const document = app.swagger();
  if (!("openapi" in document)) throw new Error("Expected OpenAPI contract");
  expect(document.paths?.["/portal/auth/v1/logout"]?.post?.requestBody).toMatchObject({
    required: false,
  });
});

it("enforces WP15 surface protections and rejects old /v1/login on the migrated BFF", async () => {
  const { app } = await fixture();
  const portalOrigin = testConfig().PORTAL_ORIGIN;
  const geo = `28.6139,77.209,10,${Date.now()},precise,real`;

  const noCsrfHeader = await app.inject({
    method: "POST",
    url: "/portal/auth/v1/login",
    headers: { origin: portalOrigin, "x-geo": geo },
    payload: {},
  });
  expect(noCsrfHeader.statusCode).toBe(403);
  expect(noCsrfHeader.json().code).toBe("CSRF_INVALID");

  const noGeo = await app.inject({
    method: "GET",
    url: "/portal/auth/v1/me",
    headers: { "x-geo": "" },
  });
  expect(noGeo.statusCode).toBe(428);
  expect(noGeo.json().code).toBe("LOCATION_REQUIRED");

  const appOnPortal = await app.inject({
    method: "GET",
    url: "/portal/auth/v1/me",
    headers: { authorization: `Bearer app_${"a".repeat(43)}`, "x-geo": geo },
  });
  expect(appOnPortal.statusCode).toBe(401);
  expect(appOnPortal.json().code).toBe("APP_TOKEN_WRONG_SURFACE");

  const sdkOnPortal = await app.inject({
    method: "GET",
    url: "/portal/auth/v1/me",
    headers: { authorization: `Bearer sdk_${"a".repeat(43)}`, "x-geo": geo },
  });
  expect(sdkOnPortal.statusCode).toBe(401);
  expect(sdkOnPortal.json().code).toBe("SDK_TOKEN_WRONG_SURFACE");

  const oldLogin = await app.inject({
    method: "POST",
    url: "/v1/login",
    headers: {
      origin: portalOrigin,
      "x-requested-with": "portal",
      "x-geo": geo,
    },
    payload: {},
  });
  expect(oldLogin.statusCode).toBe(404);
  expect(oldLogin.json().code).toBe("NOT_FOUND");
});
