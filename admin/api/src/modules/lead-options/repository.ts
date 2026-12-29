import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { sdkOptionHistory, sdkOptionItems, sdkOptionLists } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

const LEAD_OPTION_LIST_KEYS = [
  "businessTypeData",
  "businessPotentialData",
  "businessUpsellingData",
  "visitOutcomeData",
  "overdueCallOutcomeData",
  "nonPaymentReasonData",
] as const;

export type LeadOptionListKey = (typeof LEAD_OPTION_LIST_KEYS)[number];

const LIST_TITLES: Record<
  LeadOptionListKey,
  { titleKey: string; labelEn: string; labelHi: string }
> = {
  businessTypeData: {
    titleKey: "options.businessType.title",
    labelEn: "Business type",
    labelHi: "व्यवसाय का प्रकार",
  },
  businessPotentialData: {
    titleKey: "options.businessPotential.title",
    labelEn: "Business potential",
    labelHi: "व्यवसाय क्षमता",
  },
  businessUpsellingData: {
    titleKey: "options.businessUpselling.title",
    labelEn: "Products interested",
    labelHi: "रुचि के उत्पाद",
  },
  visitOutcomeData: {
    titleKey: "options.visitOutcome.title",
    labelEn: "Visit outcome",
    labelHi: "मुलाक़ात का नतीजा",
  },
  overdueCallOutcomeData: {
    titleKey: "options.overdueCallOutcome.title",
    labelEn: "Overdue call & visit outcome",
    labelHi: "बकाया कॉल और विज़िट परिणाम",
  },
  nonPaymentReasonData: {
    titleKey: "options.nonPaymentReason.title",
    labelEn: "Non-payment reason",
    labelHi: "भुगतान न करने का कारण",
  },
};

export function createLeadOptionsRepository(db: Database["db"]) {
  function assertListKey(listKey: string): LeadOptionListKey {
    if (!LEAD_OPTION_LIST_KEYS.includes(listKey as LeadOptionListKey)) {
      throw new ApplicationError(404, "NOT_FOUND", "Option list not found", undefined, {
        reason: "LEAD_OPTIONS_LIST_NOT_FOUND",
      });
    }
    return listKey as LeadOptionListKey;
  }

  async function listAll() {
    const [lists, items] = await Promise.all([
      db
        .select()
        .from(sdkOptionLists)
        .where(inArray(sdkOptionLists.key, [...LEAD_OPTION_LIST_KEYS])),
      db
        .select()
        .from(sdkOptionItems)
        .where(inArray(sdkOptionItems.listKey, [...LEAD_OPTION_LIST_KEYS]))
        .orderBy(asc(sdkOptionItems.sort), asc(sdkOptionItems.labelEn)),
    ]);

    return LEAD_OPTION_LIST_KEYS.map((key) => {
      const list = lists.find((l) => l.key === key);
      const meta = LIST_TITLES[key];
      return {
        key,
        titleKey: list?.titleKey ?? meta.titleKey,
        labelEn: meta.labelEn,
        labelHi: meta.labelHi,
        status: list?.status ?? "active",
        items: items
          .filter((i) => i.listKey === key)
          .map((i) => ({
            id: i.id,
            listKey: i.listKey,
            value: i.value,
            labelKey: i.labelKey,
            labelEn: i.labelEn,
            labelHi: i.labelHi,
            requiresNextDate: i.requiresNextDate,
            sort: i.sort,
            status: i.status,
            createdAt: i.createdAt.toISOString(),
            updatedAt: i.updatedAt.toISOString(),
          })),
      };
    });
  }

  async function addItem(
    rawListKey: string,
    input: {
      value: string;
      labelEn: string;
      labelHi: string;
      requiresNextDate?: boolean;
      sort?: number;
      reason: string;
    },
    context: AuditContext,
  ) {
    const listKey = assertListKey(rawListKey);
    const value = input.value.trim();
    const labelEn = input.labelEn.trim();
    const labelHi = input.labelHi.trim();
    const reason = input.reason.trim();

    if (!/^[a-z0-9_]{1,64}$/.test(value)) {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid option value", ["value"], {
        reason: "LEAD_OPTIONS_INVALID_VALUE",
        fieldErrors: { value: "FIELD_INVALID" },
      });
    }

    return db.transaction(async (tx) => {
      await tx
        .insert(sdkOptionLists)
        .values({
          key: listKey,
          titleKey: LIST_TITLES[listKey].titleKey,
          ownerRoleIds: [],
          status: "active",
        })
        .onConflictDoNothing({ target: sdkOptionLists.key });

      const existing = await tx
        .select({ id: sdkOptionItems.id, sort: sdkOptionItems.sort, value: sdkOptionItems.value })
        .from(sdkOptionItems)
        .where(eq(sdkOptionItems.listKey, listKey));

      if (existing.some((e) => e.value === value)) {
        throw new ApplicationError(409, "CONFLICT", "Option value already exists", ["value"], {
          reason: "LEAD_OPTIONS_DUPLICATE_VALUE",
          fieldErrors: { value: "FIELD_DUPLICATE" },
        });
      }

      const nextSort =
        input.sort ?? (existing.length ? Math.max(...existing.map((e) => e.sort)) + 1 : 1);
      const requiresNextDate = input.requiresNextDate ?? false;
      const labelKey = `${LIST_TITLES[listKey].titleKey.replace(/\.title$/, "")}.${value}`;
      const now = new Date();

      const [created] = await tx
        .insert(sdkOptionItems)
        .values({
          listKey,
          value,
          labelKey,
          labelEn,
          labelHi,
          requiresNextDate,
          sort: nextSort,
          status: "active",
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(sdkOptionHistory).values({
        listKey,
        itemId: created!.id,
        kind: "item_added",
        changes: { value, labelEn, labelHi, requiresNextDate, sort: nextSort },
        actorId: context.actor?.id ?? null,
        reason,
        requestId: context.requestId,
        createdAt: now,
      });

      await appendAudit(tx, context, "admin.lead_options.item_add", `${listKey}:${value}`, reason);

      return {
        id: created!.id,
        listKey: created!.listKey,
        value: created!.value,
        labelKey: created!.labelKey,
        labelEn: created!.labelEn,
        labelHi: created!.labelHi,
        requiresNextDate: created!.requiresNextDate,
        sort: created!.sort,
        status: created!.status,
        createdAt: created!.createdAt.toISOString(),
        updatedAt: created!.updatedAt.toISOString(),
      };
    });
  }

  async function updateItem(
    rawListKey: string,
    itemId: string,
    input: {
      labelEn?: string;
      labelHi?: string;
      requiresNextDate?: boolean;
      sort?: number;
      status?: "active" | "disabled";
      reason: string;
    },
    context: AuditContext,
  ) {
    const listKey = assertListKey(rawListKey);
    const reason = input.reason.trim();

    return db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(sdkOptionItems)
        .where(and(eq(sdkOptionItems.id, itemId), eq(sdkOptionItems.listKey, listKey)))
        .for("update");

      if (!current) {
        throw new ApplicationError(404, "NOT_FOUND", "Option item not found", undefined, {
          reason: "LEAD_OPTIONS_ITEM_NOT_FOUND",
        });
      }

      const nextLabelEn = input.labelEn !== undefined ? input.labelEn.trim() : current.labelEn;
      const nextLabelHi = input.labelHi !== undefined ? input.labelHi.trim() : current.labelHi;
      const nextRequiresNextDate =
        input.requiresNextDate !== undefined ? input.requiresNextDate : current.requiresNextDate;
      const nextSort = input.sort !== undefined ? input.sort : current.sort;
      const nextStatus = input.status ?? current.status;
      const now = new Date();

      const changes: Record<string, { old: unknown; new: unknown }> = {};
      if (nextLabelEn !== current.labelEn)
        changes.labelEn = { old: current.labelEn, new: nextLabelEn };
      if (nextLabelHi !== current.labelHi)
        changes.labelHi = { old: current.labelHi, new: nextLabelHi };
      if (nextRequiresNextDate !== current.requiresNextDate)
        changes.requiresNextDate = { old: current.requiresNextDate, new: nextRequiresNextDate };
      if (nextSort !== current.sort) changes.sort = { old: current.sort, new: nextSort };
      if (nextStatus !== current.status) changes.status = { old: current.status, new: nextStatus };

      const [updated] = await tx
        .update(sdkOptionItems)
        .set({
          labelEn: nextLabelEn,
          labelHi: nextLabelHi,
          requiresNextDate: nextRequiresNextDate,
          sort: nextSort,
          status: nextStatus,
          updatedAt: now,
        })
        .where(eq(sdkOptionItems.id, itemId))
        .returning();

      const kind =
        changes.status && Object.keys(changes).length === 1
          ? "item_status_changed"
          : changes.sort && Object.keys(changes).length === 1
            ? "item_reordered"
            : "item_updated";

      await tx.insert(sdkOptionHistory).values({
        listKey,
        itemId,
        kind,
        changes,
        actorId: context.actor?.id ?? null,
        reason,
        requestId: context.requestId,
        createdAt: now,
      });

      await appendAudit(
        tx,
        context,
        "admin.lead_options.item_update",
        `${listKey}:${current.value}`,
        reason,
      );

      return {
        id: updated!.id,
        listKey: updated!.listKey,
        value: updated!.value,
        labelKey: updated!.labelKey,
        labelEn: updated!.labelEn,
        labelHi: updated!.labelHi,
        requiresNextDate: updated!.requiresNextDate,
        sort: updated!.sort,
        status: updated!.status,
        createdAt: updated!.createdAt.toISOString(),
        updatedAt: updated!.updatedAt.toISOString(),
      };
    });
  }

  async function reorderItems(
    rawListKey: string,
    input: { orderedIds: string[]; reason: string },
    context: AuditContext,
  ) {
    const listKey = assertListKey(rawListKey);
    const reason = input.reason.trim();
    const uniqueIds = [...new Set(input.orderedIds)];

    return db.transaction(async (tx) => {
      const items = await tx
        .select()
        .from(sdkOptionItems)
        .where(eq(sdkOptionItems.listKey, listKey))
        .orderBy(asc(sdkOptionItems.id))
        .for("update");

      const itemIds = new Set(items.map((i) => i.id));
      if (uniqueIds.length !== items.length || uniqueIds.some((id) => !itemIds.has(id))) {
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "Ordered IDs must match list items",
          ["orderedIds"],
          {
            reason: "LEAD_OPTIONS_REORDER_INVALID",
            fieldErrors: { orderedIds: "FIELD_INVALID" },
          },
        );
      }

      const now = new Date();
      for (let idx = 0; idx < uniqueIds.length; idx += 1) {
        await tx
          .update(sdkOptionItems)
          .set({ sort: idx + 1, updatedAt: now })
          .where(eq(sdkOptionItems.id, uniqueIds[idx]!));
      }

      await tx.insert(sdkOptionHistory).values({
        listKey,
        kind: "item_reordered",
        changes: { orderedIds: uniqueIds },
        actorId: context.actor?.id ?? null,
        reason,
        requestId: context.requestId,
        createdAt: now,
      });

      await appendAudit(tx, context, "admin.lead_options.reorder", listKey, reason);
      return { status: "ok" as const };
    });
  }

  async function listHistory(rawListKey: string) {
    const listKey = assertListKey(rawListKey);
    const rows = await db
      .select()
      .from(sdkOptionHistory)
      .where(eq(sdkOptionHistory.listKey, listKey))
      .orderBy(desc(sdkOptionHistory.createdAt), desc(sdkOptionHistory.id))
      .limit(100);

    return {
      listKey,
      items: rows.map((r) => ({
        id: r.id,
        listKey: r.listKey,
        itemId: r.itemId,
        kind: r.kind,
        changes: r.changes,
        actorId: r.actorId,
        reason: r.reason,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  return {
    listAll,
    addItem,
    updateItem,
    reorderItems,
    listHistory,
  };
}
