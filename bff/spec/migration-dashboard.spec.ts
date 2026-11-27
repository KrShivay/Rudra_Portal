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
  if (process.env.CI) throw new Error("0010 migration test requires Docker in CI");
  available = false;
  console.warn("SKIP 0010 migration: Docker unavailable");
}

describe.skipIf(!available)("0010 service catalogue migration", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let database: Database;
  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    database = createDatabase({ ...testConfig(), DATABASE_URL: pg.getConnectionUri() });
    await migrate(database.db, { migrationsFolder: "./drizzle" });
  });
  afterAll(async () => {
    await database?.close();
    await pg?.stop();
  });

  it("seeds the ordered services (including UPI, PG, insurance, CMS and network) and applies defaults", async () => {
    const rows = await database.db.execute(sql`select code, title_key, icon, route, remote,
      sort_order, enabled, updated_at is not null as timestamp_set
      from public.service_catalogue order by sort_order`);
    expect([...rows]).toEqual(
      [
        ["recharge", "smartphone"],
        ["bbps", "receipt"],
        ["bc", "bank"],
        ["settlement", "swap"],
        ["aeps", "fingerprint"],
        ["upi", "qr"],
        ["pg", "card"],
        ["insurance", "shield"],
        ["cms", "payments"],
        ["network", "hub"],
      ].map(([code, icon], index) => ({
        code,
        title_key: `services.${code}`,
        icon,
        route: code === "bc" ? "/dmt" : `/${code}`,
        remote: code === "bc" ? "dmt" : code,
        sort_order: (index + 1) * 10,
        enabled: true,
        timestamp_set: true,
      })),
    );
  });

  it("rejects unknown service codes, malformed routes and malformed remotes", async () => {
    for (const assignment of [
      sql`code = 'wire'`,
      sql`route = 'https://other.example'`,
      sql`remote = 'bad-remote'`,
    ]) {
      await expect(
        database.db.execute(sql`update public.service_catalogue set ${assignment}
        where code = 'recharge'`),
      ).rejects.toMatchObject({ cause: { code: "23514" } });
    }
  });
});
