import { sql } from "drizzle-orm";
import { sessionLocations } from "./db-schema.js";
import type { Database } from "./db.js";
import { getReceivedGeo } from "./request-geo.js";

export async function saveSessionGeo(
  db: Pick<Database["db"], "insert"> | undefined,
  sessionKey: string,
  agentId: string,
) {
  const fix = getReceivedGeo();
  if (!db || !fix) return;
  await db
    .insert(sessionLocations)
    .values({ sessionKey, agentId, ...fix })
    .onConflictDoUpdate({
      target: sessionLocations.sessionKey,
      set: fix,
      setWhere: sql`${sessionLocations.receivedAt} <= ${new Date(fix.receivedAt.getTime() - 30_000).toISOString()}::timestamptz`,
    });
}
