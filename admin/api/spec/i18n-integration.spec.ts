import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { desc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createI18nRepository } from "../src/modules/i18n/repository.js";
import { createDatabase } from "../src/platform/db.js";
import { auditLog } from "../src/platform/db-schema.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP admin i18n integration: container runtime unavailable.");
}

describe.skipIf(!available)("Admin i18n repository integration (Postgres)", () => {
  let pg: StartedPostgreSqlContainer;
  let database: ReturnType<typeof createDatabase>;
  const config = testConfig();
  const actor = {
    requestId: randomUUID(),
    ip: "127.0.0.1",
    actor: { id: randomUUID(), role: "admin" as const },
  };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    config.DATABASE_URL = pg.getConnectionUri();
    database = createDatabase(config);
    await migrate(database.db, {
      migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
    });
  });

  afterAll(async () => {
    await database?.close();
    await pg?.stop();
  });

  it("enforces minCompleteness on locale enable, audits publishes, and retires prior versions", async () => {
    const repo = createI18nRepository(database.db);

    await repo.createLocale(actor, {
      tag: "en",
      englishName: "English",
      nativeName: "English",
      script: "Latn",
      direction: "ltr",
      fallbackChain: [],
      minCompleteness: 100,
    });
    await repo.updateLocale(actor, "en", { status: "enabled" });

    const enDraft = await repo.createPack(actor, {
      namespace: "sdk.chrome",
      locale: "en",
      body: {
        "sdk.chrome.continue": "Continue",
        "sdk.chrome.back": "Back",
      },
    });
    await repo.publishPack(actor, enDraft.id, null);

    await repo.createLocale(actor, {
      tag: "hi",
      englishName: "Hindi",
      nativeName: "हिन्दी",
      script: "Deva",
      direction: "ltr",
      fallbackChain: ["en"],
      minCompleteness: 80,
    });

    const hiDraft1 = await repo.createPack(actor, {
      namespace: "sdk.chrome",
      locale: "hi",
      body: { "sdk.chrome.continue": "आगे बढ़ें" },
    });
    await repo.publishPack(actor, hiDraft1.id, null);

    // 50% < 80% -> enabling blocked
    await expect(repo.updateLocale(actor, "hi", { status: "enabled" })).rejects.toThrow(
      /minCompleteness/,
    );

    const hiDraft2 = await repo.createPack(actor, {
      namespace: "sdk.chrome",
      locale: "hi",
      body: { "sdk.chrome.continue": "आगे बढ़ें", "sdk.chrome.back": "वापस" },
    });
    await repo.publishPack(actor, hiDraft2.id, 1);

    const v1 = await repo.getPack(hiDraft1.id);
    expect(v1.status).toBe("retired");

    const enabled = await repo.updateLocale(actor, "hi", { status: "enabled" });
    expect(enabled.status).toBe("enabled");
    expect(enabled.completenessPercent).toBe(100);

    const audits = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.actorId, actor.actor.id))
      .orderBy(desc(auditLog.at));
    expect(audits.some((a) => a.action === "admin.i18n.pack.publish")).toBe(true);
    expect(audits.some((a) => a.action === "admin.i18n.locale.enabled")).toBe(true);
  });
});
