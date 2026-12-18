import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { sha256Hex } from "./auth.js";
import { sdkOptionItems, sdkOptionLists } from "./schema.js";

export interface SdkOptionItem {
  value: string;
  labelKey: string;
  labelEn: string;
  parentValue: string | null;
  sort: number;
}

interface SdkOptionListResult {
  sourceId: string;
  titleKey: string;
  items: SdkOptionItem[];
  etag: string;
}

export interface SdkOptionSource {
  getOptions(params: {
    sourceId: string;
    q?: string;
    parent?: string;
  }): Promise<SdkOptionListResult | null>;
}

const MAX_OPTION_RESULTS = 50;

export function filterAndRankOptions(
  items: SdkOptionItem[],
  q?: string,
  parent?: string,
): SdkOptionItem[] {
  const byParent =
    parent !== undefined && parent !== ""
      ? items.filter((item) => item.parentValue === parent)
      : items;
  const query = q?.trim().toLowerCase() ?? "";
  if (!query) return byParent.slice(0, MAX_OPTION_RESULTS);

  const prefix: SdkOptionItem[] = [];
  const contains: SdkOptionItem[] = [];
  for (const item of byParent) {
    const label = item.labelEn.toLowerCase();
    if (label.startsWith(query)) {
      prefix.push(item);
    } else if (label.includes(query)) {
      contains.push(item);
    }
  }
  return [...prefix, ...contains].slice(0, MAX_OPTION_RESULTS);
}

export function createDbOptionSource(db?: Database["db"]): SdkOptionSource {
  return {
    async getOptions({ sourceId, q, parent }) {
      if (!db) {
        throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
          reason: "SDK_OPTIONS_DATABASE_MISSING",
        });
      }
      const [list] = await db
        .select({ key: sdkOptionLists.key, titleKey: sdkOptionLists.titleKey })
        .from(sdkOptionLists)
        .where(and(eq(sdkOptionLists.key, sourceId), eq(sdkOptionLists.status, "active")))
        .limit(1);

      if (!list) return null;

      const rows = await db
        .select({
          value: sdkOptionItems.value,
          labelKey: sdkOptionItems.labelKey,
          labelEn: sdkOptionItems.labelEn,
          parentValue: sdkOptionItems.parentValue,
          sort: sdkOptionItems.sort,
        })
        .from(sdkOptionItems)
        .where(and(eq(sdkOptionItems.listKey, sourceId), eq(sdkOptionItems.status, "active")))
        .orderBy(asc(sdkOptionItems.sort), asc(sdkOptionItems.labelEn));

      const filtered = filterAndRankOptions(rows, q, parent);
      const etag = sha256Hex(
        JSON.stringify({ sourceId, titleKey: list.titleKey, items: filtered }),
      );
      return {
        sourceId: list.key,
        titleKey: list.titleKey,
        items: filtered,
        etag,
      };
    },
  };
}
