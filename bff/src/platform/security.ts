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
import { classifyRouteSurface } from "./surface.js";

export function registerResponseSecurityHeaders(app: FastifyInstance) {
  app.addHook("onSend", async (request, reply) => {
    const surface = classifyRouteSurface(request.routeOptions.url ?? request.url);
    if (
      request.method !== "OPTIONS" &&
      (surface === "portal" ||
        surface === "sales" ||
        surface === "onboarding" ||
        surface === "unknown") &&
      !reply.hasHeader("cache-control")
    ) {
      reply.header("Cache-Control", "no-store");
    }
    if (
      classifyRouteSurface(request.url) === "app" ||
      classifyRouteSurface(request.url) === "field"
    ) {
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
  const salesOrigin =
    config.SALES_ORIGIN ?? (config.DEPLOY_ENV === "production" ? undefined : config.PORTAL_ORIGIN);
  const makeCors = (allowedOrigin: string | undefined) => ({
    origin: (origin: string | undefined, done: (err: Error | null, allow: boolean) => void) => {
      if (origin && origin !== allowedOrigin) {
        done(
          new ApplicationError(403, "ORIGIN_FORBIDDEN", "Origin forbidden", {
            reason: "PLATFORM_CORS_ORIGIN_MISMATCH",
          }),
          false,
        );
      } else done(null, !!allowedOrigin && origin === allowedOrigin);
    },
    credentials: true,
    exposedHeaders: ["Retry-After", "X-Request-ID", "ETag"],
    allowedHeaders: [
      "Content-Type",
      "X-Requested-With",
      "X-Request-ID",
      "X-Client",
      "X-Geo",
      "X-App-Version-Code",
      "Idempotency-Key",
      "If-None-Match",
      "traceparent",
    ],
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
  });
  const portalCors = makeCors(config.PORTAL_ORIGIN);
  const salesCors = makeCors(salesOrigin);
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
      const surface = classifyRouteSurface(req.url);
      callback(null, surface === "sales" ? salesCors : portalCors);
    },
  });
  app.addHook("preValidation", async (request) => {
    const surface = classifyRouteSurface(request.routeOptions.url);
    if (
      (surface === "portal" || surface === "sales" || surface === "unknown") &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method)
    ) {
      const expectedOrigin = surface === "sales" ? salesOrigin : config.PORTAL_ORIGIN;
      const expectedXrw = surface === "sales" ? "sales" : "portal";
      if (
        !expectedOrigin ||
        request.headers.origin !== expectedOrigin ||
        request.headers["x-requested-with"] !== expectedXrw
      ) {
        throw new ApplicationError(403, "CSRF_INVALID", "Request verification failed", {
          reason: "PLATFORM_CSRF_TOKEN_MISMATCH",
        });
      }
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
  let nextPressureLogAt = 0;
  await app.register(underPressure, {
    maxEventLoopDelay: config.MAX_EVENT_LOOP_DELAY_MS,
    maxHeapUsedBytes: config.MAX_HEAP_USED_BYTES,
    maxRssBytes: config.MAX_RSS_BYTES,
    // Same answer as the plugin's own, but the log says which limit was hit.
    pressureHandler: (request, reply, limit, value) => {
      if (Date.now() >= nextPressureLogAt) {
        nextPressureLogAt = Date.now() + 5_000;
        request.log.warn({ limit, value }, "Refusing requests: load limit reached");
      }
      reply.header("Retry-After", "1");
      return Promise.reject(
        new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
          reason: "FRAMEWORK_UNAVAILABLE",
        }),
      );
    },
  });
}
