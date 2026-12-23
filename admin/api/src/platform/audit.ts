import type { FastifyBaseLogger, FastifyRequest } from "fastify";
import { parseClientHeader } from "@rd/server-kit/client-header";
import type { Database } from "./db.js";
import { auditLog, backofficeUsers } from "./db-schema.js";
import { classifySecurityEvent, countSecurityEvent, securityWarnings } from "./security-events.js";

export type Role = typeof backofficeUsers.$inferSelect.role;
export type AuditContext = {
  requestId: string;
  ip: string;
  client?: string;
  actor?: { id: string; role: Role };
  logger?: Pick<FastifyBaseLogger, "warn">;
};

export function auditContext(request: FastifyRequest, actor?: AuditContext["actor"]): AuditContext {
  return {
    requestId: request.id,
    ip: request.ip,
    client: parseClientHeader(request.headers["x-client"]),
    actor,
    logger: request.server.log,
  };
}

// Use the mutation's transaction. Credit metadata only carries the amount and masked reference.
export async function appendAudit(
  db: Pick<Database["db"], "insert">,
  context: AuditContext,
  action: string,
  target?: string,
  reason?: string,
  credit?: { amount: number; utrMasked: string | null },
  extra?: Record<string, unknown>,
) {
  const auditAction = `admin.${action}`;
  try {
    await db.insert(auditLog).values({
      requestId: context.requestId,
      ip: context.ip,
      actorId: context.actor?.id,
      action: auditAction,
      target,
      meta: {
        actor: "backoffice",
        role: context.actor?.role,
        reason,
        ...credit,
        ...extra,
        ...(context.client ? { client: context.client } : {}),
      },
    });
  } catch (error) {
    countSecurityEvent("audit_write_failed");
    throw error;
  }
  const category = classifySecurityEvent(action, reason);
  if (category) {
    countSecurityEvent(category);
    if (securityWarnings.has(category))
      context.logger?.warn(
        { security: true, category, action: auditAction },
        "Security audit event",
      );
  }
}
