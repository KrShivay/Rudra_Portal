import { and, eq, inArray, isNull, lt, ne, notExists, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import {
  agents,
  agentCredentials,
  onboardingBindings,
  onboardingDocuments,
  onboardingRequestContext,
  outbox,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

export const onboardingSmsTopic = "onboarding.temporary_password";

export function createOnboardingRepository(db?: Database["db"]) {
  const database = () => {
    if (!db)
      throw new ApplicationError(503, "NOT_READY", "Onboarding database unavailable", {
        reason: "ONBOARDING_REPOSITORY_DATABASE_MISSING",
      });
    return db;
  };
  const get = async (scope: string) => {
    const [binding] = await database()
      .select()
      .from(onboardingBindings)
      .where(eq(onboardingBindings.scope, scope));
    return binding;
  };
  return {
    get,
    async recordRequestContext(context: typeof onboardingRequestContext.$inferInsert) {
      await database().insert(onboardingRequestContext).values(context);
    },
    async markExpiredRequestContext(cutoff: Date, batchSize: number): Promise<number> {
      const db = database();
      const context = onboardingRequestContext;
      const expired = db
        .select({ id: context.id })
        .from(context)
        .where(and(sql`${context.status} = 'active'`, lt(context.createdAt, cutoff)))
        .orderBy(context.createdAt)
        .limit(batchSize)
        .for("update", { skipLocked: true });
      const result = await db
        .update(context)
        .set({ status: "retention_expired", statusChangedAt: sql`now()` })
        .where(inArray(context.id, expired));
      return result.count;
    },
    async findByPanHashes(panHashes: string[]) {
      if (!panHashes.length) return undefined;
      const [binding] = await database()
        .select()
        .from(onboardingBindings)
        .where(inArray(onboardingBindings.panHash, panHashes));
      return binding;
    },
    async signInReady(agentId: string, applicationId: string) {
      const db = database();
      const [row] = await db
        .select({ id: agents.id })
        .from(agents)
        .innerJoin(agentCredentials, eq(agentCredentials.agentId, agents.id))
        .where(
          and(
            eq(agents.id, agentId),
            eq(agents.status, "active"),
            notExists(
              db
                .select({ id: outbox.id })
                .from(outbox)
                .where(
                  and(
                    eq(outbox.id, applicationId),
                    eq(outbox.topic, onboardingSmsTopic),
                    sql`coalesce(${outbox.payload}->'channels'->>'sms', 'pending') = 'pending'`,
                  ),
                ),
            ),
          ),
        );
      return !!row;
    },
    async reserve(
      scope: string,
      pendingEnc: string,
      panHash?: string,
      assist?: {
        assistedByRef: string;
        assistLeadId: string;
        assistEmployeeId: string;
        assistTicketId: string;
      },
    ) {
      const [reserved] = await database()
        .insert(onboardingBindings)
        .values({
          scope,
          pendingEnc,
          ...(panHash ? { panHash } : {}),
          ...(assist ?? {}),
        })
        .onConflictDoNothing()
        .returning();
      return reserved ?? (await get(scope));
    },
    async attach(
      scope: string,
      applicationId: string,
      configVersion?: number,
      assist?: {
        assistedByRef: string;
        assistLeadId: string;
        assistEmployeeId: string;
        assistTicketId: string;
      },
      verifiedEmailEnc?: string | null,
    ) {
      await database()
        .update(onboardingBindings)
        .set({
          applicationId,
          pendingEnc: null,
          ...(configVersion !== undefined ? { configVersion } : {}),
          ...(assist ?? {}),
          ...(verifiedEmailEnc ? { verifiedEmailEnc } : {}),
        })
        .where(eq(onboardingBindings.scope, scope));
    },
    async configVersion(applicationId: string): Promise<number | null> {
      const [row] = await database()
        .select({ configVersion: onboardingBindings.configVersion })
        .from(onboardingBindings)
        .where(eq(onboardingBindings.applicationId, applicationId));
      return row?.configVersion ?? null;
    },
    async email(applicationId: string) {
      const [row] = await database()
        .select({ value: onboardingBindings.verifiedEmailEnc })
        .from(onboardingBindings)
        .where(eq(onboardingBindings.applicationId, applicationId));
      return row?.value ?? null;
    },
    async setEmail(applicationId: string, verifiedEmailEnc: string) {
      await database()
        .update(onboardingBindings)
        .set({ verifiedEmailEnc })
        .where(eq(onboardingBindings.applicationId, applicationId));
    },
    async saveDocument(applicationId: string, type: string, sha256: string, dataEnc: string) {
      await database()
        .insert(onboardingDocuments)
        .values({ applicationId, type, sha256, dataEnc })
        .onConflictDoUpdate({
          target: [
            onboardingDocuments.applicationId,
            onboardingDocuments.type,
            onboardingDocuments.sha256,
          ],
          set: { dataEnc, removedAt: null },
        });
    },
    async pruneDocuments(applicationId: string, type: string, keepSha256: string) {
      await database()
        .update(onboardingDocuments)
        .set({ removedAt: new Date() })
        .where(
          and(
            eq(onboardingDocuments.applicationId, applicationId),
            eq(onboardingDocuments.type, type),
            ne(onboardingDocuments.sha256, keepSha256),
            isNull(onboardingDocuments.removedAt),
          ),
        );
    },
    async document(applicationId: string, type: string, sha256: string) {
      const [row] = await database()
        .select({ value: onboardingDocuments.dataEnc })
        .from(onboardingDocuments)
        .where(
          and(
            eq(onboardingDocuments.applicationId, applicationId),
            eq(onboardingDocuments.type, type),
            eq(onboardingDocuments.sha256, sha256),
            isNull(onboardingDocuments.removedAt),
          ),
        );
      return row?.value ?? null;
    },
  };
}

export type OnboardingRepository = ReturnType<typeof createOnboardingRepository>;
