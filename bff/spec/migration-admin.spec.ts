import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { createDatabase, type Database } from "../src/platform/db.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Migration test requires Docker in CI");
  available = false;
  console.warn("SKIP 0009 migration: Docker unavailable");
}

describe.skipIf(!available)("0009 back-office migration", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let database: Database;
  const userId = "00000000-0000-4000-8000-000000000001";

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    database = createDatabase({ ...testConfig(), DATABASE_URL: pg.getConnectionUri() });
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await database.db
      .execute(sql`insert into admin.backoffice_users (id, email, name, role, password_hash)
      values (${userId}, 'Fixture@backoffice.example', 'Fixture', 'admin', 'fake')`);
  });
  afterAll(async () => {
    await database?.close();
    await pg?.stop();
  });

  it("enforces case-insensitive staff email uniqueness and defaults", async () => {
    const result = await database.db.execute(
      sql`select must_change, failed_count, generation from admin.backoffice_users`,
    );
    expect(result[0]).toEqual({ must_change: true, failed_count: 0, generation: 0 });
    await expect(
      database.db.execute(sql`insert into admin.backoffice_users (email, name, role, password_hash)
      values ('fixture@backoffice.example', 'Other', 'support', 'fake')`),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("enforces staff role and nonnegative failures", async () => {
    for (const assignment of [sql`role = 'agent'`, sql`failed_count = -1`]) {
      await expect(
        database.db.execute(sql`update admin.backoffice_users set ${assignment}`),
      ).rejects.toMatchObject({ cause: { code: "23514" } });
    }
  });

  it("enforces banner links, severity, date ranges and editor foreign keys", async () => {
    for (const statement of [
      sql`insert into admin.banners (title, body, starts_at, updated_by, link_route)
        values ('Title', 'Body', now(), ${userId}, 'https://other.example')`,
      sql`insert into admin.banners (title, body, starts_at, ends_at, updated_by)
        values ('Title', 'Body', now(), now(), ${userId})`,
      sql`insert into admin.notices (title, body, severity, starts_at, updated_by)
        values ('Title', 'Body', 'unknown', now(), ${userId})`,
      sql`insert into admin.notices (title, body, severity, starts_at, ends_at, updated_by)
        values ('Title', 'Body', 'info', now(), now() - interval '1 hour', ${userId})`,
    ]) {
      await expect(database.db.execute(statement)).rejects.toMatchObject({
        cause: { code: "23514" },
      });
    }
    await expect(
      database.db.execute(sql`insert into admin.banners (title, body, starts_at, updated_by)
      values ('Title', 'Body', now(), gen_random_uuid())`),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(
      database.db
        .execute(sql`insert into admin.notices (title, body, severity, starts_at, updated_by)
      values ('Title', 'Body', 'info', now(), gen_random_uuid())`),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
  });
});
