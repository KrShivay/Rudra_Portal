import { and, asc, eq, exists, isNull, or } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { downloads, entitlements } from "../../platform/db-schema.js";

export function createDownloadRepository(db: Database["db"]) {
  const {
    id,
    title,
    category,
    service,
    description,
    contentType,
    size,
    data,
    active,
    sortOrder,
    removedAt,
  } = downloads;
  const visibleTo = (agentId: string) =>
    and(
      eq(active, true),
      isNull(removedAt),
      or(
        isNull(service),
        exists(
          db
            .select({ serviceCode: entitlements.serviceCode })
            .from(entitlements)
            .where(
              and(
                eq(entitlements.agentId, agentId),
                eq(entitlements.serviceCode, service),
                eq(entitlements.enabled, true),
              ),
            ),
        ),
      ),
    );

  return {
    list: async (agentId: string) =>
      db
        .select({ id, title, category, service, description, contentType, size })
        .from(downloads)
        .where(visibleTo(agentId))
        .orderBy(asc(category), asc(sortOrder), asc(id)),
    async file(agentId: string, downloadId: string) {
      const [row] = await db
        .select({ contentType, data })
        .from(downloads)
        .where(and(eq(id, downloadId), visibleTo(agentId)));
      return row;
    },
  };
}
