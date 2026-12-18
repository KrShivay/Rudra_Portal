import { and, eq, count, isNull, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { agents, devices, pushTokens } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import type { createFactorService } from "../auth/factors.js";
import type { AuditWriter } from "../auth/service.js";

export function createPushTokenRepository(database: Database) {
  return {
    async upsert(agentId: string, input: { deviceId: string; token: string; platform: string }) {
      await database.db.transaction(async (tx) => {
        // Serialize transfers sharing either identifier across agents/instances.
        for (const key of [`push-device:${input.deviceId}`, `push-token:${input.token}`].sort())
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
        // Serialize the per-agent device quota across BFF instances.
        await tx.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId)).for("update");
        await tx
          .delete(pushTokens)
          .where(or(eq(pushTokens.deviceId, input.deviceId), eq(pushTokens.token, input.token)));
        const [total] = await tx
          .select({ value: count() })
          .from(pushTokens)
          .where(eq(pushTokens.agentId, agentId));
        if (total!.value >= 20)
          throw new ApplicationError(429, "RATE_LIMITED", "Push device limit reached", {
            reason: "AGENTS_PUSH_DEVICE_LIMIT_REACHED",
          });
        // A shared browser moves to its latest authenticated registrant.
        await tx
          .insert(devices)
          .values({ id: input.deviceId, agentId, label: input.platform })
          .onConflictDoUpdate({
            target: devices.id,
            set: {
              agentId,
              label: input.platform,
              lastSeen: new Date(),
              trusted: sql`case when ${devices.agentId} = ${agentId} then ${devices.trusted} else false end`,
            },
          });
        await tx.insert(pushTokens).values({ agentId, ...input });
      });
    },
    async remove(agentId: string, deviceId: string) {
      await database.db
        .delete(pushTokens)
        .where(and(eq(pushTokens.agentId, agentId), eq(pushTokens.deviceId, deviceId)));
    },
    async tokens(agentId: string) {
      return database.db
        .select({ token: pushTokens.token, platform: pushTokens.platform })
        .from(pushTokens)
        .where(and(eq(pushTokens.agentId, agentId), isNull(pushTokens.revokedAt)));
    },
    async revoke(token: string) {
      await database.db
        .update(pushTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(pushTokens.token, token), isNull(pushTokens.revokedAt)));
    },
  };
}
export async function registerPushTokenRoutes(
  app: FastifyInstance,
  factors: ReturnType<typeof createFactorService>,
  repository: Pick<ReturnType<typeof createPushTokenRepository>, "upsert" | "remove">,
  audit: AuditWriter,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const response = {
    200: z.object({ status: z.literal("ok") }),
    401: problemSchema,
    403: problemSchema,
    422: problemSchema,
    429: problemSchema,
    503: problemSchema,
  };
  api.post(
    "/push-tokens",
    {
      schema: {
        operationId: "registerPushToken",
        body: z.strictObject({
          deviceId: z.uuid(),
          token: z.string().min(16).max(4096).regex(/^\S+$/),
          platform: z.enum(["web", "android", "ios"]),
        }),
        response,
      },
    },
    async (r) => {
      const { session } = await factors.currentFor(r, true, true);
      await repository.upsert(session.agentId, r.body);
      await audit({
        requestId: r.id,
        ip: r.ip,
        actorId: session.agentId,
        action: "push.token.registered",
      });
      return { status: "ok" as const };
    },
  );
  api.delete(
    "/push-tokens",
    {
      schema: {
        operationId: "deletePushToken",
        body: z.strictObject({ deviceId: z.uuid() }),
        response,
      },
    },
    async (r) => {
      const { session } = await factors.currentFor(r, true, true);
      await repository.remove(session.agentId, r.body.deviceId);
      await audit({
        requestId: r.id,
        ip: r.ip,
        actorId: session.agentId,
        action: "push.token.deleted",
      });
      return { status: "ok" as const };
    },
  );
}
