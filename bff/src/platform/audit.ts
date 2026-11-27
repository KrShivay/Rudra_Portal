import type { Database } from "./db.js";
import { auditLog } from "./db-schema.js";
import { getRequestClient } from "./logger.js";
import {
  classifySecurityEvent,
  securityWarnings,
  type createSecurityEventCounter,
} from "./security-events.js";

export type AuditEvent = Omit<typeof auditLog.$inferInsert, "id" | "at">;

// Callers supply only non-sensitive metadata; this writer has no update/delete API.
export async function appendAudit(
  database: Database,
  event: AuditEvent,
  countSecurityEvent: ReturnType<typeof createSecurityEventCounter>,
  logger: { warn(fields: object, message: string): void },
): Promise<void> {
  const client = getRequestClient();
  const row =
    client && event.meta?.client === undefined
      ? { ...event, meta: { ...event.meta, client } }
      : event;
  try {
    await database.db.insert(auditLog).values(row);
  } catch (error) {
    countSecurityEvent("audit_write_failed");
    throw error;
  }
  const category = classifySecurityEvent(event.action, event.meta ?? undefined);
  if (category) {
    countSecurityEvent(category);
    if (securityWarnings.has(category))
      logger.warn({ security: true, category, action: event.action }, "Security audit event");
  }
}
