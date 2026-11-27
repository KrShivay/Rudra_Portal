import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required (use the migrator role)");
const pool = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  await pool`select provision_audit_partitions()`;
} finally {
  await pool.end();
}
