import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import type { Config } from "./config.js";
import * as schema from "./db-schema.js";

export function createDatabase(config: Config) {
  const pool = postgres(config.DATABASE_URL, {
    max: 10,
    connect_timeout: 2,
    idle_timeout: 20,
    connection: { statement_timeout: 5000 },
  });
  return {
    db: drizzle(pool, { schema }),
    async ping() {
      await pool`select 1`;
    },
    async close() {
      await pool.end({ timeout: 5 });
    },
  };
}
export type Database = ReturnType<typeof createDatabase>;
