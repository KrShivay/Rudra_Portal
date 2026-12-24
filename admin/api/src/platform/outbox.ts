import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "./config.js";
import type { Database } from "./db.js";
import { outbox } from "./db-schema.js";
import { ApplicationError } from "./errors.js";
import type { Sealer } from "./sealed.js";

const adminTempPasswordTopic = "admin.temp_password";

const deliveryStatusSchema = z.enum(["sent", "failed", "none"]);
type DeliveryStatus = z.infer<typeof deliveryStatusSchema>;

export const deliverySchema = z.object({
  email: deliveryStatusSchema,
  sms: deliveryStatusSchema,
  emailMasked: z.string().nullable(),
  smsMasked: z.string().nullable(),
});

export type OutboxDispatchResult = { email: DeliveryStatus; sms: DeliveryStatus };
export type OutboxDispatcher = (
  outboxId: string,
  contact: { hasEmail: boolean; hasMobile: boolean },
) => Promise<OutboxDispatchResult>;

export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local[0]}***@${domain}`;
}

export function maskMobile(mobile: string): string {
  return `******${mobile.slice(-4)}`;
}

type OutboxTx = Pick<Database["db"], "insert">;

export async function queueTempPasswordOutbox(
  tx: OutboxTx,
  sealer: Pick<Sealer, "seal">,
  input: {
    recipientType: "agent" | "staff";
    recipientId: string;
    temporaryPassword: string;
    expiresAt: Date;
    email?: string | null;
    mobile?: string | null;
    locale?: "en" | "hi";
  },
): Promise<{ outboxId: string; emailMasked: string | null; smsMasked: string | null }> {
  const email = input.email?.trim() || null;
  const mobile = input.mobile?.trim() || null;
  if (!email && !mobile) {
    throw new ApplicationError(
      422,
      "CONTACT_REQUIRED",
      "An email address or mobile number is required to deliver the temporary password.",
      undefined,
      {
        reason: "STAFF_TEMP_PASSWORD_CONTACT_REQUIRED",
      },
    );
  }
  const outboxId = randomUUID();
  const envelope = sealer.seal(
    JSON.stringify({
      temporaryPassword: input.temporaryPassword,
      email,
      mobile,
    }),
  );
  await tx.insert(outbox).values({
    id: outboxId,
    topic: adminTempPasswordTopic,
    payload: {
      envelope,
      recipientType: input.recipientType,
      recipientId: input.recipientId,
      expiresAt: input.expiresAt.toISOString(),
      locale: input.locale ?? "en",
    },
  });
  return {
    outboxId,
    emailMasked: email ? maskEmail(email) : null,
    smsMasked: mobile ? maskMobile(mobile) : null,
  };
}

export function createRedisOutboxDispatcher(
  config: Pick<Config, "REDIS_URL" | "DEPLOY_ENV">,
  timeoutMs = 10_000,
  db?: Database["db"],
  claimedGraceMs = 20_000,
): { dispatch: OutboxDispatcher; close: () => Promise<void> } {
  // On timeout, cancel a row the worker has not claimed and drop its sealed secret, so a
  // "failed" answer is true (no late delivery, no secret left behind). A claimed row gets
  // a short grace period for its real result.
  const cancelUnclaimed = async (outboxId: string): Promise<boolean> => {
    if (!db) return true;
    const rows = await db
      .update(outbox)
      .set({ status: "failed", payload: sql`${outbox.payload} - 'envelope'` })
      .where(and(eq(outbox.id, outboxId), eq(outbox.status, "pending")))
      .returning({ id: outbox.id });
    return rows.length > 0;
  };
  const prefix = `bff:${config.DEPLOY_ENV}:`;
  let pub: Redis | undefined;

  const getPub = async () => {
    if (!pub) {
      pub = new Redis(config.REDIS_URL, {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 1000,
        commandTimeout: 2000,
      });
      pub.on("error", () => {});
      await pub.connect();
    }
    return pub;
  };

  const dispatch: OutboxDispatcher = async (outboxId, contact) => {
    const fallback: OutboxDispatchResult = {
      email: contact.hasEmail ? "failed" : "none",
      sms: contact.hasMobile ? "failed" : "none",
    };
    let sub: Redis | undefined;
    try {
      const publisher = await getPub();
      sub = publisher.duplicate({ lazyConnect: true });
      sub.on("error", () => {});
      await sub.connect();
      const resultChannel = `${prefix}outbox:result:${outboxId}`;
      const notifyChannel = `${prefix}outbox:notify`;

      const result = await new Promise<OutboxDispatchResult>((resolve) => {
        let timer = setTimeout(() => {
          void cancelUnclaimed(outboxId)
            .then((cancelled) => {
              if (cancelled) resolve(fallback);
              else timer = setTimeout(() => resolve(fallback), claimedGraceMs);
            })
            .catch(() => resolve(fallback));
        }, timeoutMs);
        sub!.on("message", (channel, message) => {
          if (channel !== resultChannel) return;
          try {
            const parsed = z
              .object({ email: deliveryStatusSchema, sms: deliveryStatusSchema })
              .parse(JSON.parse(message));
            clearTimeout(timer);
            resolve(parsed);
          } catch {
            clearTimeout(timer);
            resolve(fallback);
          }
        });
        void sub!
          .subscribe(resultChannel)
          .then(() => publisher.publish(notifyChannel, outboxId))
          .catch(() => {
            clearTimeout(timer);
            resolve(fallback);
          });
      });
      return result;
    } catch {
      return fallback;
    } finally {
      sub?.disconnect();
    }
  };

  return {
    dispatch,
    async close() {
      pub?.disconnect();
      pub = undefined;
    },
  };
}
