import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { CoreCallContext, CoreClient } from "../../core/contract/client.js";
import type { KycReviewDecided } from "../../core/contract/kyc.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import {
  agentCredentials,
  agents,
  auditLog,
  coreFeedCursors,
  outbox,
} from "../../platform/db-schema.js";
import type { createKeyring } from "../../platform/keyring.js";
import { redisPrefix } from "../../platform/redis.js";
import type { SmsSender } from "../auth/otp.js";
import { createTemporaryCredential } from "@rd/server-kit/password";
import { onboardingSmsTopic } from "./repository.js";

const feedName = "kyc_decisions";
const pendingSchema = z.object({
  agentId: z.uuid(),
  envelope: z.object({ version: z.string(), value: z.string() }),
  expiresAt: z.iso.datetime(),
});

export function createOnboardingProvisioning({
  database: { db },
  core,
  config,
  keyring,
  sms,
}: {
  database: Database;
  core: Pick<CoreClient, "listKycReviewChanges" | "getKycReview">;
  config: Pick<Config, "TEMP_CREDENTIAL_TTL_HOURS">;
  keyring: Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;
  sms: SmsSender;
}) {
  const newCredential = () => createTemporaryCredential(config.TEMP_CREDENTIAL_TTL_HOURS);
  const pendingSms = (agentId: string, password: string, expiration: Date) => ({
    agentId,
    envelope: keyring.encrypt(password),
    expiresAt: expiration.toISOString(),
  });

  async function applyDecision(event: KycReviewDecided, context: CoreCallContext) {
    const { agentId, applicationId, reviewId } = event;
    if (event.outcome !== "approved" || event.applicationKind !== "onboarding") return;
    if (!applicationId) throw new Error("Missing onboarding application ID");

    const [existing] = await db
      .select({ id: agents.id })
      .from(agents)
      .where(eq(agents.id, agentId));
    if (!existing) {
      const review = await core.getKycReview(reviewId, context);
      if (
        review.reviewId !== reviewId ||
        review.agentId !== agentId ||
        review.status !== "approved"
      )
        throw new Error("KYC review did not match the approval");
      const { passwordHash, temporaryPassword, temporaryExpiresAt } = await newCredential();
      await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(agents)
          .values({
            id: agentId,
            mobile: review.agentMobile,
            name: review.agentName,
            role: event.agentType,
            parentId: event.distributorRef,
            status: "active",
          })
          .onConflictDoNothing({ target: agents.id })
          .returning({ id: agents.id });
        if (!created) return;
        await tx.insert(agentCredentials).values({
          agentId,
          passwordHash,
          mustChange: true,
          temporaryExpiresAt,
        });
        await tx.insert(outbox).values({
          id: applicationId,
          topic: onboardingSmsTopic,
          payload: pendingSms(agentId, temporaryPassword, temporaryExpiresAt),
        });
        await tx.insert(auditLog).values({
          target: agentId,
          action: "onboarding.agent.provisioned",
          requestId: context.requestId,
          meta: { applicationId, reviewId },
        });
      });
    }

    const pending = and(eq(outbox.id, applicationId), eq(outbox.topic, onboardingSmsTopic));
    for (;;) {
      const renewed = await db.transaction(async (tx) => {
        const [job] = await tx
          .select({ payload: outbox.payload })
          .from(outbox)
          .where(pending)
          .for("update");
        if (!job) return false;
        const { agentId: target, expiresAt, envelope } = pendingSchema.parse(job.payload);
        if (target !== agentId) throw new Error("Onboarding SMS target mismatch");

        const [agent] = await tx
          .select({ mobile: agents.mobile, status: agents.status })
          .from(agents)
          .where(eq(agents.id, agentId))
          .for("update");
        const [credential] = await tx
          .select({
            mustChange: agentCredentials.mustChange,
            expiresAt: agentCredentials.temporaryExpiresAt,
          })
          .from(agentCredentials)
          .where(eq(agentCredentials.agentId, agentId))
          .for("update");

        // Staff may have changed the credential or disabled the account while delivery was pending.
        if (
          agent?.status === "active" &&
          credential?.mustChange &&
          credential.expiresAt?.toISOString() === expiresAt
        ) {
          if (!sms.available()) throw new Error("SMS sender unavailable");
          if (Date.parse(expiresAt) <= Date.now()) {
            const { passwordHash, temporaryPassword, temporaryExpiresAt } = await newCredential();
            await tx
              .update(agentCredentials)
              .set({
                passwordHash,
                temporaryExpiresAt,
                changedAt: new Date(),
                generation: sql`${agentCredentials.generation} + 1`,
              })
              .where(eq(agentCredentials.agentId, agentId));
            await tx
              .update(outbox)
              .set({ payload: pendingSms(agentId, temporaryPassword, temporaryExpiresAt) })
              .where(pending);
            return true;
          }
          await sms.send(
            agent.mobile,
            keyring.decrypt(envelope.version, envelope.value),
            applicationId,
          );
        }
        await tx.delete(outbox).where(pending);
        return false;
      });
      if (!renewed) break;
    }
  }

  async function readFeed(requestId: string) {
    const context = { requestId };
    const [checkpoint] = await db
      .select({ cursor: coreFeedCursors.cursor })
      .from(coreFeedCursors)
      .where(eq(coreFeedCursors.name, feedName));
    let cursor = checkpoint?.cursor;
    for (let page = 0; page < 10; page++) {
      const { items, nextCursor } = await core.listKycReviewChanges(
        { ...(cursor === undefined ? {} : { after: cursor }), limit: 100 },
        context,
      );
      for (const event of items) await applyDecision(event, context);
      if (cursor !== nextCursor) {
        await db
          .insert(coreFeedCursors)
          .values({ name: feedName, cursor: nextCursor })
          .onConflictDoUpdate({
            target: coreFeedCursors.name,
            set: { cursor: nextCursor, updatedAt: new Date() },
          });
        cursor = nextCursor;
      }
      if (items.length < 100) break;
    }
  }

  return { readFeed };
}

export async function createOnboardingProvisioningWorker(
  connection: Redis,
  config: Config,
  provisioning: ReturnType<typeof createOnboardingProvisioning>,
  observe: (worker: Worker) => void,
  onRetryExhausted: () => void,
) {
  const options = { connection, prefix: `${redisPrefix(config)}queue` };
  const queue = new Queue("kyc-decisions", {
    ...options,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  });
  const worker = new Worker(
    queue.name,
    async (job) => {
      try {
        await provisioning.readFeed(String(job.id));
      } catch {
        throw new Error("KYC decision processing failed");
      }
    },
    { ...options, concurrency: 1, autorun: false },
  );
  worker.on("failed", (job) => {
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) onRetryExhausted();
  });
  observe(worker);
  try {
    await queue.setGlobalConcurrency(1);
    await queue.upsertJobScheduler(
      "feed",
      { every: config.TXN_FEED_INTERVAL_MS },
      { name: "feed" },
    );
  } catch (error) {
    await worker.close();
    await queue.close();
    throw error;
  }
  void worker.run().catch(() => worker.emit("error", new Error("KYC decision worker failed")));
  return {
    worker,
    async close() {
      await worker.close();
      await queue.close();
    },
  };
}
