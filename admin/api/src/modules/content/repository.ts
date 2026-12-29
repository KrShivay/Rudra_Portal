import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { banners, notices } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

type ContentTable = typeof banners | typeof notices;
type Banner = typeof banners.$inferInsert;
type Notice = typeof notices.$inferInsert;
type ContentValues = Omit<Banner & Partial<Notice>, "id" | "updatedAt" | "updatedBy">;

function checkRange(startsAt: Date, endsAt: Date | null | undefined) {
  if (endsAt && endsAt <= startsAt)
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "End time must be after start time",
      ["endsAt"],
      { reason: "STAFF_CONTENT_END_NOT_AFTER_START" },
    );
}

export function createContentRepository(db: Database["db"], table: ContentTable) {
  const area = table === banners ? "banner" : "notice";
  const notFound = (reason: string) =>
    new ApplicationError(404, "NOT_FOUND", "Content not found", undefined, { reason });
  return {
    list: () =>
      db
        .select()
        .from(table)
        .where(isNull(table.removedAt))
        .orderBy(
          ...(table === banners ? [asc(banners.sortOrder)] : []),
          desc(table.startsAt),
          asc(table.id),
        ),
    async create(context: AuditContext, values: ContentValues) {
      checkRange(values.startsAt, values.endsAt);
      return db.transaction(async (tx) => {
        const [row] =
          table === banners
            ? await tx
                .insert(banners)
                .values({ ...values, updatedBy: context.actor!.id })
                .returning()
            : await tx
                .insert(notices)
                .values({ ...values, severity: values.severity!, updatedBy: context.actor!.id })
                .returning();
        await appendAudit(tx, context, `${area}.create`, row!.id);
        return row!;
      });
    },
    async update(context: AuditContext, id: string, values: Partial<ContentValues>) {
      return db.transaction(async (tx) => {
        const [prior] = await tx
          .select({ startsAt: table.startsAt, endsAt: table.endsAt })
          .from(table)
          .where(and(eq(table.id, id), isNull(table.removedAt)))
          .for("update");
        if (!prior) throw notFound("STAFF_CONTENT_UPDATE_ID_UNKNOWN");
        checkRange(
          values.startsAt ?? prior.startsAt,
          values.endsAt === undefined ? prior.endsAt : values.endsAt,
        );
        const patch = { ...values, updatedBy: context.actor!.id, updatedAt: new Date() };
        const [row] =
          table === banners
            ? await tx.update(banners).set(patch).where(eq(banners.id, id)).returning()
            : await tx.update(notices).set(patch).where(eq(notices.id, id)).returning();
        await appendAudit(tx, context, `${area}.update`, id);
        return row!;
      });
    },
    async remove(context: AuditContext, id: string) {
      await db.transaction(async (tx) => {
        const removed = { removedAt: new Date(), updatedBy: context.actor!.id };
        const [row] =
          table === banners
            ? await tx
                .update(banners)
                .set(removed)
                .where(and(eq(banners.id, id), isNull(banners.removedAt)))
                .returning({ id: banners.id })
            : await tx
                .update(notices)
                .set(removed)
                .where(and(eq(notices.id, id), isNull(notices.removedAt)))
                .returning({ id: notices.id });
        if (!row) throw notFound("STAFF_CONTENT_DELETE_ID_UNKNOWN");
        await appendAudit(tx, context, `${area}.delete`, id);
      });
    },
  };
}
