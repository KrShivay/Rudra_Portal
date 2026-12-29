import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createTempPasswordOutboxProcessor,
  adminTempPasswordTopic,
} from "../src/modules/notifications/temp-password-outbox.js";
import {
  renderTemporaryPasswordEmail,
  renderTemporaryPasswordSms,
} from "../src/modules/notifications/templates.js";
import { createTestInbox } from "../src/modules/test-auth/test-auth.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { outbox } from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Outbox integration requires Docker in CI");
  available = false;
  console.warn("SKIP temp-password outbox integration: Docker/container runtime is unavailable.");
}

describe("temporary password EN/HI templates", () => {
  it("renders password, expiry, first sign-in change, and support line in EN and HI", () => {
    const expiresAt = "2026-12-24T12:00:00.000Z";
    const enEmail = renderTemporaryPasswordEmail({
      locale: "en",
      password: "Temp!Password123",
      expiresAt,
    });
    expect(enEmail.text).toContain("Temp!Password123");
    expect(enEmail.text).toContain("Change it at first sign-in");
    expect(enEmail.text).toContain("support");
    const hiEmail = renderTemporaryPasswordEmail({
      locale: "hi",
      password: "Temp!Password123",
      expiresAt,
    });
    expect(hiEmail.text).toContain("Temp!Password123");
    expect(hiEmail.text).toContain("पहली बार साइन इन");
    expect(hiEmail.text).toContain("सहायता");
    const enSms = renderTemporaryPasswordSms({
      locale: "en",
      password: "Temp!Password123",
      expiresAt,
    });
    expect(enSms).toContain("Temp!Password123");
    expect(enSms).toContain("Change it at first sign-in");
    const hiSms = renderTemporaryPasswordSms({
      locale: "hi",
      password: "Temp!Password123",
      expiresAt,
    });
    expect(hiSms).toContain("Temp!Password123");
    expect(hiSms).toContain("पहली बार साइन इन");
  });
});

describe.skipIf(!available)("admin temporary password outbox worker integration", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let cache: StartedTestContainer | undefined;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  const config = testConfig();

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    database = createDatabase({ ...config, DATABASE_URL: pg.getConnectionUri() });
    await migrate(database.db, {
      migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
    });
    redis = createRedis({
      ...config,
      REDIS_URL: `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`,
    });
    await redis.connect();
  });

  afterAll(async () => {
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("delivers email and SMS to test-inbox, scrubs envelope, and sends email-only when SMS is unavailable in production", async () => {
    const keyring = createKeyring(config);
    const inbox = createTestInbox(redis, 300);
    const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
    const recipientId = randomUUID();
    const outboxId = randomUUID();
    const sealed = keyring.encrypt(
      JSON.stringify({
        temporaryPassword: "FictionalTempPassword999",
        email: "agent@example.test",
        mobile: "9999000001",
      }),
    );

    await database.db.insert(outbox).values({
      id: outboxId,
      topic: adminTempPasswordTopic,
      payload: {
        envelope: `${sealed.version}.${sealed.value}`,
        recipientType: "agent",
        recipientId,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        locale: "en",
      },
    });

    const processJob = createTempPasswordOutboxProcessor({
      database,
      keyring,
      emailSender: {
        available: () => true,
        sendMessage: async (msg) => {
          sentEmails.push({ to: msg.to, subject: msg.subject, text: msg.text });
        },
      },
      smsSender: {
        available: () => false,
        send: vi.fn(),
      },
      testInbox: inbox,
      logger: { info: vi.fn(), warn: vi.fn() },
    });

    const result = await processJob(outboxId);
    expect(result).toEqual({ email: "sent", sms: "sent" });
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]!.text).toContain("FictionalTempPassword999");
    expect(await inbox.take(recipientId)).toBe("FictionalTempPassword999");

    const [updated] = await database.db.select().from(outbox).where(eq(outbox.id, outboxId));
    expect(updated!.status).toBe("sent");
    expect((updated!.payload as Record<string, unknown>).envelope).toBeUndefined();

    // Production without a real SMS provider (no testInbox, smsSender.available() === false): sends email only.
    const prodOutboxId = randomUUID();
    const prodSealed = keyring.encrypt(
      JSON.stringify({
        temporaryPassword: "ProdTempPassword999",
        email: "agent@example.test",
        mobile: "9999000001",
      }),
    );
    await database.db.insert(outbox).values({
      id: prodOutboxId,
      topic: adminTempPasswordTopic,
      payload: {
        envelope: `${prodSealed.version}.${prodSealed.value}`,
        recipientType: "agent",
        recipientId: randomUUID(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        locale: "en",
      },
    });
    const processProdJob = createTempPasswordOutboxProcessor({
      database,
      keyring,
      emailSender: {
        available: () => true,
        sendMessage: async () => {},
      },
      smsSender: {
        available: () => false,
        send: vi.fn(),
      },
      logger: { info: vi.fn(), warn: vi.fn() },
    });
    expect(await processProdJob(prodOutboxId)).toEqual({ email: "sent", sms: "none" });
  });
});
