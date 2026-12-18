import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { testConfig } from "./helpers.js";
import { memoryRedis } from "./auth-fixture.js";
import {
  createSessionStore,
  sessionCookieName,
  sessionCookieSettings,
} from "../src/platform/session.js";
import { createKeyring } from "../src/platform/keyring.js";
import { loadConfig } from "../src/platform/config.js";
import { createRedis, redisPrefix } from "../src/platform/redis.js";
import { fakeEnv } from "./helpers.js";

it("uses the configured session cookie name and Secure attribute", () => {
  const secureConfig = testConfig();
  expect(sessionCookieName(secureConfig)).toBe("__Host-sid");
  expect(sessionCookieSettings(secureConfig)).toMatchObject({
    name: "__Host-sid",
    options: { secure: true, httpOnly: true, sameSite: "lax", path: "/" },
  });
  const insecureConfig = { ...secureConfig, SESSION_COOKIE_SECURE: false };
  expect(sessionCookieName(insecureConfig)).toBe("sid");
  expect(sessionCookieSettings(insecureConfig)).toMatchObject({
    name: "sid",
    options: { secure: false, httpOnly: true, sameSite: "lax", path: "/" },
  });
});

it("creates hashed sessions, rotates on privilege change and revokes", async () => {
  const config = testConfig(),
    { redis, rows } = memoryRedis(config);
  const store = createSessionStore(redis, config);
  try {
    const first = await store.create(randomUUID(), "pending_2fa");
    expect(first.id).toHaveLength(43);
    expect(JSON.stringify([...rows])).not.toContain(first.id);
    expect(await store.read(first.id)).toMatchObject({ state: "pending_2fa" });
    const second = await store.rotate(first.id, "active");
    expect(second?.id).not.toBe(first.id);
    expect(second?.session.expiresAt).toBe(first.session.expiresAt);
    expect(await store.read(first.id)).toBeNull();
    expect(await store.readWithExpiry(first.id)).toMatchObject({
      expiry: { kind: "replaced", agentId: first.session.agentId },
    });
    expect(await store.read(second!.id)).toMatchObject({ state: "active" });
    await store.revoke(second!.id);
    expect(await store.read(second!.id)).toBeNull();
    expect(await store.read("attacker-controlled")).toBeNull();
  } finally {
    redis.disconnect();
  }
});

it("slides idle TTL, expires at idle and never extends the absolute deadline", async () => {
  let time = 1000;
  const config = testConfig(),
    { redis } = memoryRedis(config, () => time);
  const store = createSessionStore(redis, config, () => time);
  try {
    const first = await store.create(randomUUID(), "active");
    time += 899_000;
    expect(await store.read(first.id)).not.toBeNull();
    time += 900_000;
    expect(await store.read(first.id)).toBeNull();
    expect(await store.readWithExpiry(first.id)).toEqual({
      expiry: { kind: "idle", agentId: first.session.agentId },
    });
    time += 60_000;
    expect(await store.readWithExpiry(first.id)).toEqual({ expiry: undefined });
    const second = await store.create(randomUUID(), "active");
    while (time + 899_000 < second.session.expiresAt) {
      time += 899_000;
      expect(await store.read(second.id)).not.toBeNull();
    }
    time = second.session.expiresAt;
    expect(await store.read(second.id)).toBeNull();
    expect(await store.readWithExpiry(second.id)).toEqual({
      expiry: { kind: "absolute", agentId: second.session.agentId },
    });
  } finally {
    redis.disconnect();
  }
});

it("accepts previous session/data keys, writes current keys and retires old keys", async () => {
  const firstConfig = testConfig(),
    { redis } = memoryRedis(firstConfig);
  const config = {
    ...firstConfig,
    SESSION_PEPPER_V2: "fictional-second-pepper-at-least-32-characters",
    SESSION_PEPPER_CURRENT_VERSION: "2" as const,
    DATA_KEY_V2: "11".repeat(32),
    DATA_KEY_CURRENT_VERSION: "2" as const,
  };
  try {
    const first = await createSessionStore(redis, firstConfig).create(randomUUID(), "active");
    const store = createSessionStore(redis, config);
    expect(await store.read(first.id)).not.toBeNull();
    const second = await store.create(randomUUID(), "active");
    expect(createKeyring(config).sessionKeys(second.id)[0]).toMatch(/^sess:2:/);
    const prior = createKeyring(firstConfig).encrypt("fictional-secret");
    const current = createKeyring(config).encrypt("fictional-secret");
    expect(current.version).toBe("2");
    expect(createKeyring(config).decrypt(prior.version, prior.value)).toBe("fictional-secret");
    expect(createKeyring(config).decrypt(current.version, current.value)).toBe("fictional-secret");
    expect(() => createKeyring(config).decrypt("3", current.value)).toThrow();
    expect(() => createKeyring(config).decrypt("1", current.value)).toThrow();
    expect(
      await createSessionStore(redis, { ...config, SESSION_PEPPER: "" }).read(first.id),
    ).toBeNull();
    expect(() => createKeyring({ ...config, DATA_KEY_V1: "" }).decrypt("1", prior.value)).toThrow();
    expect(() => loadConfig({ ...fakeEnv, SESSION_PEPPER_CURRENT_VERSION: "2" })).toThrow(
      "SESSION_PEPPER_V2",
    );
    expect(() => loadConfig({ ...fakeEnv, DATA_KEY_CURRENT_VERSION: "2" })).toThrow("DATA_KEY_V2");
  } finally {
    redis.disconnect();
  }
});

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
}

describe.skipIf(!dockerAvailable)("Redis session index", () => {
  const config = testConfig();
  const keyring = createKeyring(config);
  const sessionKey = (id: string) => keyring.sessionKeys(id)[0]!;
  const member = (id: string) => redisPrefix(config) + sessionKey(id);
  const indexKey = (agentId: string) => `agent:${agentId}:sessions`;
  let container: StartedTestContainer | undefined;
  let redis: ReturnType<typeof createRedis>;
  let store: ReturnType<typeof createSessionStore>;

  beforeAll(async () => {
    container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.REDIS_URL = `redis://${container.getHost()}:${container.getMappedPort(6379)}`;
    redis = createRedis(config);
    await redis.connect();
    store = createSessionStore(redis, config);
  });

  afterAll(async () => {
    redis?.disconnect();
    await container?.stop();
  });

  it("keeps exactly one live member after repeated rotations", async () => {
    const agentId = randomUUID();
    let { id } = await store.create(agentId, "pending_2fa");
    for (let i = 0; i < 20; i++) {
      const previous = id;
      const rotated = await store.rotate(previous, "active");
      expect(rotated).not.toBeNull();
      id = rotated!.id;
      expect(await store.peek(previous)).toBeNull();
      expect(await redis.zrange(indexKey(agentId), 0, -1)).toEqual([member(id)]);
    }
    expect(await store.peek(id)).toMatchObject({ agentId, state: "active" });
  });

  it("revokes every live session for the agent", async () => {
    const agentId = randomUUID();
    const first = await store.create(agentId, "active");
    const second = await store.create(agentId, "active");
    const rotated = (await store.rotate(first.id, "active"))!;
    const other = await store.create(randomUUID(), "active");

    await store.revokeAll(agentId);

    expect(await store.peek(rotated.id)).toBeNull();
    expect(await store.peek(second.id)).toBeNull();
    expect(await redis.exists(indexKey(agentId))).toBe(0);
    expect(await store.peek(other.id)).not.toBeNull();
  });

  it("lists only live active sessions in the current generation and keeps an old-pepper cookie", async () => {
    const agentId = randomUUID();
    const current = await store.create(agentId, "active", undefined, { generation: 1 });
    const nextConfig = {
      ...config,
      SESSION_PEPPER_V2: "fictional-second-pepper-at-least-32-characters",
      SESSION_PEPPER_CURRENT_VERSION: "2" as const,
    };
    const next = createSessionStore(redis, nextConfig);
    const other = await next.create(agentId, "active", undefined, { generation: 1 });
    await next.create(agentId, "pending_2fa", undefined, { generation: 1 });
    await next.create(agentId, "active");
    const idle = await next.create(agentId, "active", undefined, { generation: 1 });
    await next.revoke(idle.id);
    expect(await next.list(agentId, 1, current.id)).toEqual(
      expect.arrayContaining([
        { session: current.session, current: true },
        { session: other.session, current: false },
      ]),
    );
    expect(await next.list(agentId, 1, current.id)).toHaveLength(2);
    expect(await next.revokeOthers(agentId, current.id, true)).toBe(3);
    expect(await next.list(agentId, 1, current.id)).toEqual([
      { session: current.session, current: true },
    ]);
    expect(await next.revocationVersion(agentId, current.id)).toMatchObject({ kept: true });
    expect(await next.revocationVersion(agentId, other.id)).toMatchObject({ kept: false });
    expect(await next.revokeOthers(agentId, other.id, false)).toBe(-1);
    expect(await next.revokeOthers(agentId, current.id, false)).toBe(1);
    expect(await next.list(agentId, 1, current.id)).toEqual([]);
  });

  it("prunes idle-expired members and expires the index at the latest remaining deadline", async () => {
    const agentId = randomUUID();
    const idle = await store.create(agentId, "active");
    const live = await store.create(agentId, "active", Date.now() + 60_000);
    await redis.pexpire(sessionKey(idle.id), 1);
    await vi.waitFor(async () => expect(await redis.exists(sessionKey(idle.id))).toBe(0));
    expect(await redis.zscore(indexKey(agentId), member(idle.id))).not.toBeNull();

    const short = await store.create(agentId, "active", Date.now() + 10_000);

    expect(await redis.zrange(indexKey(agentId), 0, -1)).toEqual([
      member(short.id),
      member(live.id),
    ]);
    const deadline = await redis.pexpiretime(indexKey(agentId));
    expect(Math.abs(deadline - live.session.expiresAt)).toBeLessThan(1000);
  });

  it("preserves both live replacements when concurrent rotations include a duplicate claim", async () => {
    const agentId = randomUUID();
    const first = await store.create(agentId, "active");
    const second = await store.create(agentId, "active");

    const [one, duplicate, two] = await Promise.all([
      store.rotate(first.id, "active"),
      store.rotate(first.id, "active"),
      store.rotate(second.id, "active"),
    ]);

    const replacements = [one, duplicate].filter((session) => session !== null);
    expect(replacements).toHaveLength(1);
    expect(two).not.toBeNull();
    const ids = [replacements[0]!.id, two!.id];
    expect((await redis.zrange(indexKey(agentId), 0, -1)).sort()).toEqual(ids.map(member).sort());
    for (const id of ids) expect(await store.peek(id)).toMatchObject({ agentId });
  });
});
