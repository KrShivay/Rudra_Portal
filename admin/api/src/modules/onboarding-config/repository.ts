import {
  defaultOnboardingConfig,
  defaultOnboardingConfigChecksum,
  ONBOARDING_CONFIG_WRITE_LOCK,
  onboardingConfigChecksum,
  SEED_ONBOARDING_CONFIG_VERSION,
  withDefaultFields,
} from "@rd/server-kit/onboarding-config-server";
import {
  migrateOnboardingConfigToV2,
  onboardingConfigSchema,
  type OnboardingConfig,
} from "@rd/server-kit/onboarding-config";
import { desc, eq, inArray, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { auditLog, onboardingConfigs as configs } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { diffConfig } from "./diff.js";

type DB = Database["db"];
type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Row = typeof configs.$inferSelect;
type ActorContext = AuditContext & { actor: NonNullable<AuditContext["actor"]> };

const metadata = {
  id: configs.id,
  version: configs.version,
  status: configs.status,
  checksum: configs.checksum,
  createdAt: configs.createdAt,
  createdBy: configs.createdBy,
  publishedAt: configs.publishedAt,
  // Admin publication and its audit row share the transaction timestamp.
  publishedBy: sql<string | null>`case when ${configs.publishedAt} is not null then
    coalesce((select ${auditLog.actorId}::text from ${auditLog}
      where ${auditLog.target} = ${configs}.${sql.identifier(configs.id.name)}::text
        and ${auditLog.at} = ${configs.publishedAt}
        and ${auditLog.action} in ('admin.onboarding_config.publish', 'admin.onboarding_config.rollback')
      order by ${auditLog.at} desc limit 1), ${configs.createdBy}) end`,
};

function serialize<T extends Pick<Row, "createdAt" | "publishedAt">>(row: T) {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

function found<T>(row: T | undefined): T {
  if (!row)
    throw new ApplicationError(404, "CONFIG_NOT_FOUND", "Onboarding version not found", undefined, {
      reason: "STAFF_ONBOARDING_CONFIG_VERSION_ID_UNKNOWN",
    });
  return withStoredDefaults(row);
}

// Versions saved before a field key existed get its default, so they still parse and diff cleanly.
function withStoredDefaults<T>(row: T): T {
  const body = (row as { body?: unknown }).body;
  return body ? { ...row, body: withDefaultFields(body) } : row;
}

function conflict(reason: string, message: string): never {
  throw new ApplicationError(409, "CONFIG_CONFLICT", message, undefined, { reason });
}

async function get(tx: Pick<DB, "select">, id: string) {
  const [row] = await tx.select().from(configs).where(eq(configs.id, id));
  return found(row);
}

async function insertDraft(tx: Tx, body: OnboardingConfig, actor: string) {
  const [latest] = await tx
    .select({ version: configs.version })
    .from(configs)
    .orderBy(desc(configs.version))
    .limit(1);
  if (!latest) {
    // Keep version 1 available for legacy applications that fall back to the seed.
    await tx.insert(configs).values({
      version: SEED_ONBOARDING_CONFIG_VERSION,
      status: "published",
      body: defaultOnboardingConfig,
      checksum: defaultOnboardingConfigChecksum,
      createdBy: "system:seed",
      publishedAt: new Date(),
    });
  }
  const [draft] = await tx
    .insert(configs)
    .values({
      version: (latest?.version ?? SEED_ONBOARDING_CONFIG_VERSION) + 1,
      status: "draft",
      body,
      checksum: onboardingConfigChecksum(body),
      createdBy: actor,
    })
    .returning();
  return draft!;
}

async function publish(tx: Tx, draft: Row, expectedCurrentVersion: number | null) {
  const [previous] = await tx.select().from(configs).where(eq(configs.status, "published"));
  if ((previous?.version ?? null) !== expectedCurrentVersion) {
    conflict(
      "STAFF_ONBOARDING_CONFIG_PUBLISHED_VERSION_CHANGED",
      "The published version changed. Review the latest version and try again.",
    );
  }
  onboardingConfigSchema.parse(draft.body);
  if (previous) {
    await tx.update(configs).set({ status: "retired" }).where(eq(configs.id, previous.id));
  }
  const [published] = await tx
    .update(configs)
    .set({ status: "published", publishedAt: sql`now()` })
    .where(eq(configs.id, draft.id))
    .returning();
  return published!;
}

export function createOnboardingConfigRepository(db: DB) {
  function write<T>(work: (tx: Tx) => Promise<T>) {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${ONBOARDING_CONFIG_WRITE_LOCK}, 0))`,
      );
      return work(tx);
    });
  }

  return {
    async list() {
      const rows = await db.select(metadata).from(configs).orderBy(desc(configs.version));
      return rows.map(serialize);
    },
    async get(id: string) {
      const [row] = await db
        .select({ ...metadata, body: configs.body })
        .from(configs)
        .where(eq(configs.id, id));
      return serialize(found(row));
    },
    async compare(fromId: string | undefined, toId: string) {
      const rows = await db
        .select()
        .from(configs)
        .where(
          fromId
            ? inArray(configs.id, [fromId, toId])
            : or(eq(configs.id, toId), eq(configs.status, "published")),
        );
      return {
        from: fromId
          ? found(rows.find((row) => row.id === fromId))
          : (() => {
              const published = rows.find((row) => row.status === "published");
              return published && withStoredDefaults(published);
            })(),
        to: found(rows.find((row) => row.id === toId)),
      };
    },
    create(context: ActorContext, sourceId?: string) {
      return write(async (tx) => {
        const source = sourceId ? await get(tx, sourceId) : undefined;
        const body = source ? onboardingConfigSchema.parse(source.body) : defaultOnboardingConfig;
        const draft = await insertDraft(tx, body, context.actor.id);
        await appendAudit(
          tx,
          context,
          "onboarding_config.create",
          draft.id,
          source
            ? `Version ${draft.version} from version ${source.version}`
            : `Version ${draft.version}`,
        );
        return serialize({ ...draft, publishedBy: null });
      });
    },
    update(context: ActorContext, id: string, body: OnboardingConfig, expectedChecksum?: string) {
      return write(async (tx) => {
        const draft = await get(tx, id);
        if (draft.status !== "draft")
          conflict("STAFF_ONBOARDING_CONFIG_EDIT_TARGET_NOT_DRAFT", "Only drafts can be edited.");
        if (expectedChecksum && draft.checksum !== expectedChecksum) {
          conflict(
            "STAFF_ONBOARDING_CONFIG_EDIT_DRAFT_CHECKSUM_CHANGED",
            "The draft changed. Reopen it before editing.",
          );
        }
        const [updated] = await tx
          .update(configs)
          .set({ body, checksum: onboardingConfigChecksum(body) })
          .where(eq(configs.id, id))
          .returning();
        await appendAudit(tx, context, "onboarding_config.update", id, `Version ${draft.version}`);
        return serialize({ ...updated!, publishedBy: null });
      });
    },
    convert(context: ActorContext, id: string, expectedChecksum?: string) {
      return write(async (tx) => {
        const draft = await get(tx, id);
        if (draft.status !== "draft")
          conflict(
            "STAFF_ONBOARDING_CONFIG_CONVERT_TARGET_NOT_DRAFT",
            "Only drafts can be edited.",
          );
        if (expectedChecksum && draft.checksum !== expectedChecksum) {
          conflict(
            "STAFF_ONBOARDING_CONFIG_CONVERT_DRAFT_CHECKSUM_CHANGED",
            "The draft changed. Reopen it before editing.",
          );
        }
        const converted = migrateOnboardingConfigToV2(draft.body);
        const [updated] = await tx
          .update(configs)
          .set({ body: converted, checksum: onboardingConfigChecksum(converted) })
          .where(eq(configs.id, id))
          .returning();
        await appendAudit(
          tx,
          context,
          "onboarding_config.convert",
          id,
          `Version ${draft.version} converted to schemaVersion 2`,
        );
        return {
          ...serialize({ ...updated!, publishedBy: null }),
          body: converted,
          changes: diffConfig(draft.body, converted),
        };
      });
    },
    publish(context: ActorContext, id: string, current: number | null, checksum: string) {
      return write(async (tx) => {
        const draft = await get(tx, id);
        if (draft.status !== "draft")
          conflict(
            "STAFF_ONBOARDING_CONFIG_PUBLISH_TARGET_NOT_DRAFT",
            "Only drafts can be published.",
          );
        if (draft.checksum !== checksum)
          conflict(
            "STAFF_ONBOARDING_CONFIG_PUBLISH_DRAFT_CHECKSUM_CHANGED",
            "The draft changed. Review the latest diff.",
          );
        const row = await publish(tx, draft, current);
        await appendAudit(
          tx,
          context,
          "onboarding_config.publish",
          id,
          `Version ${row.version} replacing ${current ?? "no published version"}`,
        );
        return serialize({ ...row, publishedBy: context.actor.id });
      });
    },
    rollback(context: ActorContext, id: string, current: number | null) {
      return write(async (tx) => {
        const source = await get(tx, id);
        if (source.status !== "retired")
          conflict(
            "STAFF_ONBOARDING_CONFIG_RESTORE_SOURCE_NOT_RETIRED",
            "Only retired versions can be restored.",
          );
        const draft = await insertDraft(
          tx,
          onboardingConfigSchema.parse(source.body),
          context.actor.id,
        );
        const row = await publish(tx, draft, current);
        await appendAudit(
          tx,
          context,
          "onboarding_config.rollback",
          row.id,
          `Version ${row.version} restored from version ${source.version}`,
        );
        return serialize({ ...row, publishedBy: context.actor.id });
      });
    },
  };
}
