import { createHash } from "node:crypto";
import {
  contrastIssues,
  parseSdkConfig,
  type BrandConfig,
  type ContrastIssue,
  type JourneyConfig,
  type SdkConfig,
} from "@rd/server-kit/sdk-config";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { sdkConfigs } from "./schema.js";

type DB = Database["db"];
type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Row = typeof sdkConfigs.$inferSelect;
type ActorContext = AuditContext & { actor: NonNullable<AuditContext["actor"]> };
export type SdkConfigKind = "brand" | "journey";
export type SdkConfigStatus = "draft" | "published" | "retired";

function sdkConfigChecksum(body: SdkConfig): string {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

function configKeyOf(body: SdkConfig): string {
  return body.kind === "brand" ? body.key : body.id;
}

function defaultBrandBody(key: string): BrandConfig {
  return {
    kind: "brand",
    schemaVersion: 1,
    key,
    palette: "graphite-emerald",
    chrome: { surfaces: "neutral", navigation: "neutral" },
    appName: { key: `brand.${key}.appName`, en: "RudraPay Field" },
    logoUrl: "https://agent.rudrapay.example/WLDOMAINIMAGES/logo.png",
    radii: { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, pill: 999 },
    typography: {
      font: { preset: "inter" },
      pageTitle: 24,
      sectionTitle: 16,
      body: 14,
      small: 13,
      caption: 12,
    },
    locales: { default: "en", enabled: ["en", "hi"] },
  };
}

function defaultJourneyBody(key: string): JourneyConfig {
  return {
    kind: "journey",
    schemaVersion: 1,
    id: key,
    version: 1,
    minSdkVersion: "1.0.0",
    title: { key: `journey.${key}.title`, en: key },
    entry: {
      title: { key: `journey.${key}.entry.title`, en: key },
      purpose: { key: `journey.${key}.entry.purpose`, en: `Complete ${key}` },
    },
    allowedOrigins: ["https://bff.rudrapay.example"],
    offline: { drafts: false, queue: false, maxAgeHours: 24 },
    submitTargets: {
      default: {
        endpoint: `bff:/sdk/forms/v1/submissions/${key}`,
        method: "POST",
        body: "json",
        success: { httpStatus: "2xx" },
      },
    },
    steps: [
      {
        id: "done",
        kind: "result",
        title: { key: `journey.${key}.result.title`, en: "Complete" },
        messageSource: "serverOrDefault",
        defaultMessage: { key: `journey.${key}.result.message`, en: "Submitted." },
        actions: [{ label: { key: "sdk.chrome.done", en: "Done" }, kind: "done" }],
      },
    ],
    startStep: "done",
  };
}

function serializeSummary(row: Omit<Row, "body">) {
  return {
    id: row.id,
    kind: row.kind,
    key: row.key,
    version: row.version,
    status: row.status,
    checksum: row.checksum,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    publishedBy: row.publishedBy ?? null,
  };
}

function serializeDetail(row: Row) {
  return {
    ...serializeSummary(row),
    body: row.body as SdkConfig,
  };
}

function found<T>(row: T | undefined): T {
  if (!row) {
    throw new ApplicationError(404, "CONFIG_NOT_FOUND", "SDK config version not found", undefined, {
      reason: "ADMIN_SDK_CONFIG_ID_UNKNOWN",
    });
  }
  return row;
}

function assertBrandContrast(body: SdkConfig): void {
  if (body.kind !== "brand") return;
  const issues = contrastIssues(body);
  const errors = issues.filter((issue) => issue.severity === "error");
  if (errors.length > 0) {
    const err = new ApplicationError(
      422,
      "CONTRAST_CHECK_FAILED",
      "Brand palette fails WCAG AA contrast checks.",
      undefined,
      { reason: "ADMIN_SDK_CONFIG_BRAND_CONTRAST_FAILED" },
    );
    (err as ApplicationError & { contrastIssues?: ContrastIssue[] }).contrastIssues = issues;
    throw err;
  }
}

async function getRow(tx: Pick<DB, "select">, id: string) {
  const [row] = await tx.select().from(sdkConfigs).where(eq(sdkConfigs.id, id)).limit(1);
  return found(row);
}

async function insertDraft(
  tx: Tx,
  kind: SdkConfigKind,
  key: string,
  body: SdkConfig,
  actorId: string,
) {
  const [latest] = await tx
    .select({ version: sdkConfigs.version })
    .from(sdkConfigs)
    .where(and(eq(sdkConfigs.kind, kind), eq(sdkConfigs.key, key)))
    .orderBy(desc(sdkConfigs.version))
    .limit(1);

  const [draft] = await tx
    .insert(sdkConfigs)
    .values({
      kind,
      key,
      version: (latest?.version ?? 0) + 1,
      status: "draft",
      body,
      checksum: sdkConfigChecksum(body),
      createdBy: actorId,
    })
    .returning();
  return draft!;
}

async function publishDraft(
  tx: Tx,
  draft: Row,
  expectedCurrentVersion: number | null,
  actorId: string,
) {
  const [previous] = await tx
    .select()
    .from(sdkConfigs)
    .where(
      and(
        eq(sdkConfigs.kind, draft.kind),
        eq(sdkConfigs.key, draft.key),
        eq(sdkConfigs.status, "published"),
      ),
    )
    .limit(1);

  if ((previous?.version ?? null) !== expectedCurrentVersion) {
    throw new ApplicationError(
      409,
      "CONFIG_CONFLICT",
      "The published version changed. Review the latest version and try again.",
      undefined,
      { reason: "ADMIN_SDK_CONFIG_PUBLISHED_VERSION_CHANGED" },
    );
  }

  const parsed = parseSdkConfig(draft.body);
  assertBrandContrast(parsed);

  if (previous) {
    await tx
      .update(sdkConfigs)
      .set({ status: "retired", updatedAt: sql`now()` })
      .where(eq(sdkConfigs.id, previous.id));
  }

  const [published] = await tx
    .update(sdkConfigs)
    .set({
      status: "published",
      publishedAt: sql`now()`,
      publishedBy: actorId,
      updatedAt: sql`now()`,
    })
    .where(eq(sdkConfigs.id, draft.id))
    .returning();
  return published!;
}

export function createSdkConfigRepository(db: DB) {
  function write<T>(kind: SdkConfigKind, key: string, work: (tx: Tx) => Promise<T>) {
    const lockKey = `sdk_configs:${kind}:${key}`;
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
      return work(tx);
    });
  }

  return {
    async list(filters?: { kind?: SdkConfigKind; key?: string; status?: SdkConfigStatus }) {
      const conditions = [];
      if (filters?.kind) conditions.push(eq(sdkConfigs.kind, filters.kind));
      if (filters?.key) conditions.push(eq(sdkConfigs.key, filters.key));
      if (filters?.status) conditions.push(eq(sdkConfigs.status, filters.status));

      const rows = await db
        .select({
          id: sdkConfigs.id,
          kind: sdkConfigs.kind,
          key: sdkConfigs.key,
          version: sdkConfigs.version,
          status: sdkConfigs.status,
          checksum: sdkConfigs.checksum,
          createdBy: sdkConfigs.createdBy,
          createdAt: sdkConfigs.createdAt,
          updatedAt: sdkConfigs.updatedAt,
          publishedAt: sdkConfigs.publishedAt,
          publishedBy: sdkConfigs.publishedBy,
        })
        .from(sdkConfigs)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(asc(sdkConfigs.kind), asc(sdkConfigs.key), desc(sdkConfigs.version));
      return rows.map(serializeSummary);
    },

    async get(id: string) {
      const row = await getRow(db, id);
      return serializeDetail(row);
    },

    async compare(fromId: string | undefined, toId: string) {
      const to = await getRow(db, toId);
      if (fromId) {
        const rows = await db
          .select()
          .from(sdkConfigs)
          .where(inArray(sdkConfigs.id, [fromId, toId]));
        return {
          from: found(rows.find((row) => row.id === fromId)),
          to,
        };
      }
      const [published] = await db
        .select()
        .from(sdkConfigs)
        .where(
          or(
            and(
              eq(sdkConfigs.kind, to.kind),
              eq(sdkConfigs.key, to.key),
              eq(sdkConfigs.status, "published"),
            ),
          ),
        )
        .limit(1);
      return { from: published, to };
    },

    create(
      context: ActorContext,
      input: { kind: SdkConfigKind; key: string; sourceId?: string; body?: SdkConfig },
    ) {
      return write(input.kind, input.key, async (tx) => {
        let body: SdkConfig;
        let sourceVersion: number | undefined;

        if (input.sourceId) {
          const source = await getRow(tx, input.sourceId);
          if (source.kind !== input.kind || source.key !== input.key) {
            throw new ApplicationError(
              409,
              "CONFIG_CONFLICT",
              "Source version does not match target kind and key.",
              undefined,
              { reason: "ADMIN_SDK_CONFIG_SOURCE_MISMATCH" },
            );
          }
          body = parseSdkConfig(source.body);
          sourceVersion = source.version;
        } else if (input.body) {
          body = parseSdkConfig(input.body);
          if (body.kind !== input.kind || configKeyOf(body) !== input.key) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "Config body kind or key does not match request.",
              undefined,
              { reason: "ADMIN_SDK_CONFIG_CREATE_IDENTITY_MISMATCH" },
            );
          }
        } else {
          body =
            input.kind === "brand" ? defaultBrandBody(input.key) : defaultJourneyBody(input.key);
        }

        const draft = await insertDraft(tx, input.kind, input.key, body, context.actor.id);
        await appendAudit(
          tx,
          context,
          "sdk_config.create",
          draft.id,
          sourceVersion !== undefined
            ? `${input.kind}/${input.key} v${draft.version} from v${sourceVersion}`
            : `${input.kind}/${input.key} v${draft.version}`,
        );
        return serializeSummary(draft);
      });
    },

    async update(context: ActorContext, id: string, body: SdkConfig, expectedChecksum?: string) {
      const existing = await getRow(db, id);
      return write(existing.kind, existing.key, async (tx) => {
        const draft = await getRow(tx, id);
        if (draft.status !== "draft") {
          throw new ApplicationError(
            409,
            "CONFIG_CONFLICT",
            "Only drafts can be edited.",
            undefined,
            {
              reason: "ADMIN_SDK_CONFIG_EDIT_TARGET_NOT_DRAFT",
            },
          );
        }
        if (expectedChecksum && draft.checksum !== expectedChecksum) {
          throw new ApplicationError(
            409,
            "CONFIG_CONFLICT",
            "The draft changed. Reopen it before editing.",
            undefined,
            { reason: "ADMIN_SDK_CONFIG_EDIT_DRAFT_CHECKSUM_CHANGED" },
          );
        }
        if (body.kind !== draft.kind || configKeyOf(body) !== draft.key) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Config kind and key cannot be changed on an existing draft.",
            undefined,
            { reason: "ADMIN_SDK_CONFIG_IDENTITY_IMMUTABLE" },
          );
        }
        const [updated] = await tx
          .update(sdkConfigs)
          .set({
            body,
            checksum: sdkConfigChecksum(body),
            updatedAt: sql`now()`,
          })
          .where(eq(sdkConfigs.id, id))
          .returning();

        await appendAudit(
          tx,
          context,
          "sdk_config.update",
          id,
          `${draft.kind}/${draft.key} v${draft.version}`,
        );
        return serializeSummary(updated!);
      });
    },

    async publish(
      context: ActorContext,
      id: string,
      expectedCurrentVersion: number | null,
      expectedChecksum: string,
    ) {
      const existing = await getRow(db, id);
      return write(existing.kind, existing.key, async (tx) => {
        const draft = await getRow(tx, id);
        if (draft.status !== "draft") {
          throw new ApplicationError(
            409,
            "CONFIG_CONFLICT",
            "Only drafts can be published.",
            undefined,
            { reason: "ADMIN_SDK_CONFIG_PUBLISH_TARGET_NOT_DRAFT" },
          );
        }
        if (draft.checksum !== expectedChecksum) {
          throw new ApplicationError(
            409,
            "CONFIG_CONFLICT",
            "The draft changed. Review the latest diff.",
            undefined,
            { reason: "ADMIN_SDK_CONFIG_PUBLISH_DRAFT_CHECKSUM_CHANGED" },
          );
        }
        const published = await publishDraft(tx, draft, expectedCurrentVersion, context.actor.id);
        await appendAudit(
          tx,
          context,
          "sdk_config.publish",
          id,
          `${draft.kind}/${draft.key} v${published.version} replacing ${expectedCurrentVersion ?? "none"}`,
        );
        return serializeSummary(published);
      });
    },

    async rollback(context: ActorContext, id: string, expectedCurrentVersion: number | null) {
      const existing = await getRow(db, id);
      return write(existing.kind, existing.key, async (tx) => {
        const source = await getRow(tx, id);
        if (source.status !== "retired") {
          throw new ApplicationError(
            409,
            "CONFIG_CONFLICT",
            "Only retired versions can be restored.",
            undefined,
            { reason: "ADMIN_SDK_CONFIG_RESTORE_SOURCE_NOT_RETIRED" },
          );
        }
        const parsed = parseSdkConfig(source.body);
        assertBrandContrast(parsed);
        const draft = await insertDraft(tx, source.kind, source.key, parsed, context.actor.id);
        const published = await publishDraft(tx, draft, expectedCurrentVersion, context.actor.id);
        await appendAudit(
          tx,
          context,
          "sdk_config.rollback",
          published.id,
          `${source.kind}/${source.key} v${published.version} restored from v${source.version}`,
        );
        return serializeSummary(published);
      });
    },
  };
}

export type SdkConfigRepository = ReturnType<typeof createSdkConfigRepository>;
