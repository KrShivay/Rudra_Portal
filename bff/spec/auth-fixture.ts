import { vi } from "vitest";
import type { Config } from "../src/platform/config.js";
import { createRedis } from "../src/platform/redis.js";

// Redis command transport only; production stores/services/routes are exercised unchanged.
export function memoryRedis(config: Config, now = Date.now) {
  const redis = createRedis(config);
  const rows = new Map<string, { value: string; expires: number }>();
  const indexes = new Map<string, Set<string>>();
  const read = (key: string) => {
    const row = rows.get(key);
    if (row && row.expires <= now()) rows.delete(key);
    return rows.get(key)?.value ?? null;
  };
  vi.spyOn(redis, "set").mockImplementation((...args: unknown[]) => {
    const [key, value, mode, duration] = args as [string, string, string, number];
    rows.set(key, { value, expires: now() + duration * (mode === "EX" ? 1000 : 1) });
    return Promise.resolve("OK");
  });
  vi.spyOn(redis, "del").mockImplementation((...keys: unknown[]) =>
    Promise.resolve(keys.filter((key) => rows.delete(String(key))).length),
  );
  vi.spyOn(redis, "get").mockImplementation((key) => Promise.resolve(read(String(key))));
  vi.spyOn(redis, "getdel").mockImplementation((key) => {
    const value = read(String(key));
    rows.delete(String(key));
    return Promise.resolve(value);
  });
  vi.spyOn(redis, "eval").mockImplementation((...args: unknown[]) => {
    const [script, , key, timestamp, idle, grace] = args as [
      string,
      number,
      string,
      number,
      number,
      number,
    ];
    if (script.includes("session-rotate")) {
      const [, , prior, marker, at, window, duration] = args as [
        string,
        number,
        string,
        string,
        number,
        number,
        number,
      ];
      const raw = read(prior);
      rows.delete(prior);
      if (!raw) return Promise.resolve(null);
      const { agentId, deviceId, expiresAt, lastSeen } = JSON.parse(raw);
      if (at >= Math.min(expiresAt, lastSeen + window)) return Promise.resolve("expired");
      rows.set(marker, { value: JSON.stringify({ agentId, deviceId }), expires: at + duration });
      return Promise.resolve(raw);
    }
    if (script.includes("session-index-create")) {
      const [, , sessionKey, indexKey, value, ttl] = args as [
        string,
        number,
        string,
        string,
        string,
        number,
      ];
      rows.set(sessionKey, { value, expires: now() + Number(ttl) });
      const members = indexes.get(indexKey) ?? new Set<string>();
      members.add(sessionKey);
      indexes.set(indexKey, members);
      return Promise.resolve(1);
    }
    if (script.includes("session-index-revoke")) {
      for (const member of indexes.get(key) ?? []) rows.delete(member);
      indexes.delete(key);
      return Promise.resolve(1);
    }
    if (script.includes("INCR")) {
      const count = Number(read(key) ?? 0) + 1;
      rows.set(key, {
        value: String(count),
        expires: rows.get(key)?.expires ?? now() + timestamp * 1000,
      });
      return Promise.resolve(count);
    }
    const raw = read(key);
    if (!raw) return Promise.resolve(null);
    const session = JSON.parse(raw) as {
      expiresAt: number;
      lastSeen: number;
      agentId: string;
      deviceId?: string;
    };
    if (timestamp >= session.expiresAt || timestamp - session.lastSeen >= idle) {
      return Promise.resolve([
        session.expiresAt <= session.lastSeen + idle ? "absolute" : "idle",
        session.agentId,
        session.deviceId ?? "",
      ]);
    }
    session.lastSeen = timestamp;
    const value = JSON.stringify(session);
    rows.set(key, {
      value,
      expires: timestamp + Math.min(idle, session.expiresAt - timestamp) + grace,
    });
    return Promise.resolve(value);
  });
  Object.assign(redis, {
    rateLimit: (
      _key: string,
      window: number,
      _max: number,
      _continue: boolean,
      _backoff: boolean,
      done: (error: null, result: [number, number]) => void,
    ) => done(null, [1, window]),
  });
  return { redis, rows };
}
