import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { testConfig } from "./helpers.js";
import { createDatabase, type Database } from "../src/platform/db.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Migration test requires Docker in CI");
  available = false;
  console.warn("SKIP P3a migration: Docker unavailable");
}
describe.skipIf(!available)("0007/0008 migrations", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let database: Database | undefined;
  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    database = createDatabase({ ...testConfig(), DATABASE_URL: pg.getConnectionUri() });
  });
  afterAll(async () => {
    await database?.close();
    await pg?.stop();
  });
  it("carries a live PIN lock into pin_locked_at and drops the TOTP columns", async () => {
    const db = database!.db;
    // Stop before 0008 first so the old lock column still exists.
    const partial = mkdtempSync(join(tmpdir(), "drizzle-p3a-"));
    cpSync("./drizzle", partial, { recursive: true });
    const journalPath = join(partial, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ tag: string }>;
    };
    writeFileSync(
      journalPath,
      JSON.stringify({
        ...journal,
        entries: journal.entries.filter((entry) => Number(entry.tag.slice(0, 4)) < 8),
      }),
    );
    await migrate(db, { migrationsFolder: partial });
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    for (const [n, lock] of [
      [1, "now() + interval '1 hour'"],
      [2, "now() - interval '1 hour'"],
      [3, "null"],
    ] as const) {
      await db.execute(
        sql.raw(
          `insert into agents (id, mobile, name) values ('${id(n)}', '900000000${n}', 'Fictional ${n}')`,
        ),
      );
      await db.execute(
        sql.raw(
          `insert into agent_credentials (agent_id, password_hash, pin_locked_until) values ('${id(n)}', 'x', ${lock})`,
        ),
      );
    }
    await migrate(db, { migrationsFolder: "./drizzle" });
    const rows = await db.execute<{ agent_id: string; locked: boolean }>(
      sql`select agent_id, pin_locked_at is not null as locked from agent_credentials order by agent_id`,
    );
    expect([...rows].map((row) => row.locked)).toEqual([true, false, false]);
    const dropped = await db.execute<{ name: string }>(sql`
      select table_name as name from information_schema.tables where table_name = 'agent_2fa'
      union all select column_name from information_schema.columns
        where (table_name, column_name) in (('agents','two_factor_required'),('agent_credentials','pin_locked_until'))`);
    expect([...dropped]).toEqual([]);
    const defaults = await db.execute<{ tpin_enabled: boolean; tpin_failed_count: number }>(
      sql`select tpin_enabled, tpin_failed_count from agent_credentials limit 1`,
    );
    expect([...defaults][0]).toEqual({ tpin_enabled: true, tpin_failed_count: 0 });
    await expect(
      db.execute(sql`update agent_credentials set tpin_enabled = false`),
    ).rejects.toThrow();
  });
});
