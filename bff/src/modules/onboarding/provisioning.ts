import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { and, eq, lte, sql } from "drizzle-orm";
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
  defaultServices,
  entitlements,
  onboardingBindings,
  outbox,
} from "../../platform/db-schema.js";
import type { createKeyring } from "../../platform/keyring.js";
import { redisPrefix } from "../../platform/redis.js";
import { ApplicationError } from "../../platform/errors.js";
import { unseal } from "../../platform/sealed.js";
import type { SmsSender } from "../auth/otp.js";
import type { EmailMessageSender } from "../notifications/smtp-email.js";
import { renderTemporaryPasswordEmail } from "../notifications/templates.js";
import { linkLeadOnDecision } from "../sales/leads-link.js";
import { createTemporaryCredential } from "@rd/server-kit/password";
import { onboardingSmsTopic } from "./repository.js";

const feedName = "kyc_decisions";
const defaultMaxEmailAttempts = 3;
const defaultEmailBackoffMs = 1000;
const channelsSchema = z.object({
  sms: z.enum(["pending", "sent"]),
  email: z.enum(["none", "pending", "sent"]),
});
const pendingSchema = z.object({
  agentId: z.uuid(),
  envelope: z.object({ version: z.string(), value: z.string() }),
  expiresAt: z.iso.datetime(),
  channels: channelsSchema.optional(),
});
type ChannelsState = z.infer<typeof channelsSchema>;
const resolveChannels = (channels?: ChannelsState): ChannelsState =>
  channels ?? { sms: "pending", email: "none" };
const unavailableEmailSender: EmailMessageSender = {
  available: () => false,
  async sendMessage() {
    throw new Error("Email sender unavailable");
  },
};

export function createOnboardingProvisioning({
  database: { db },
  core,
  config,
  keyring,
  sms,
  email = unavailableEmailSender,
  logger,
  maxEmailAttempts = defaultMaxEmailAttempts,
  emailBackoffMs = defaultEmailBackoffMs,
}: {
  database: Database;
  core: Pick<CoreClient, "listKycReviewChanges" | "getKycReview"> &
    Partial<Pick<CoreClient, "getOnboardingApplication">>;
  config: Pick<Config, "TEMP_CREDENTIAL_TTL_HOURS">;
  keyring: Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;
  sms: SmsSender;
  email?: EmailMessageSender;
  logger?: {
    warn: (obj: Record<string, unknown>, msg: string) => void;
  };
  maxEmailAttempts?: number;
  emailBackoffMs?: number;
}) {
  let scheduleEmailRetry: ((applicationId: string, delayMs: number) => Promise<void>) | undefined;
  const newCredential = () => createTemporaryCredential(config.TEMP_CREDENTIAL_TTL_HOURS);
  const pendingPayload = (
    agentId: string,
    password: string,
    expiration: Date,
    channels: ChannelsState,
  ) => ({
    agentId,
    envelope: keyring.encrypt(password),
    expiresAt: expiration.toISOString(),
    channels,
  });

  async function syncLeadDecision(
    applicationId: string,
    outcome: "approved" | "rejected",
    agentId: string,
    requestId: string,
    applicationKind: KycReviewDecided["applicationKind"],
  ) {
    try {
      await linkLeadOnDecision(db, {
        applicationId,
        outcome,
        agentId,
        resolveCorrection:
          applicationKind === "rekyc" && core.getOnboardingApplication
            ? async () => {
                const app = await core.getOnboardingApplication!(applicationId, { requestId });
                if (!app.sourceReviewId) return null;
                const sourceReviewId = app.sourceReviewId;
                return {
                  mobile: app.mobile,
                  sourceReviewId,
                  verifySourceApplication: async (leadAppId: string) => {
                    const leadApp = await core.getOnboardingApplication!(leadAppId, { requestId });
                    return leadApp.reviewId === sourceReviewId;
                  },
                };
              }
            : undefined,
        requestId,
      });
    } catch (error) {
      // Only a lead that cannot move is skipped; the feed retries a database failure.
      if (!(error instanceof ApplicationError)) throw error;
      logger?.warn(
        {
          applicationId,
          outcome,
          reason: error.message,
        },
        "Lead status update after KYC decision failed; continuing",
      );
      await db
        .insert(auditLog)
        .values({
          target: applicationId,
          action: "sales.lead.decision_link_failed",
          requestId,
          meta: { applicationId, outcome },
        })
        .catch(() => {});
    }
  }

  async function applyDecision(event: KycReviewDecided, context: CoreCallContext) {
    const { agentId, applicationId, reviewId } = event;
    if (event.applicationKind !== "onboarding" && event.applicationKind !== "rekyc") return;
    if (event.outcome === "rejected") {
      if (applicationId) {
        await syncLeadDecision(
          applicationId,
          "rejected",
          agentId,
          context.requestId,
          event.applicationKind,
        );
      }
      return;
    }
    if (event.outcome !== "approved") return;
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
        const defaults = await tx
          .select({ serviceCode: defaultServices.serviceCode })
          .from(defaultServices)
          .where(
            and(eq(defaultServices.agentType, event.agentType), eq(defaultServices.enabled, true)),
          );
        if (defaults.length > 0) {
          await tx
            .insert(entitlements)
            .values(
              defaults.map((row) => ({
                agentId,
                serviceCode: row.serviceCode,
                enabled: true,
              })),
            )
            .onConflictDoNothing({ target: [entitlements.agentId, entitlements.serviceCode] });
        }
        await tx.insert(agentCredentials).values({
          agentId,
          passwordHash,
          mustChange: true,
          temporaryExpiresAt,
        });
        const [binding] = await tx
          .select({ verifiedEmailEnc: onboardingBindings.verifiedEmailEnc })
          .from(onboardingBindings)
          .where(eq(onboardingBindings.applicationId, applicationId));
        await tx.insert(outbox).values({
          id: applicationId,
          topic: onboardingSmsTopic,
          payload: pendingPayload(agentId, temporaryPassword, temporaryExpiresAt, {
            sms: "pending",
            email: binding?.verifiedEmailEnc ? "pending" : "none",
          }),
          // The retry checks use this server's clock, so the first due time must too.
          nextAt: new Date(),
        });
        await tx.insert(auditLog).values({
          target: agentId,
          action: "onboarding.agent.provisioned",
          requestId: context.requestId,
          meta: { applicationId, reviewId },
        });
      });
    }

    await syncLeadDecision(
      applicationId,
      "approved",
      agentId,
      context.requestId,
      event.applicationKind,
    );

    // An SMS failure still throws so the feed retries it, but the email does not wait for it.
    try {
      await deliverSms(applicationId, agentId);
    } finally {
      await deliverPendingEmail(applicationId);
    }
  }

  async function deliverSms(applicationId: string, agentId: string) {
    const pending = and(eq(outbox.id, applicationId), eq(outbox.topic, onboardingSmsTopic));
    for (;;) {
      const renewed = await db.transaction(async (tx) => {
        const [job] = await tx
          .select({ status: outbox.status, payload: outbox.payload })
          .from(outbox)
          .where(pending)
          .for("update");
        if (!job || job.status !== "pending") return false;
        const payload = pendingSchema.parse(job.payload);
        const { agentId: target, expiresAt, envelope } = payload;
        const channels = resolveChannels(payload.channels);
        if (target !== agentId) throw new Error("Onboarding SMS target mismatch");
        if (channels.sms !== "pending") return false;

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
              .set({
                payload: pendingPayload(agentId, temporaryPassword, temporaryExpiresAt, channels),
              })
              .where(pending);
            return true;
          }
          await sms.send(
            agent.mobile,
            keyring.decrypt(envelope.version, envelope.value),
            applicationId,
          );
          if (channels.email === "pending") {
            await tx
              .update(outbox)
              .set({
                payload: {
                  ...payload,
                  channels: { ...channels, sms: "sent" as const },
                },
              })
              .where(pending);
            return false;
          }
        }
        await tx.delete(outbox).where(pending);
        return false;
      });
      if (!renewed) break;
    }
  }

  async function deliverPendingEmail(
    applicationId: string,
    ignoreNextAt = false,
  ): Promise<boolean> {
    const pending = and(eq(outbox.id, applicationId), eq(outbox.topic, onboardingSmsTopic));
    try {
      for (;;) {
        const outcome = await db.transaction(async (tx) => {
          const [job] = await tx
            .select({ status: outbox.status, nextAt: outbox.nextAt, payload: outbox.payload })
            .from(outbox)
            .where(pending)
            .for("update");
          if (!job || job.status !== "pending") return "done" as const;
          if (!ignoreNextAt && job.nextAt.getTime() > Date.now()) return "done" as const;
          const parsed = pendingSchema.safeParse(job.payload);
          if (!parsed.success) return "done" as const;
          const { agentId, expiresAt, envelope } = parsed.data;
          const channels = resolveChannels(parsed.data.channels);
          if (channels.email !== "pending") return "done" as const;

          const [agent] = await tx
            .select({ status: agents.status })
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

          if (
            agent?.status !== "active" ||
            !credential?.mustChange ||
            credential.expiresAt?.toISOString() !== expiresAt
          ) {
            await tx.delete(outbox).where(pending);
            return "done" as const;
          }

          const [binding] = await tx
            .select({ verifiedEmailEnc: onboardingBindings.verifiedEmailEnc })
            .from(onboardingBindings)
            .where(eq(onboardingBindings.applicationId, applicationId));
          if (!binding?.verifiedEmailEnc) {
            if (channels.sms === "sent") {
              await tx.delete(outbox).where(pending);
            } else {
              await tx
                .update(outbox)
                .set({
                  payload: { ...parsed.data, channels: { ...channels, email: "none" as const } },
                })
                .where(pending);
            }
            return "done" as const;
          }

          if (!email.available()) throw new Error("Email sender unavailable");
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
              .set({
                payload: pendingPayload(agentId, temporaryPassword, temporaryExpiresAt, channels),
              })
              .where(pending);
            return "renewed" as const;
          }

          const recipientEmail = unseal(keyring, binding.verifiedEmailEnc);
          const password = keyring.decrypt(envelope.version, envelope.value);
          const rendered = renderTemporaryPasswordEmail({
            locale: "en",
            password,
            expiresAt,
          });
          await email.sendMessage({
            to: recipientEmail,
            subject: rendered.subject,
            text: rendered.text,
            html: rendered.html,
          });

          if (channels.sms === "sent") {
            await tx.delete(outbox).where(pending);
          } else {
            await tx
              .update(outbox)
              .set({
                payload: {
                  ...parsed.data,
                  channels: { ...channels, email: "sent" as const },
                },
              })
              .where(pending);
          }
          return "sent" as const;
        });
        if (outcome !== "renewed") return outcome === "sent";
      }
    } catch {
      const retryDelay = await db.transaction(async (tx) => {
        const [row] = await tx
          .select({ status: outbox.status, attempts: outbox.attempts, payload: outbox.payload })
          .from(outbox)
          .where(pending)
          .for("update");
        if (!row || row.status !== "pending") return null;
        const nextAttempts = row.attempts + 1;
        if (nextAttempts >= maxEmailAttempts) {
          const parsed = pendingSchema.safeParse(row.payload);
          // A waiting SMS still needs the sealed password, so only the email channel is closed.
          const smsPending =
            parsed.success && resolveChannels(parsed.data.channels).sms === "pending";
          await tx
            .update(outbox)
            .set(
              smsPending
                ? {
                    attempts: nextAttempts,
                    payload: { ...parsed.data, channels: { sms: "pending", email: "none" } },
                  }
                : {
                    status: "failed",
                    attempts: nextAttempts,
                    payload: sql`${outbox.payload} - 'envelope'`,
                  },
            )
            .where(pending);
          logger?.warn(
            { applicationId, attempts: nextAttempts },
            "Onboarding email delivery exhausted retries",
          );
          return null;
        }
        const delayMs = emailBackoffMs * 2 ** (nextAttempts - 1);
        await tx
          .update(outbox)
          .set({
            attempts: nextAttempts,
            nextAt: new Date(Date.now() + delayMs),
          })
          .where(pending);
        logger?.warn(
          { applicationId, attempts: nextAttempts },
          "Onboarding email delivery failed; retry scheduled",
        );
        return delayMs;
      });
      if (retryDelay !== null && scheduleEmailRetry) {
        await scheduleEmailRetry(applicationId, retryDelay).catch(() => {});
      }
      return false;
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
    const dueEmails = await db
      .select({ id: outbox.id })
      .from(outbox)
      .where(
        and(
          eq(outbox.topic, onboardingSmsTopic),
          eq(outbox.status, "pending"),
          lte(outbox.nextAt, new Date()),
          sql`${outbox.payload}->'channels'->>'sms' = 'sent'`,
          sql`${outbox.payload}->'channels'->>'email' = 'pending'`,
        ),
      )
      .limit(20);
    for (const row of dueEmails) {
      await deliverPendingEmail(row.id);
    }
  }

  return {
    readFeed,
    deliverPendingEmail,
    setEmailRetryScheduler(fn?: (applicationId: string, delayMs: number) => Promise<void>) {
      scheduleEmailRetry = fn;
    },
  };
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
  const emailQueue = new Queue("onboarding-email", {
    ...options,
    defaultJobOptions: {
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
  const emailWorker = new Worker(
    emailQueue.name,
    async (job) => {
      const applicationId =
        job.data && typeof job.data === "object" && "applicationId" in job.data
          ? String((job.data as { applicationId: unknown }).applicationId)
          : undefined;
      if (!applicationId) return;
      await provisioning.deliverPendingEmail(applicationId, true);
    },
    { ...options, concurrency: 5, autorun: false },
  );
  worker.on("failed", (job) => {
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) onRetryExhausted();
  });
  observe(worker);
  observe(emailWorker);
  provisioning.setEmailRetryScheduler(async (applicationId, delayMs) => {
    await emailQueue.add("retry", { applicationId }, { delay: delayMs });
  });
  try {
    await queue.setGlobalConcurrency(1);
    await queue.upsertJobScheduler(
      "feed",
      { every: config.TXN_FEED_INTERVAL_MS },
      { name: "feed" },
    );
  } catch (error) {
    provisioning.setEmailRetryScheduler(undefined);
    await Promise.all([worker.close(), emailWorker.close()]);
    await Promise.all([queue.close(), emailQueue.close()]);
    throw error;
  }
  void worker.run().catch(() => worker.emit("error", new Error("KYC decision worker failed")));
  void emailWorker
    .run()
    .catch(() => emailWorker.emit("error", new Error("Onboarding email worker failed")));
  return {
    worker,
    async close() {
      provisioning.setEmailRetryScheduler(undefined);
      await Promise.all([worker.close(), emailWorker.close()]);
      await Promise.all([queue.close(), emailQueue.close()]);
    },
  };
}
