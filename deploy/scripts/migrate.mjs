// Same migration API/folder as bff/scripts/migrate.ts, without a TS runtime.
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
if (process.argv.includes("--simulator")) {
  if (process.env.DEPLOY_ENV === "production") throw new Error("Simulator forbidden in production");
  if (!process.env.SIM_DATABASE_URL) throw new Error("Migrator SIM_DATABASE_URL is required");
  const { migrateSimulator } = await import("./dist/core/simulator/migrate.js");
  await migrateSimulator(process.env.SIM_DATABASE_URL);
} else {
  if (!process.env.DATABASE_URL) throw new Error("Migrator DATABASE_URL is required");
  const pool = postgres(process.env.DATABASE_URL, { max: 1 });
  try {
    if (!process.argv.includes("--audit-partitions-only"))
      await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
    // Keep scheduled partition locks shorter than the API statement timeout.
    await pool`set lock_timeout = '1s'`;
    await pool`set statement_timeout = '2s'`;
    await pool`select provision_audit_partitions()`;
  } finally {
    await pool.end();
  }
}
