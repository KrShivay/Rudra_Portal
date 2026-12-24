import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import helmet from "@fastify/helmet";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import cookie from "@fastify/cookie";
import type { Config } from "./config.js";
import { ApplicationError } from "./errors.js";
import { classifyAdminRouteSurface } from "./surface.js";

export const bootstrapPath = "/admin/auth/v1/bootstrap";

// Uses Redis' configured admin: key prefix.
export const loginIpLimit = { max: 60, timeWindow: 900_000 };

export async function limitLoginEmail(redis: Redis, email: string) {
  const key = `login:email:${createHash("sha256").update(email).digest("hex")}`;
  const [count, ttl] = (await redis.eval(
    `local count = redis.call('INCR', KEYS[1])
     if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
     return {count, redis.call('PTTL', KEYS[1])}`,
    1,
    key,
    loginIpLimit.timeWindow,
  )) as [number, number];
  return count > 10 ? Math.max(1, Math.ceil(ttl / 1000)) : null;
}

export function registerResponseSecurityHeaders(app: FastifyInstance) {
  app.addHook("onSend", async (_request, reply) => {
    if (!reply.hasHeader("cache-control")) {
      reply.header("Cache-Control", "no-store");
    }
    if (!reply.hasHeader("x-content-type-options")) {
      reply.header("X-Content-Type-Options", "nosniff");
    }
    if (!reply.hasHeader("referrer-policy")) {
      reply.header("Referrer-Policy", "no-referrer");
    }
    if (!reply.hasHeader("cross-origin-resource-policy")) {
      reply.header("Cross-Origin-Resource-Policy", "same-site");
    }
  });
}

export async function registerSecurity(app: FastifyInstance, config: Config, redis: Redis) {
  const allowedOrigin = (origin: string | undefined) =>
    Boolean(origin && (origin === config.ADMIN_WEB_ORIGIN || origin === config.KYC_WEB_ORIGIN));
  const sharedAuthPaths = new Set([
    "/admin/auth/v1/login",
    "/admin/auth/v1/logout",
    "/admin/auth/v1/me",
    "/admin/auth/v1/password/change",
  ]);
  const brandPath = "/admin/config/v1/brand";
  await app.register(helmet, {
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
  });
  await app.register(cookie);
  await app.register(cors, {
    origin: (origin, done) => {
      if (origin && !allowedOrigin(origin))
        done(
          new ApplicationError(403, "ORIGIN_FORBIDDEN", "Origin forbidden", undefined, {
            reason: "STAFF_CORS_REQUEST_ORIGIN_DENIED",
          }),
          false,
        );
      else done(null, allowedOrigin(origin));
    },
    credentials: true,
    exposedHeaders: ["Retry-After", "X-Request-ID", "Content-Disposition", "ETag"],
    allowedHeaders: [
      "Content-Type",
      "X-Requested-With",
      "X-Request-ID",
      "X-Client",
      "If-None-Match",
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  });
  // The CORS plugin handles browser preflights before this hook.
  app.addHook("onRequest", async (request) => {
    const path = request.url.split("?", 1)[0]!;
    const surface = classifyAdminRouteSurface(path);
    const kycAllowed = surface === "kyc" || sharedAuthPaths.has(path) || path === brandPath;
    if (config.KYC_WEB_ORIGIN && request.headers.origin === config.KYC_WEB_ORIGIN && !kycAllowed)
      throw new ApplicationError(403, "ORIGIN_FORBIDDEN", "Origin forbidden", undefined, {
        reason: "STAFF_SURFACE_REQUEST_ORIGIN_DENIED",
      });
    if (request.method === "POST" && path === bootstrapPath) return;
    if (
      request.method !== "GET" &&
      (!allowedOrigin(request.headers.origin) || request.headers["x-requested-with"] !== "admin")
    ) {
      throw new ApplicationError(403, "CSRF_INVALID", "Request verification failed", undefined, {
        reason: "STAFF_WRITE_REQUEST_ORIGIN_OR_HEADER_INVALID",
      });
    }
  });
  await app.register(rateLimit, {
    global: false,
    redis,
    nameSpace: "login:ip:",
    skipOnError: false,
    errorResponseBuilder: () =>
      new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", undefined, {
        reason: "STAFF_SECURITY_IP_RATE_EXCEEDED",
      }),
  });
}
