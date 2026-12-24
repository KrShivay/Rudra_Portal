import { createHash, randomBytes } from "node:crypto";
import { dummyPasswordHash, verifyPassword } from "@rd/server-kit/password";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { AuditWriter } from "../auth/service.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { classifyRouteSurface } from "../../platform/surface.js";
import { sdkClients } from "./schema.js";
import type { SdkClientRecord, SdkSession } from "./types.js";

const sdkAuthorization = /^Bearer sdk_/i;
const tokenPattern = /^Bearer (sdk_[a-zA-Z0-9_-]{43,})$/i;
const quotaScript =
  "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n";

export const MAX_SDK_SESSION_TTL_SECONDS = 1800;
const PARTNER_RATE_LIMIT_MAX = 60;
const PARTNER_RATE_LIMIT_WINDOW_SECONDS = 60;

const sdkSessionSchema = z.object({
  clientDbId: z.string(),
  clientId: z.string(),
  tenant: z.string(),
  subject: z.string(),
  journeys: z.array(z.string()),
  origins: z.array(z.string()),
  expiresAt: z.number(),
});

export function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function parseBasicAuthHeader(
  header: string | undefined,
): { clientId: string; secret: string } | null {
  if (!header) return null;
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(header.trim());
  if (!match) return null;
  const decoded = Buffer.from(match[1]!, "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon <= 0) return null;
  const clientId = decoded.slice(0, colon);
  const secret = decoded.slice(colon + 1);
  if (!clientId || !secret) return null;
  return { clientId, secret };
}

// Keep SDK bearer tokens out of portal, app, and onboarding routes.
export function rejectSdkTokensOutsideSdk(app: FastifyInstance) {
  app.addHook("onRequest", async (request) => {
    if (
      sdkAuthorization.test(request.headers.authorization ?? "") &&
      classifyRouteSurface(request.url) !== "sdk"
    ) {
      throw new ApplicationError(401, "SDK_TOKEN_WRONG_SURFACE", "Wrong credential type", {
        reason: "SDK_BEARER_WRONG_SURFACE",
      });
    }
  });
}

export interface SdkClientRepository {
  findByClientId(clientId: string): Promise<SdkClientRecord | null>;
  isActive(clientDbId: string): Promise<boolean>;
}

export function createSdkClientRepository(db?: Database["db"]): SdkClientRepository {
  const unavailable = () => {
    throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
      reason: "SDK_CLIENT_DATABASE_MISSING",
    });
  };
  return {
    async findByClientId(clientId: string) {
      if (!db) return unavailable();
      const [row] = await db
        .select({
          id: sdkClients.id,
          tenant: sdkClients.tenant,
          name: sdkClients.name,
          clientId: sdkClients.clientId,
          secretHash: sdkClients.secretHash,
          allowedJourneys: sdkClients.allowedJourneys,
          allowedOrigins: sdkClients.allowedOrigins,
          status: sdkClients.status,
        })
        .from(sdkClients)
        .where(eq(sdkClients.clientId, clientId))
        .limit(1);
      return row ?? null;
    },
    async isActive(clientDbId: string) {
      if (!db) return unavailable();
      const [row] = await db
        .select({ status: sdkClients.status })
        .from(sdkClients)
        .where(eq(sdkClients.id, clientDbId))
        .limit(1);
      return row?.status === "active";
    },
  };
}

export function createSdkAuth(options: {
  redis: Redis;
  clients: SdkClientRepository;
  audit: AuditWriter;
  now?: () => number;
  rateLimitMax?: number;
  rateLimitWindowSeconds?: number;
}) {
  const {
    redis,
    clients,
    audit,
    now = Date.now,
    rateLimitMax = PARTNER_RATE_LIMIT_MAX,
    rateLimitWindowSeconds = PARTNER_RATE_LIMIT_WINDOW_SECONDS,
  } = options;

  const tokenKey = (token: string) => `sdk:token:${sha256Hex(token)}`;
  const requests = new WeakMap<FastifyRequest, SdkSession>();

  async function enforcePartnerRateLimit(clientId: string) {
    const count = Number(
      await redis.eval(quotaScript, 1, `rl:sdk:partner:${clientId}`, rateLimitWindowSeconds),
    );
    if (count > rateLimitMax) {
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "SDK_CLIENT_AUTH_QUOTA_EXCEEDED",
      });
    }
  }

  async function issueSession(params: {
    authHeader: string | undefined;
    subject: string;
    journeys?: string[];
    ttlSeconds?: number;
    requestId: string;
    ip: string;
  }) {
    const creds = parseBasicAuthHeader(params.authHeader);
    if (!creds) {
      await verifyPassword(await dummyPasswordHash, "invalid");
      throw new ApplicationError(401, "SDK_CLIENT_AUTH_FAILED", "Client authentication failed", {
        reason: "SDK_CLIENT_AUTH_HEADER_INVALID",
      });
    }

    await enforcePartnerRateLimit(creds.clientId);

    const client = await clients.findByClientId(creds.clientId);
    const hashToCheck = client ? client.secretHash : await dummyPasswordHash;
    const validSecret = await verifyPassword(hashToCheck, creds.secret);
    if (!client || !validSecret) {
      await audit({
        requestId: params.requestId,
        ip: params.ip,
        action: "sdk.session.denied",
        meta: { clientId: creds.clientId, reason: "invalid_credentials" },
      });
      throw new ApplicationError(401, "SDK_CLIENT_AUTH_FAILED", "Client authentication failed", {
        reason: "SDK_CLIENT_CREDENTIALS_REJECTED",
      });
    }

    if (client.status !== "active") {
      await audit({
        requestId: params.requestId,
        ip: params.ip,
        action: "sdk.session.denied",
        meta: { clientId: client.clientId, reason: "client_disabled" },
      });
      throw new ApplicationError(401, "SDK_CLIENT_DISABLED", "This SDK client is disabled", {
        reason: "SDK_CLIENT_AUTH_DISABLED",
      });
    }

    const requestedJourneys = params.journeys ?? client.allowedJourneys;
    const allowedSet = new Set(client.allowedJourneys);
    const disallowed = requestedJourneys.filter((j) => !allowedSet.has(j));
    if (disallowed.length > 0) {
      await audit({
        requestId: params.requestId,
        ip: params.ip,
        action: "sdk.session.denied",
        meta: { clientId: client.clientId, reason: "journey_scope_exceeded" },
      });
      throw new ApplicationError(
        403,
        "SDK_JOURNEY_FORBIDDEN",
        "Requested journeys exceed client scope",
        { reason: "SDK_TOKEN_REQUEST_SCOPE_EXCEEDED" },
      );
    }

    const ttl = Math.min(
      Math.max(params.ttlSeconds ?? MAX_SDK_SESSION_TTL_SECONDS, 1),
      MAX_SDK_SESSION_TTL_SECONDS,
    );
    const token = `sdk_${randomBytes(32).toString("base64url")}`;
    const expiresAt = now() + ttl * 1000;
    const session: SdkSession = {
      clientDbId: client.id,
      clientId: client.clientId,
      tenant: client.tenant,
      subject: params.subject,
      journeys: [...new Set(requestedJourneys)],
      origins: client.allowedOrigins,
      expiresAt,
    };

    await redis.set(tokenKey(token), JSON.stringify(session), "EX", ttl);
    await audit({
      requestId: params.requestId,
      ip: params.ip,
      action: "sdk.session.issued",
      meta: {
        clientId: client.clientId,
        tenant: client.tenant,
        subject: params.subject,
        journeys: session.journeys,
        ttlSeconds: ttl,
      },
    });

    return {
      token,
      tokenType: "Bearer" as const,
      expiresIn: ttl,
      expiresAt: new Date(expiresAt).toISOString(),
      tenant: client.tenant,
      journeys: session.journeys,
      origins: session.origins,
    };
  }

  async function authorize(request: FastifyRequest) {
    const match = tokenPattern.exec(request.headers.authorization ?? "");
    if (!match) {
      throw new ApplicationError(
        401,
        "SDK_TOKEN_REQUIRED",
        "A valid SDK bearer token is required",
        { reason: "SDK_BEARER_HEADER_INVALID" },
      );
    }
    const token = match[1]!;
    const key = tokenKey(token);
    const raw = await redis.get(key);
    if (!raw) {
      throw new ApplicationError(
        401,
        "SDK_TOKEN_REQUIRED",
        "A valid SDK bearer token is required",
        { reason: "SDK_TOKEN_RECORD_MISSING" },
      );
    }
    const parsed = sdkSessionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.expiresAt <= now()) {
      await redis.del(key);
      throw new ApplicationError(
        401,
        "SDK_TOKEN_REQUIRED",
        "A valid SDK bearer token is required",
        { reason: "SDK_TOKEN_RECORD_INVALID_OR_EXPIRED" },
      );
    }
    const active = await clients.isActive(parsed.data.clientDbId);
    if (!active) {
      await redis.del(key);
      throw new ApplicationError(401, "SDK_CLIENT_DISABLED", "This SDK client is disabled", {
        reason: "SDK_TOKEN_CLIENT_DISABLED",
      });
    }
    requests.set(request, parsed.data);
  }

  function session(request: FastifyRequest): SdkSession {
    const current = requests.get(request);
    if (!current) {
      throw new ApplicationError(
        401,
        "SDK_TOKEN_REQUIRED",
        "A valid SDK bearer token is required",
        { reason: "SDK_REQUEST_SESSION_MISSING" },
      );
    }
    return current;
  }

  return {
    issueSession,
    authorize,
    session,
  };
}
