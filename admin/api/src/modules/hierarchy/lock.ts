import { sql } from "drizzle-orm";

const HIERARCHY_ADVISORY_LOCK_KEY = 7302001;

type LockExecutor = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};

/** Serializes all employee hierarchy, level, and tail-mapping writes in the current transaction. */
export async function acquireHierarchyLock(tx: LockExecutor): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${HIERARCHY_ADVISORY_LOCK_KEY})`);
}
