import { AsyncLocalStorage } from "node:async_hooks";
import type postgres from "postgres";
import type { CaptureContext } from "../core/contract/capture-context.js";

export type RequestGeo = NonNullable<CaptureContext["geo"]>;
const location = new AsyncLocalStorage<{
  geo: RequestGeo;
  receivedAt: Date;
  flagPresent: boolean;
}>();

export function runWithRequestGeo(
  geo: RequestGeo,
  receivedAt: Date,
  done: () => void,
  flagPresent = false,
) {
  location.run({ geo, receivedAt, flagPresent }, done);
}
export function getRequestGeo() {
  return location.getStore()?.geo;
}
export function requestGeoJson(sql: Pick<postgres.Sql, "json">) {
  const geo = getRequestGeo();
  return geo ? sql.json(geo) : null;
}
export function getReceivedGeo() {
  return location.getStore();
}
