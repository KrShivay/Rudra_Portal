import { sql } from "drizzle-orm";
import { sessionLocations } from "./db-schema.js";
import type { Database } from "./db.js";
import { isSessionGeoDeferred, setPendingSessionGeoSave } from "./integrity/request-checks.js";
import { getReceivedGeo } from "./request-geo.js";

async function writeSessionGeo(
  db: Pick<Database["db"], "insert">,
  sessionKey: string,
  agentId: string,
  fix: NonNullable<ReturnType<typeof getReceivedGeo>>,
) {
  await db
    .insert(sessionLocations)
    .values({ sessionKey, agentId, ...fix })
    .onConflictDoUpdate({
      target: sessionLocations.sessionKey,
      set: fix,
      setWhere: sql`${sessionLocations.receivedAt} <= ${new Date(fix.receivedAt.getTime() - 30_000).toISOString()}::timestamptz`,
    });
}

export async function saveSessionGeo(
  db: Pick<Database["db"], "insert"> | undefined,
  sessionKey: string,
  agentId: string,
) {
  const fix = getReceivedGeo();
  if (!db || !fix) return;
  if (isSessionGeoDeferred()) {
    setPendingSessionGeoSave(() => writeSessionGeo(db, sessionKey, agentId, fix));
    return;
  }
  await writeSessionGeo(db, sessionKey, agentId, fix);
}
