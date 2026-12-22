import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import helmet from "@fastify/helmet";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import underPressure from "@fastify/under-pressure";
import cookie from "@fastify/cookie";
import type { Config } from "./config.js";
import { ApplicationError } from "./errors.js";
import { redisPrefix } from "./redis.js";

export function registerResponseSecurityHeaders(app: FastifyInstance) {
  app.addHook("onSend", async (request, reply) => {
    const path = request.routeOptions.url ?? request.url.split("?", 1)[0] ?? "";
    if ((path === "/v1" || path.startsWith("/v1/")) && !reply.hasHeader("cache-control")) {
      reply.header("Cache-Control", "no-store");
    }
    const rawPath = request.url.split("?", 1)[0] ?? "";
    if (rawPath === "/app" || rawPath.startsWith("/app/")) {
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

export async function registerSecurity(
  app: FastifyInstance,
  config: Config,
  redis: Redis,
  onRateLimitExceeded?: (request: FastifyRequest) => void,
) {
  await app.register(helmet, {
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
  });
  await app.register(cookie);
  const strictCors = {
    origin: (origin: string | undefined, done: (err: Error | null, allow: boolean) => void) => {
      if (origin && origin !== config.PORTAL_ORIGIN) {
        done(
          new ApplicationError(403, "ORIGIN_FORBIDDEN", "Origin forbidden", {
            reason: "PLATFORM_CORS_ORIGIN_MISMATCH",
          }),
          false,
        );
      } else done(null, origin === config.PORTAL_ORIGIN);
    },
    credentials: true,
    exposedHeaders: ["Retry-After", "X-Request-ID", "ETag"],
    allowedHeaders: [
      "Content-Type",
      "X-Requested-With",
      "X-Request-ID",
      "X-Client",
      "X-Geo",
      "Idempotency-Key",
      "If-None-Match",
      "traceparent",
    ],
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
  };
  const hostedSimOrigins = new Set([
    ...config.HOSTED_PROVIDERS.aadhaarWallet.allowedOrigins,
    ...config.HOSTED_PROVIDERS.esign.allowedOrigins,
  ]);
  await app.register(cors, {
    delegator: (req, callback) => {
      const origin = req.headers.origin;
      const host = req.headers.host?.split(":")[0];
      const originHostname = origin ? URL.parse(origin)?.hostname : undefined;
      if (
        config.DEPLOY_ENV !== "production" &&
        req.url.startsWith("/_sim/onboarding/hosted/") &&
        origin &&
        (origin === "null" || hostedSimOrigins.has(origin) || (host && originHostname === host))
      ) {
        callback(null, { origin: false });
        return;
      }
      callback(null, strictCors);
    },
  });
  app.addHook("preValidation", async (request) => {
    const route = request.routeOptions.url;
    if (
      (!route || route.startsWith("/v1/")) &&
      // Applicant routes carry a bearer token, not a cookie: no browser CSRF surface.
      !route?.startsWith("/v1/onboarding/") &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      (request.headers.origin !== config.PORTAL_ORIGIN ||
        request.headers["x-requested-with"] !== "portal")
    ) {
      throw new ApplicationError(403, "CSRF_INVALID", "Request verification failed", {
        reason: "PLATFORM_CSRF_TOKEN_MISMATCH",
      });
    }
  });
  await app.register(rateLimit, {
    redis,
    nameSpace: `${redisPrefix(config)}rl:`,
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_MS,
    skipOnError: false,
    allowList: (request) => ["/healthz", "/readyz"].includes(request.routeOptions.url ?? ""),
    onExceeded: onRateLimitExceeded,
    errorResponseBuilder: () =>
      new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "PLATFORM_GLOBAL_RATE_LIMIT_EXCEEDED",
      }),
  });
  await app.register(underPressure, {
    maxEventLoopDelay: config.MAX_EVENT_LOOP_DELAY_MS,
    maxHeapUsedBytes: config.MAX_HEAP_USED_BYTES,
    maxRssBytes: config.MAX_RSS_BYTES,
    retryAfter: 1,
  });
}
