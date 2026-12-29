import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { outbox } from "../../platform/db-schema.js";
import type { createKeyring } from "../../platform/keyring.js";
import type { SmsSender } from "../auth/otp.js";
import type { createTestInbox } from "../test-auth/test-auth.js";
import type { EmailMessageSender } from "./smtp-email.js";
import { renderTemporaryPasswordEmail, renderTemporaryPasswordSms } from "./templates.js";

export const adminTempPasswordTopic = "admin.temp_password";

type ChannelDeliveryStatus = "sent" | "failed" | "none";

export interface TempPasswordDeliveryResult {
  email: ChannelDeliveryStatus;
  sms: ChannelDeliveryStatus;
}

const outboxPayloadSchema = z.object({
  envelope: z.string().min(3),
  recipientType: z.enum(["agent", "staff"]),
  recipientId: z.uuid(),
  expiresAt: z.iso.datetime(),
  locale: z.enum(["en", "hi"]).default("en"),
});

const secretPayloadSchema = z.object({
  temporaryPassword: z.string().min(1),
  email: z.string().email().nullable().optional(),
  mobile: z.string().min(10).nullable().optional(),
});

function unsealEnvelope(
  keyring: Pick<ReturnType<typeof createKeyring>, "decrypt">,
  envelope: string,
) {
  const separator = envelope.indexOf(".");
  if (separator <= 0) throw new Error("Invalid outbox envelope");
  const version = envelope.slice(0, separator);
  const value = envelope.slice(separator + 1);
  return secretPayloadSchema.parse(JSON.parse(keyring.decrypt(version, value)));
}

export function createTempPasswordOutboxProcessor({
  database: { db },
  keyring,
  emailSender,
  smsSender,
  testInbox,
  logger,
}: {
  database: Pick<Database, "db">;
  keyring: Pick<ReturnType<typeof createKeyring>, "decrypt">;
  emailSender: EmailMessageSender;
  smsSender: SmsSender;
  testInbox?: ReturnType<typeof createTestInbox>;
  logger: {
    info: (obj: Record<string, unknown>, msg: string) => void;
    warn: (obj: Record<string, unknown>, msg: string) => void;
  };
}) {
  return async function processOutboxJob(outboxId: string): Promise<TempPasswordDeliveryResult> {
    const jobData = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ status: outbox.status, payload: outbox.payload })
        .from(outbox)
        .where(and(eq(outbox.id, outboxId), eq(outbox.topic, adminTempPasswordTopic)))
        .for("update");
      if (!row || row.status !== "pending") return null;
      // Claim it so admin-api's timeout cancel cannot race a delivery in progress.
      await tx.update(outbox).set({ status: "processing" }).where(eq(outbox.id, outboxId));
      const parsed = outboxPayloadSchema.parse(row.payload);
      const secret = unsealEnvelope(keyring, parsed.envelope);
      return {
        recipientType: parsed.recipientType,
        recipientId: parsed.recipientId,
        expiresAt: parsed.expiresAt,
        locale: parsed.locale,
        ...secret,
      };
    });

    if (!jobData) return { email: "none", sms: "none" };

    let emailStatus: ChannelDeliveryStatus = "none";
    if (jobData.email) {
      const rendered = renderTemporaryPasswordEmail({
        locale: jobData.locale,
        password: jobData.temporaryPassword,
        expiresAt: jobData.expiresAt,
      });
      if (emailSender.available()) {
        try {
          await emailSender.sendMessage({
            to: jobData.email,
            subject: rendered.subject,
            text: rendered.text,
            html: rendered.html,
          });
          emailStatus = "sent";
          if (testInbox) {
            await testInbox.deliver(
              `email:${jobData.email.toLowerCase()}`,
              jobData.recipientId,
              jobData.temporaryPassword,
            );
          }
        } catch {
          logger.warn(
            { outboxId, recipientType: jobData.recipientType, recipientId: jobData.recipientId },
            "Temporary password email delivery failed",
          );
          emailStatus = "failed";
        }
      } else if (testInbox) {
        await testInbox.deliver(
          `email:${jobData.email.toLowerCase()}`,
          jobData.recipientId,
          jobData.temporaryPassword,
        );
        emailStatus = "sent";
      } else {
        emailStatus = "failed";
      }
    }

    let smsStatus: ChannelDeliveryStatus = "none";
    if (jobData.mobile) {
      const smsText = renderTemporaryPasswordSms({
        locale: jobData.locale,
        password: jobData.temporaryPassword,
        expiresAt: jobData.expiresAt,
      });
      if (testInbox) {
        await testInbox.deliver(jobData.mobile, jobData.recipientId, jobData.temporaryPassword);
        logger.info(
          {
            outboxId,
            recipientType: jobData.recipientType,
            maskedMobile: `******${jobData.mobile.slice(-4)}`,
          },
          "Temporary password SMS delivered to test inbox",
        );
        smsStatus = "sent";
      } else if (smsSender.available()) {
        try {
          await smsSender.send(jobData.mobile, smsText, jobData.recipientId);
          smsStatus = "sent";
        } catch {
          logger.warn(
            { outboxId, recipientType: jobData.recipientType, recipientId: jobData.recipientId },
            "Temporary password SMS delivery failed",
          );
          smsStatus = "failed";
        }
      } else {
        // Production without a real SMS provider: send email only when email succeeded.
        smsStatus = emailStatus === "sent" ? "none" : "failed";
      }
    }

    const anySent = emailStatus === "sent" || smsStatus === "sent";
    const anyFailed = emailStatus === "failed" || smsStatus === "failed";
    const nextStatus = anyFailed && !anySent ? "failed" : "sent";
    await db
      .update(outbox)
      .set({
        status: nextStatus,
        attempts: sql`${outbox.attempts} + 1`,
        payload: {
          recipientType: jobData.recipientType,
          recipientId: jobData.recipientId,
          expiresAt: jobData.expiresAt,
          locale: jobData.locale,
          delivery: { email: emailStatus, sms: smsStatus },
        },
      })
      .where(eq(outbox.id, outboxId));

    return { email: emailStatus, sms: smsStatus };
  };
}
