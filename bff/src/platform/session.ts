import type { Database } from "./db.js";
import { saveSessionGeo } from "./session-geo.js";
import { randomBytes, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "./config.js";
import { createKeyring } from "./keyring.js";

export function sessionCookieName(config: Config) {
  return config.SESSION_COOKIE_SECURE ? "__Host-sid" : "sid";
}

export function sessionCookieSettings(config: Config) {
  return {
    name: sessionCookieName(config),
    options: {
      secure: config.SESSION_COOKIE_SECURE,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    } as const,
  };
}

export let sessionCookie = "__Host-sid";
type SessionCookieOptions = {
  secure: boolean;
  httpOnly: true;
  sameSite: "lax";
  path: "/";
};
export let sessionCookieOptions: SessionCookieOptions = sessionCookieSettings({
  SESSION_COOKIE_SECURE: true,
} as Config).options;

export function configureSessionCookie(config: Config) {
  const settings = sessionCookieSettings(config);
  sessionCookie = settings.name;
  sessionCookieOptions = settings.options;
}
const recordSchema = z.object({
  agentId: z.uuid(),
  state: z.enum(["pending_2fa", "active"]),
  generation: z.number().int().default(0),
  mfaAt: z.number().optional(),
  deviceId: z.uuid().optional(),
  createdAt: z.number(),
  lastSeen: z.number(),
  expiresAt: z.number(),
});
export type Session = z.infer<typeof recordSchema>;

export const appAccessTrackingKey = (agentId: string) => `app:agent:${agentId}:access`;
export const sessionOwnerKey = (agentId: string) => `agent:${agentId}:session-owner`;

// Keep expired records briefly so a subsequent guard can identify the elapsed deadline.
const expiryDiagnosticMs = 60_000;
const appAccessDiagnosticMs = 600_000;

// Atomic read/touch prevents an in-flight request from resurrecting a revoked ID.
const touchScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local s = cjson.decode(raw)
local now = tonumber(ARGV[1])
local idle = tonumber(ARGV[2])
if now >= math.min(s.expiresAt, s.lastSeen + idle) then
  local kind = s.expiresAt <= s.lastSeen + idle and 'absolute' or 'idle'
  return {kind, s.agentId, s.deviceId or ''}
end
s.lastSeen = now
local ttl = math.min(idle, s.expiresAt - now)
redis.call('SET', KEYS[1], cjson.encode(s), 'PX', ttl + tonumber(ARGV[3]))
return cjson.encode(s)`;

// Consume the old credential and record its replacement together.
const rotateScript = `
-- session-rotate
local raw = redis.call('GETDEL', KEYS[1])
if not raw then return nil end
local session = cjson.decode(raw)
if tonumber(ARGV[1]) >= math.min(session.expiresAt, session.lastSeen + tonumber(ARGV[2])) then
  return 'expired'
end
redis.call('SET', KEYS[2], cjson.encode({agentId=session.agentId, deviceId=session.deviceId}),
  'PX', ARGV[3])
return raw`;

export function createSessionStore(
  redis: Redis,
  config: Config,
  now = Date.now,
  db?: Database["db"],
) {
  const keyring = createKeyring(config);
  const keys = (id: string) => (/^[A-Za-z0-9_-]{43}$/.test(id) ? keyring.sessionKeys(id) : []);
  const revocationKey = (agentId: string) => `agent:${agentId}:session-revocation`;
  async function revoke(id: string | undefined) {
    if (id && keys(id).length) await redis.del(...keys(id));
  }
  async function create(
    agentId: string,
    state: Session["state"],
    expiresAt = now() + config.SESSION_ABSOLUTE_SECONDS * 1000,
    evidence: Pick<Session, "generation" | "mfaAt" | "deviceId"> = { generation: 0 },
  ) {
    const id = randomBytes(32).toString("base64url");
    const timestamp = now();
    const session: Session = {
      agentId,
      state,
      createdAt: timestamp,
      lastSeen: timestamp,
      expiresAt,
      ...evidence,
    };
    const ttl = Math.min(config.SESSION_IDLE_SECONDS * 1000, expiresAt - timestamp);
    if (ttl <= 0) throw new Error("Cannot create expired session");
    await redis.eval(
      `-- session-index-create
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ARGV[3])
-- Includes the old key consumed by GETDEL during rotation.
local members = redis.call('ZRANGE', KEYS[2], 0, -1)
for _, key in ipairs(members) do
  if redis.call('EXISTS', key) == 0 then redis.call('ZREM', KEYS[2], key) end
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
redis.call('ZADD', KEYS[2], ARGV[4], KEYS[1])
local latest = redis.call('ZRANGE', KEYS[2], -1, -1, 'WITHSCORES')
redis.call('PEXPIRE', KEYS[2], tonumber(latest[2]) - tonumber(ARGV[3]))
return 1`,
      2,
      keyring.sessionKeys(id)[0]!,
      `agent:${agentId}:sessions`,
      JSON.stringify(session),
      ttl + expiryDiagnosticMs,
      timestamp,
      expiresAt,
    );
    await saveSessionGeo(db, keyring.sessionKeys(id)[0]!, agentId);
    return { id, session };
  }
  async function createExclusive(
    agentId: string,
    state: Session["state"],
    expiresAt: number,
    evidence: Pick<Session, "generation" | "mfaAt" | "deviceId">,
    scope: "web_and_app_each" | "one_total",
    appAccessTtlMs = appAccessDiagnosticMs,
  ) {
    const id = randomBytes(32).toString("base64url");
    const timestamp = now();
    const session: Session = {
      agentId,
      state,
      createdAt: timestamp,
      lastSeen: timestamp,
      expiresAt,
      ...evidence,
    };
    const ttl = Math.min(config.SESSION_IDLE_SECONDS * 1000, expiresAt - timestamp);
    if (ttl <= 0) throw new Error("Cannot create expired session");
    const sessionKey = keyring.sessionKeys(id)[0]!;
    const [revokedWeb, revokedApp] = (await redis.eval(
      `-- session-index-create-exclusive
local now = tonumber(ARGV[3])
local idle = tonumber(ARGV[5])
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now)
local members = redis.call('ZRANGE', KEYS[2], 0, -1)
local revokedWeb = 0
for _, key in ipairs(members) do
  local raw = redis.call('GET', key)
  if not raw then
    redis.call('ZREM', KEYS[2], key)
  else
    local s = cjson.decode(raw)
    if s.state == 'active' then
      local rem = math.min(idle, s.expiresAt - now)
      if rem > 0 then
        revokedWeb = revokedWeb + 1
        redis.call('SET', key .. ':single_session_replaced',
          cjson.encode({agentId=s.agentId, deviceId=s.deviceId}), 'PX', rem)
      end
      redis.call('DEL', key)
      redis.call('ZREM', KEYS[2], key)
    end
  end
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
redis.call('ZADD', KEYS[2], ARGV[4], KEYS[1])
local latest = redis.call('ZRANGE', KEYS[2], -1, -1, 'WITHSCORES')
if latest[2] then
  redis.call('PEXPIRE', KEYS[2], math.max(1, tonumber(latest[2]) - now))
end
redis.call('SET', KEYS[3], ARGV[6] .. string.char(10) .. KEYS[1], 'PX', ARGV[7])
local revokedApp = 0
if ARGV[8] == '1' then
  local appKey = redis.call('GET', KEYS[4])
  if appKey then
    local appRaw = redis.call('GET', appKey)
    if appRaw then
      revokedApp = 1
      redis.call('SET', appKey .. ':single_session_replaced', appRaw, 'PX', tonumber(ARGV[9]))
      redis.call('DEL', appKey)
    end
    redis.call('DEL', KEYS[4])
  end
  redis.call('SET', KEYS[5], 'web:' .. KEYS[1], 'PX', ARGV[7])
end
return { revokedWeb, revokedApp }`,
      5,
      sessionKey,
      `agent:${agentId}:sessions`,
      revocationKey(agentId),
      appAccessTrackingKey(agentId),
      sessionOwnerKey(agentId),
      JSON.stringify(session),
      ttl + expiryDiagnosticMs,
      timestamp,
      expiresAt,
      config.SESSION_IDLE_SECONDS * 1000,
      randomUUID(),
      config.SESSION_ABSOLUTE_SECONDS * 1000,
      scope === "one_total" ? "1" : "0",
      appAccessTtlMs,
    )) as [number, number];
    await saveSessionGeo(db, sessionKey, agentId);
    const prefix = redis.options.keyPrefix ?? "";
    return {
      id,
      session,
      revokedWeb: Number(revokedWeb),
      revokedApp: Number(revokedApp),
      ownerToken: `web:${prefix}${sessionKey}`,
    };
  }
  async function readWithExpiry(id: string | undefined) {
    let expiry:
      | {
          kind: "idle" | "absolute" | "replaced" | "single_session_replaced";
          agentId: string;
          deviceId?: string;
        }
      | undefined;
    if (id) {
      for (const key of keys(id)) {
        const raw = await redis.eval(
          touchScript,
          1,
          key,
          now(),
          config.SESSION_IDLE_SECONDS * 1000,
          expiryDiagnosticMs,
        );
        if (typeof raw === "string") {
          const session = recordSchema.parse(JSON.parse(raw));
          await saveSessionGeo(db, key, session.agentId);
          return { session };
        }
        if (Array.isArray(raw) && (raw[0] === "idle" || raw[0] === "absolute"))
          expiry ??= { kind: raw[0], agentId: raw[1], deviceId: raw[2] || undefined };
        else if (raw === null) {
          const singleReplaced = await redis.get(`${key}:single_session_replaced`);
          if (singleReplaced) {
            const previous = recordSchema
              .pick({ agentId: true, deviceId: true })
              .parse(JSON.parse(singleReplaced));
            expiry ??= { kind: "single_session_replaced", ...previous };
          } else {
            const replaced = await redis.get(`${key}:replaced`);
            if (replaced) {
              const previous = recordSchema
                .pick({ agentId: true, deviceId: true })
                .parse(JSON.parse(replaced));
              expiry ??= { kind: "replaced", ...previous };
            }
          }
        }
      }
    }
    return { expiry };
  }
  async function read(id: string | undefined): Promise<Session | null> {
    return (await readWithExpiry(id)).session ?? null;
  }
  async function peek(id: string | undefined): Promise<Session | null> {
    if (!id) return null;
    for (const key of keys(id)) {
      const raw = await redis.get(key);
      if (!raw) continue;
      const session = recordSchema.parse(JSON.parse(raw));
      if (
        now() >= session.expiresAt ||
        now() - session.lastSeen >= config.SESSION_IDLE_SECONDS * 1000
      )
        return null;
      return session;
    }
    return null;
  }
  return {
    create,
    read,
    readWithExpiry,
    peek,
    revoke,
    async list(agentId: string, generation: number, currentId: string) {
      const prefix = redis.options.keyPrefix ?? "";
      const currentKeys = keys(currentId).map((key) => prefix + key);
      const timestamp = now();
      const records = (await redis.eval(
        `-- session-index-list
local rows = {}
for _, key in ipairs(redis.call('ZRANGEBYSCORE', KEYS[1], '(' .. ARGV[1], '+inf')) do
  local raw = redis.call('GET', key)
  if raw then
    local current = 0
    for i = 2, #ARGV do if key == ARGV[i] then current = 1 end end
    table.insert(rows, { raw, current })
  end
end
return rows`,
        1,
        `agent:${agentId}:sessions`,
        timestamp,
        ...currentKeys,
      )) as [string, 0 | 1][];
      return records.flatMap(([raw, current]) => {
        const session = recordSchema.parse(JSON.parse(raw));
        return session.agentId === agentId &&
          session.state === "active" &&
          session.generation === generation &&
          timestamp - session.lastSeen < config.SESSION_IDLE_SECONDS * 1000
          ? [{ session, current: current === 1 }]
          : [];
      });
    },
    // A factor rotation checks this before consuming the old key and after creating the new one.
    async revocationVersion(agentId: string, id: string) {
      const value = await redis.get(revocationKey(agentId));
      const [version, keptKey] = value?.split("\n") ?? [];
      const prefix = redis.options.keyPrefix ?? "";
      return { version, kept: keys(id).some((key) => prefix + key === keptKey) };
    },
    async revokeOthers(agentId: string, currentId: string, keepCurrent: boolean) {
      return Number(
        await redis.eval(
          `-- session-index-revoke-others
local members = redis.call('ZRANGE', KEYS[1], 0, -1)
local current
for i = 7, #ARGV do
  local raw = redis.call('GET', ARGV[i])
  if raw then
    local session = cjson.decode(raw)
    if session.agentId == ARGV[1] and session.state == 'active' and
       session.expiresAt > tonumber(ARGV[4]) and
       tonumber(ARGV[4]) - session.lastSeen < tonumber(ARGV[5]) then
      current = ARGV[i]
      break
    end
  end
end
if not current then return -1 end
local kept = ARGV[2] == '1' and current or ''
redis.call('SET', KEYS[2], ARGV[3] .. string.char(10) .. kept, 'PX', ARGV[6])
local revoked = 0
for _, key in ipairs(members) do
  if key ~= kept then
    local raw = redis.call('GET', key)
    if raw then
      local session = cjson.decode(raw)
      if session.expiresAt > tonumber(ARGV[4]) and
         tonumber(ARGV[4]) - session.lastSeen < tonumber(ARGV[5]) then
        revoked = revoked + 1
      end
      redis.call('DEL', key)
    end
    redis.call('ZREM', KEYS[1], key)
  end
end
return revoked`,
          2,
          `agent:${agentId}:sessions`,
          revocationKey(agentId),
          agentId,
          Number(keepCurrent),
          randomUUID(),
          now(),
          config.SESSION_IDLE_SECONDS * 1000,
          config.SESSION_ABSOLUTE_SECONDS * 1000,
          ...keys(currentId).map((key) => (redis.options.keyPrefix ?? "") + key),
        ),
      );
    },
    async revokeAll(agentId: string) {
      await redis.eval(
        `-- session-index-revoke
local members = redis.call('ZRANGE', KEYS[1], 0, -1)
for _, key in ipairs(members) do redis.call('DEL', key) end
redis.call('DEL', KEYS[1])
return #members`,
        1,
        `agent:${agentId}:sessions`,
      );
    },
    async rotate(
      id: string,
      state: Session["state"],
      evidence: Partial<Pick<Session, "generation" | "mfaAt">> = {},
      singleSession?: "web_and_app_each" | "one_total",
    ) {
      for (const key of keys(id)) {
        const raw = await redis.eval(
          rotateScript,
          2,
          key,
          `${key}:replaced`,
          now(),
          config.SESSION_IDLE_SECONDS * 1000,
          expiryDiagnosticMs,
        );
        if (raw === "expired") return null;
        if (typeof raw !== "string") continue;
        const prior = recordSchema.parse(JSON.parse(raw));
        const nextEvidence = {
          generation: prior.generation,
          mfaAt: prior.mfaAt,
          deviceId: prior.deviceId,
          ...evidence,
        };
        if (singleSession) {
          return createExclusive(
            prior.agentId,
            state,
            prior.expiresAt,
            nextEvidence,
            singleSession,
          );
        }
        return create(prior.agentId, state, prior.expiresAt, nextEvidence);
      }
      return null;
    },
  };
}
