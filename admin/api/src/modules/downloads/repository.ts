import { asc, eq, getTableColumns } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { downloads } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

const { data, ...metadata } = getTableColumns(downloads);
void data;
type Values = Omit<typeof downloads.$inferInsert, "id">;
const notFound = (reason: string) =>
  new ApplicationError(404, "NOT_FOUND", "Download not found", undefined, { reason });

export function createDownloadRepository(db: Database["db"]) {
  return {
    list: async () =>
      db
        .select(metadata)
        .from(downloads)
        .orderBy(asc(downloads.category), asc(downloads.sortOrder), asc(downloads.id)),
    create: (context: AuditContext, values: Values) =>
      db.transaction(async (tx) => {
        const [item] = await tx.insert(downloads).values(values).returning(metadata);
        await appendAudit(tx, context, "download.create", item!.id);
        return item!;
      }),
    update: (context: AuditContext, id: string, values: Partial<Values>) =>
      db.transaction(async (tx) => {
        const [item] = await tx
          .update(downloads)
          .set(values)
          .where(eq(downloads.id, id))
          .returning(metadata);
        if (!item) throw notFound("STAFF_DOWNLOAD_UPDATE_ID_UNKNOWN");
        await appendAudit(tx, context, "download.update", id);
        return item;
      }),
    remove: (context: AuditContext, id: string) =>
      db.transaction(async (tx) => {
        const [item] = await tx
          .delete(downloads)
          .where(eq(downloads.id, id))
          .returning({ id: downloads.id });
        if (!item) throw notFound("STAFF_DOWNLOAD_DELETE_ID_UNKNOWN");
        await appendAudit(tx, context, "download.delete", id);
      }),
  };
}
