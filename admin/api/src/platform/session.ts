import { createHash, randomBytes } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "./config.js";

export function sessionCookieName(config: Config) {
  return config.SESSION_COOKIE_SECURE ? "__Host-asid" : "asid";
}

export function sessionCookieSettings(config: Config) {
  return {
    name: sessionCookieName(config),
    options: {
      secure: config.SESSION_COOKIE_SECURE,
      httpOnly: true,
      sameSite: "strict",
      path: "/",
    } as const,
  };
}

export let sessionCookie = "__Host-asid";
type SessionCookieOptions = {
  secure: boolean;
  httpOnly: true;
  sameSite: "strict";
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

const sessionSchema = z.object({
  userId: z.uuid(),
  generation: z.number().int(),
  expiresAt: z.number(),
});
export type Session = z.infer<typeof sessionSchema>;

// Atomic read/touch prevents an in-flight request from resurrecting a revoked ID.
const touchScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local session = cjson.decode(raw)
local remaining = session.expiresAt - tonumber(ARGV[1])
if remaining <= 0 then
  redis.call('DEL', KEYS[1])
  return nil
end
redis.call('PEXPIRE', KEYS[1], math.min(remaining, tonumber(ARGV[2])))
return raw`;

export function createSessionStore(redis: Redis, config: Config, now = Date.now) {
  const idleMs = config.ADMIN_SESSION_IDLE_SECONDS * 1000;
  const key = (id: string | undefined) =>
    id && /^[A-Za-z0-9_-]{43}$/.test(id)
      ? `session:${createHash("sha256").update(id).update(config.ADMIN_SESSION_PEPPER).digest("hex")}`
      : undefined;

  async function issue(userId: string, generation: number, expiresAt: number) {
    const ttl = Math.min(idleMs, expiresAt - now());
    if (ttl <= 0) return null;
    const id = randomBytes(32).toString("base64url");
    await redis.set(key(id)!, JSON.stringify({ userId, generation, expiresAt }), "PX", ttl);
    return id;
  }

  async function revoke(id: string | undefined) {
    const sessionKey = key(id);
    if (sessionKey) await redis.del(sessionKey);
  }

  return {
    async login(priorId: string | undefined, userId: string, generation: number) {
      await revoke(priorId);
      return issue(userId, generation, now() + config.ADMIN_SESSION_ABSOLUTE_SECONDS * 1000);
    },
    async read(id: string | undefined): Promise<Session | null> {
      const sessionKey = key(id);
      if (!sessionKey) return null;
      const raw = await redis.eval(touchScript, 1, sessionKey, now(), idleMs);
      return typeof raw === "string" ? sessionSchema.parse(JSON.parse(raw)) : null;
    },
    revoke,
    async rotate(id: string, session: Session, generation: number) {
      // A concurrent logout or rotation must win once it consumes the old key.
      if (!(await redis.getdel(key(id)!))) return null;
      return issue(session.userId, generation, session.expiresAt);
    },
  };
}
