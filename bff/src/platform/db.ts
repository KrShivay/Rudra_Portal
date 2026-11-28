import { randomUUID } from "node:crypto";
import { SpanKind } from "@opentelemetry/api";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import type { Config } from "./config.js";
import * as schema from "./db-schema.js";
import { traceOperation } from "./tracing.js";

export function createDatabase(config: Config) {
  const applicationName = `rd-${randomUUID()}`;
  const pool = postgres(config.DATABASE_URL, {
    max: config.DB_POOL_MAX,
    connect_timeout: config.DB_CONNECT_TIMEOUT_SECONDS,
    idle_timeout: 20,
    connection: {
      statement_timeout: config.DB_STATEMENT_TIMEOUT_MS,
      application_name: applicationName,
    },
  });
  // Read pool statistics through a separate short-lived connection so a saturated
  // application pool can still be measured.
  const observer = postgres(config.DATABASE_URL, {
    max: 1,
    connect_timeout: config.DB_CONNECT_TIMEOUT_SECONDS,
    idle_timeout: 10,
    connection: { statement_timeout: 1000 },
  });
  let inFlight = 0;
  async function observe<T>(name: string, run: () => Promise<T>): Promise<T> {
    inFlight++;
    try {
      return await traceOperation(name, SpanKind.CLIENT, run);
    } finally {
      inFlight--;
    }
  }

  // Drizzle uses unsafe for queries and begin for transactions. Keep the query
  // lazy so Drizzle can configure its result mode before execution.
  const unsafe = pool.unsafe.bind(pool);
  pool.unsafe = <T extends unknown[]>(...args: Parameters<typeof pool.unsafe>) => {
    const query = unsafe<T>(...args);
    const then = query.then.bind(query);
    let result: Promise<Awaited<typeof query>> | undefined;
    query.then = (fulfilled, rejected) => {
      result ??= observe("postgresql.query", () => then());
      return result.then(fulfilled, rejected);
    };
    return query;
  };
  pool.begin = new Proxy(pool.begin, {
    apply: (begin, receiver, args) =>
      observe("postgresql.transaction", () => Reflect.apply(begin, receiver, args)),
  });

  return {
    db: drizzle(pool, { schema }),
    async ping() {
      await observe("postgresql.ping", () => pool`select 1`);
    },
    async poolStats() {
      const [sample] = await observer<{ total: number; idle: number }[]>`
        select count(*)::int as total, count(*) filter (where state = 'idle')::int as idle
        from pg_stat_activity
        where application_name = ${applicationName}
          and datname = current_database() and usename = current_user
      `;
      // Postgres.js exposes no waiter count and can pipeline multiple queries per
      // connection. This measures work above configured connection capacity.
      return { ...sample!, waiting: Math.max(0, inFlight - config.DB_POOL_MAX) };
    },
    async countPendingOutbox() {
      const [row] = await observer<{ count: number }[]>`
        select count(*)::int as count from outbox where status = 'pending'
      `;
      return row!.count;
    },
    async close() {
      await Promise.all([pool.end({ timeout: 5 }), observer.end({ timeout: 2 })]);
    },
  };
}
export type Database = ReturnType<typeof createDatabase>;
