import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import {
  sessionCookie,
  sessionCookieOptions,
  type createSessionStore,
  type Session,
} from "../../platform/session.js";
import type { createFactorService } from "./factors.js";
import { maskLoginIp, signInKey, summarizeDevice, unknownDevice } from "./login-activity.js";
import type { AuditWriter } from "./service.js";

const result = z.enum([
  "success",
  "wrong_password",
  "locked",
  "two_factor_failed",
  "signed_out",
  "other_sessions_revoked",
  "all_sessions_revoked",
]);
const historyItem = z.object({
  id: z.uuid(),
  at: z.iso.datetime(),
  device: z.string(),
  ipMasked: z.string().nullable(),
  result,
  current: z.boolean(),
});
const sessionItem = z.object({
  createdAt: z.iso.datetime(),
  lastSeen: z.iso.datetime(),
  device: z.string(),
  current: z.boolean(),
});
const revokeScope = z.enum(["others", "all"]);
const errors = {
  401: problemSchema,
  403: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

// Keep the predicate in sync with the partitioned audit index.
const loginActivity = sql`${auditLog.action} in (
  'auth.login.denied', 'auth.factor.accepted', 'auth.factor.denied',
  'auth.logout', 'auth.sessions.revoked'
)`;
const activityDevice = (meta: typeof auditLog.$inferSelect.meta) =>
  typeof meta.device === "string" ? meta.device : unknownDevice;

export function loginHistoryItem(
  row: Pick<typeof auditLog.$inferSelect, "id" | "at" | "action" | "meta" | "ip">,
  session: Session,
): z.infer<typeof historyItem> {
  const results: Record<string, z.infer<typeof result>> = {
    "auth.login.denied": row.meta.reason === "ACCOUNT_LOCKED" ? "locked" : "wrong_password",
    "auth.factor.accepted": "success",
    "auth.factor.denied": "two_factor_failed",
    "auth.logout": "signed_out",
    "auth.sessions.revoked":
      row.meta.scope === "all" ? "all_sessions_revoked" : "other_sessions_revoked",
  };
  const outcome = results[row.action]!;
  return {
    id: row.id,
    at: row.at.toISOString(),
    device: activityDevice(row.meta),
    ipMasked: maskLoginIp(row.ip),
    result: outcome,
    current:
      outcome === "success" &&
      typeof row.meta.signIn === "string" &&
      row.meta.signIn === signInKey(session),
  };
}

export async function registerLoginHistoryRoutes(
  app: FastifyInstance,
  {
    database,
    redis,
    config,
    factors,
    sessions,
    audit,
  }: {
    database: Database;
    redis: Redis;
    config: Config;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifySessionRevoke">;
    sessions: Pick<ReturnType<typeof createSessionStore>, "list" | "revokeOthers">;
    audit: AuditWriter;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();

  async function limit(agentId: string, bucket: "read" | "revoke") {
    const max = bucket === "read" ? config.AUTH_IP_LIMIT : config.AUTH_MOBILE_LIMIT;
    const key = `rl:auth:session-${bucket}:${agentId}`;
    const count = Number(
      await redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        config.AUTH_WINDOW_SECONDS,
      ),
    );
    if (count > max)
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "AUTH_LOGIN_HISTORY_QUOTA_EXCEEDED",
      });
  }

  api.get(
    "/me/login-history",
    {
      schema: {
        operationId: "listLoginHistory",
        response: { 200: z.object({ items: z.array(historyItem) }), ...errors },
      },
    },
    async (request) => {
      const { session } = await factors.current(request.cookies[sessionCookie], true);
      await limit(session.agentId, "read");
      const rows = await database.db
        .select({
          id: auditLog.id,
          at: auditLog.at,
          action: auditLog.action,
          ip: auditLog.ip,
          meta: auditLog.meta,
        })
        .from(auditLog)
        .where(and(eq(auditLog.actorId, session.agentId), loginActivity))
        .orderBy(sql`${auditLog.at} desc nulls last`, sql`${auditLog.id} desc nulls last`)
        .limit(25);
      return { items: rows.map((row) => loginHistoryItem(row, session)) };
    },
  );

  api.get(
    "/me/sessions",
    {
      schema: {
        operationId: "listActiveSessions",
        response: { 200: z.object({ items: z.array(sessionItem) }), ...errors },
      },
    },
    async (request) => {
      const id = request.cookies[sessionCookie];
      const { session } = await factors.current(id, true);
      await limit(session.agentId, "read");
      const indexed = await sessions.list(session.agentId, session.generation, id!);
      const keys = indexed.flatMap(({ session }) => {
        const key = signInKey(session);
        return key ? [key] : [];
      });
      const devices = new Map<string, string>();
      if (keys.length) {
        const rows = await database.db
          .select({ meta: auditLog.meta })
          .from(auditLog)
          .where(
            and(
              eq(auditLog.actorId, session.agentId),
              loginActivity,
              eq(auditLog.action, "auth.factor.accepted"),
              gte(auditLog.at, new Date(Date.now() - config.SESSION_ABSOLUTE_SECONDS * 1000)),
              inArray(sql<string>`${auditLog.meta}->>'signIn'`, keys),
            ),
          );
        for (const { meta } of rows) {
          const key = String(meta.signIn);
          devices.set(key, devices.has(key) ? unknownDevice : activityDevice(meta));
        }
      }
      const items = indexed
        .sort(
          (a, b) =>
            Number(b.current) - Number(a.current) || b.session.lastSeen - a.session.lastSeen,
        )
        .map(({ session, current }) => ({
          createdAt: new Date(session.mfaAt ?? session.createdAt).toISOString(),
          lastSeen: new Date(session.lastSeen).toISOString(),
          device: devices.get(signInKey(session) ?? "") ?? unknownDevice,
          current,
        }));
      return { items };
    },
  );

  api.post(
    "/me/sessions/revoke",
    {
      schema: {
        operationId: "revokeSessions",
        body: z.strictObject({ scope: revokeScope, tpin: z.string().regex(/^\d{6}$/) }),
        response: { 200: z.object({ revoked: z.number().int().nonnegative() }), ...errors },
      },
    },
    async (request, reply) => {
      const id = request.cookies[sessionCookie];
      const { session } = await factors.current(id, true);
      await limit(session.agentId, "revoke");
      const { scope, tpin } = request.body;
      const context = { requestId: request.id, ip: request.ip };
      const event = {
        ...context,
        actorId: session.agentId,
        meta: { scope, device: summarizeDevice(request.headers["user-agent"]) },
      };
      await factors.verifySessionRevoke(session, tpin, context).catch(async (error: unknown) => {
        if (error instanceof ApplicationError && error.code.startsWith("TPIN_"))
          await audit({
            ...event,
            action: "auth.sessions.revoke.denied",
            meta: { ...event.meta, reason: error.code },
          });
        throw error;
      });
      await audit({ ...event, action: "auth.sessions.revoke.requested" });
      const revoked = await sessions.revokeOthers(session.agentId, id!, scope === "others");
      if (revoked < 0)
        throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
          reason: "WEB_SESSION_REVOKED_DURING_REVOKE_OTHERS",
          session: { agentId: session.agentId },
        });
      if (scope === "all") reply.clearCookie(sessionCookie, sessionCookieOptions);
      await audit({ ...event, action: "auth.sessions.revoked", meta: { ...event.meta, revoked } });
      return { revoked };
    },
  );
}
