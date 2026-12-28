import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Redis } from "ioredis";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { setRequestActor } from "../../platform/logger.js";
import { classifyRouteSurface } from "../../platform/surface.js";
import { hash, sessionExpired } from "../app-auth/crypto.js";
import type { SalesEmployeeProfile, SalesRepository, SalesSurface } from "./repository.js";

interface SalesActor extends SalesEmployeeProfile {
  sessionId: string;
  surface: SalesSurface;
  deviceId?: string;
  familyId?: string;
}

declare module "fastify" {
  interface FastifyRequest {
    salesActor: SalesActor | null;
  }
}

export const FIELD_ACCESS_TTL_SECONDS = 600;
const expiryDiagnosticMs = 60_000;
const fieldAccessPattern = /^Bearer\s+(slfa_[A-Za-z0-9_-]{43,})$/i;

function salesSessionCookieName(config: Config) {
  return config.SESSION_COOKIE_SECURE ? "__Host-sales_sid" : "sales_sid";
}

export function salesSessionCookieSettings(config: Config) {
  return {
    name: salesSessionCookieName(config),
    options: {
      secure: config.SESSION_COOKIE_SECURE,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    } as const,
  };
}

const salesWebSessionKey = (id: string) => `sales:sess:${hash(id)}`;
const salesEmpSessionsKey = (employeeId: string) => `sales:emp:${employeeId}:sessions`;
const fieldAccessKey = (token: string) => `field:access:${hash(token)}`;
const fieldEmpAccessKey = (employeeId: string) => `field:emp:${employeeId}:access`;

interface StoredWebSession {
  sessionId: string;
  employeeId: string;
  generation: number;
  createdAt: number;
  lastSeen: number;
  expiresAt: number;
}

export interface StoredFieldAccess {
  sessionId: string;
  employeeId: string;
  deviceId: string;
  familyId: string;
  generation: number;
}

const touchWebScript = `-- sales-web-touch
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local s = cjson.decode(raw)
local now = tonumber(ARGV[1])
local idle = tonumber(ARGV[2])
if now >= math.min(s.expiresAt, s.lastSeen + idle) then
  redis.call('DEL', KEYS[1])
  return 'expired'
end
s.lastSeen = now
local ttl = math.min(idle, s.expiresAt - now)
redis.call('SET', KEYS[1], cjson.encode(s), 'PX', ttl + tonumber(ARGV[3]))
return cjson.encode(s)`;

const createWebExclusiveScript = `-- sales-web-create-exclusive
local now = tonumber(ARGV[2])
local idle = tonumber(ARGV[3])
local absTtl = tonumber(ARGV[4])
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now)
local members = redis.call('ZRANGE', KEYS[2], 0, -1)
for _, wkey in ipairs(members) do
  if wkey ~= KEYS[1] then
    local raw = redis.call('GET', wkey)
    if raw then
      local s = cjson.decode(raw)
      local rem = math.min(idle, s.expiresAt - now)
      if rem > 0 then
        redis.call('SET', wkey .. ':single_session_replaced', raw, 'PX', rem)
      end
      redis.call('DEL', wkey)
    end
  end
  redis.call('ZREM', KEYS[2], wkey)
end
local oldFieldKey = redis.call('GET', KEYS[3])
if oldFieldKey then
  local oldFieldRaw = redis.call('GET', oldFieldKey)
  if oldFieldRaw then
    redis.call('SET', oldFieldKey .. ':single_session_replaced', oldFieldRaw, 'PX', tonumber(ARGV[5]))
    redis.call('DEL', oldFieldKey)
  end
  redis.call('DEL', KEYS[3])
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', math.min(idle, absTtl) + tonumber(ARGV[6]))
redis.call('ZADD', KEYS[2], now + absTtl, KEYS[1])
redis.call('PEXPIRE', KEYS[2], absTtl)
return 1`;

const createFieldExclusiveScript = `-- sales-field-create-exclusive
local oldFieldKey = redis.call('GET', KEYS[2])
if oldFieldKey and oldFieldKey ~= KEYS[1] then
  local oldFieldRaw = redis.call('GET', oldFieldKey)
  if oldFieldRaw then
    redis.call('SET', oldFieldKey .. ':single_session_replaced', oldFieldRaw, 'PX', tonumber(ARGV[2]))
    redis.call('DEL', oldFieldKey)
  end
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', tonumber(ARGV[2]))
redis.call('SET', KEYS[2], KEYS[1], 'PX', tonumber(ARGV[2]))
local now = tonumber(ARGV[3])
local idle = tonumber(ARGV[4])
redis.call('ZREMRANGEBYSCORE', KEYS[3], '-inf', now)
local members = redis.call('ZRANGE', KEYS[3], 0, -1)
for _, wkey in ipairs(members) do
  local raw = redis.call('GET', wkey)
  if raw then
    local s = cjson.decode(raw)
    local rem = math.min(idle, s.expiresAt - now)
    if rem > 0 then
      redis.call('SET', wkey .. ':single_session_replaced', raw, 'PX', rem)
    end
    redis.call('DEL', wkey)
  end
  redis.call('ZREM', KEYS[3], wkey)
end
return 1`;

export function createSalesSessionManager(redis: Redis, config: Config, clock = Date.now) {
  return {
    async issueWebSession(input: { sessionId: string; employeeId: string; generation: number }) {
      const id = randomBytes(32).toString("base64url");
      const now = clock();
      const absMs = config.SESSION_ABSOLUTE_SECONDS * 1000;
      const idleMs = config.SESSION_IDLE_SECONDS * 1000;
      const expiresAt = now + absMs;
      const session: StoredWebSession = {
        sessionId: input.sessionId,
        employeeId: input.employeeId,
        generation: input.generation,
        createdAt: now,
        lastSeen: now,
        expiresAt,
      };
      await redis.eval(
        createWebExclusiveScript,
        3,
        salesWebSessionKey(id),
        salesEmpSessionsKey(input.employeeId),
        fieldEmpAccessKey(input.employeeId),
        JSON.stringify(session),
        now,
        idleMs,
        absMs,
        FIELD_ACCESS_TTL_SECONDS * 1000,
        expiryDiagnosticMs,
      );
      return { cookieValue: id, expiresAt: new Date(expiresAt) };
    },

    async issueFieldAccess(input: StoredFieldAccess) {
      const token = `slfa_${randomBytes(32).toString("base64url")}`;
      const now = clock();
      await redis.eval(
        createFieldExclusiveScript,
        3,
        fieldAccessKey(token),
        fieldEmpAccessKey(input.employeeId),
        salesEmpSessionsKey(input.employeeId),
        JSON.stringify(input),
        FIELD_ACCESS_TTL_SECONDS * 1000,
        now,
        config.SESSION_IDLE_SECONDS * 1000,
      );
      return token;
    },

    async revokeFieldAccessForEmployee(employeeId: string) {
      const key = await redis.get(fieldEmpAccessKey(employeeId));
      if (key) await redis.del(key);
      await redis.del(fieldEmpAccessKey(employeeId));
    },

    async clearWebSession(cookieValue: string) {
      await redis.del(salesWebSessionKey(cookieValue));
    },

    async clearFieldAccess(token: string) {
      await redis.del(fieldAccessKey(token));
    },
  };
}

export function createSalesWebGuard(
  redis: Redis,
  config: Config,
  repository: Pick<SalesRepository, "validateLiveSession"> | undefined,
  clock = Date.now,
): preHandlerHookHandler {
  const cookieName = salesSessionCookieName(config);
  return async (request: FastifyRequest) => {
    const cookieValue = request.cookies?.[cookieName];
    if (!cookieValue || !/^[A-Za-z0-9_-]{43}$/.test(cookieValue)) {
      throw sessionExpired("SALES_COOKIE_MISSING");
    }
    const key = salesWebSessionKey(cookieValue);
    const result = await redis.eval(
      touchWebScript,
      1,
      key,
      clock(),
      config.SESSION_IDLE_SECONDS * 1000,
      expiryDiagnosticMs,
    );
    if (!result) {
      const replaced = await redis.get(`${key}:single_session_replaced`);
      if (replaced) {
        throw new ApplicationError(
          401,
          "SESSION_REPLACED",
          "You were signed out because your account signed in on another device.",
          { reason: "SALES_WEB_SINGLE_SESSION_REPLACED" },
        );
      }
      throw sessionExpired("SALES_WEB_SESSION_MISSING");
    }
    if (result === "expired") {
      throw sessionExpired("SALES_WEB_SESSION_EXPIRED");
    }
    const stored = JSON.parse(String(result)) as StoredWebSession;
    setRequestActor("sales", stored.employeeId, request);
    if (!repository) throw sessionExpired("SALES_WEB_REPOSITORY_UNAVAILABLE");

    const live = await repository.validateLiveSession({
      sessionId: stored.sessionId,
      employeeId: stored.employeeId,
      generation: stored.generation,
      surface: "sales",
    });
    if (live.status === "error") {
      await redis.del(key);
      throw live.error;
    }
    request.salesActor = {
      ...live.profile,
      sessionId: stored.sessionId,
      surface: "sales",
    };
  };
}

export function createFieldAppGuard(
  redis: Pick<Redis, "get" | "del">,
  repository: Pick<SalesRepository, "validateLiveSession"> | undefined,
): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    const authorization = request.headers.authorization;
    if (!authorization) throw sessionExpired("FIELD_TOKEN_MISSING");
    const token = fieldAccessPattern.exec(authorization)?.[1];
    if (!token?.startsWith("slfa_")) throw sessionExpired("FIELD_TOKEN_MALFORMED");
    const key = fieldAccessKey(token);
    const raw = await redis.get(key);
    if (!raw) {
      const replaced = await redis.get(`${key}:single_session_replaced`);
      if (replaced) {
        throw new ApplicationError(
          401,
          "SESSION_REPLACED",
          "You were signed out because your account signed in on another device.",
          { reason: "FIELD_ACCESS_SINGLE_SESSION_REPLACED" },
        );
      }
      throw sessionExpired("FIELD_TOKEN_EXPIRED");
    }
    const stored = JSON.parse(raw) as StoredFieldAccess;
    setRequestActor("sales", stored.employeeId, request, { deviceId: stored.deviceId });
    if (!repository) throw sessionExpired("FIELD_REPOSITORY_UNAVAILABLE");

    const live = await repository.validateLiveSession({
      sessionId: stored.sessionId,
      employeeId: stored.employeeId,
      generation: stored.generation,
      surface: "field",
      deviceId: stored.deviceId,
    });
    if (live.status === "error") {
      await redis.del(key);
      throw live.error;
    }
    request.salesActor = {
      ...live.profile,
      sessionId: stored.sessionId,
      surface: "field",
      deviceId: stored.deviceId,
      familyId: stored.familyId,
    };
  };
}

export function rejectFieldTokensOutsideField(app: FastifyInstance) {
  app.addHook("onRequest", async (request) => {
    if (
      classifyRouteSurface(request.url) !== "field" &&
      /^Bearer\s+slfa_/i.test(request.headers.authorization ?? "")
    ) {
      throw new ApplicationError(401, "FIELD_TOKEN_WRONG_SURFACE", "FIELD_TOKEN_WRONG_SURFACE", {
        reason: "SALES_FIELD_TOKEN_WRONG_SURFACE",
      });
    }
  });
}
