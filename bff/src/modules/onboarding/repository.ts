import { and, eq, ne, notExists } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import {
  agents,
  agentCredentials,
  onboardingBindings,
  onboardingDocuments,
  outbox,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

export const onboardingSmsTopic = "onboarding.temporary_password";

export function createOnboardingRepository(db?: Database["db"]) {
  const database = () => {
    if (!db) throw new ApplicationError(503, "NOT_READY", "Onboarding database unavailable");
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
                .where(and(eq(outbox.id, applicationId), eq(outbox.topic, onboardingSmsTopic))),
            ),
          ),
        );
      return !!row;
    },
    async reserve(scope: string, pendingEnc: string) {
      const [reserved] = await database()
        .insert(onboardingBindings)
        .values({ scope, pendingEnc })
        .onConflictDoNothing()
        .returning();
      return reserved ?? (await get(scope))!;
    },
    async attach(scope: string, applicationId: string) {
      await database()
        .update(onboardingBindings)
        .set({ applicationId, pendingEnc: null })
        .where(eq(onboardingBindings.scope, scope));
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
          set: { dataEnc },
        });
    },
    async pruneDocuments(applicationId: string, type: string, keepSha256: string) {
      await database()
        .delete(onboardingDocuments)
        .where(
          and(
            eq(onboardingDocuments.applicationId, applicationId),
            eq(onboardingDocuments.type, type),
            ne(onboardingDocuments.sha256, keepSha256),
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
          ),
        );
      return row?.value ?? null;
    },
  };
}

export type OnboardingRepository = ReturnType<typeof createOnboardingRepository>;
