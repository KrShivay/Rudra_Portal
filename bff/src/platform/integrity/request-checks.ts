import { AsyncLocalStorage } from "node:async_hooks";
import type { FastifyRequest } from "fastify";
import type { IntegrityAuditRecord, LocationCheckSummary } from "./types.js";

interface RequestCheckContext {
  agentId?: string;
  integrity?: IntegrityAuditRecord;
  locationCheck?: LocationCheckSummary;
  deferSessionGeo?: boolean;
  pendingSessionGeoSave?: () => Promise<void>;
}

const checkStore = new AsyncLocalStorage<RequestCheckContext>();
const rawBodyHashes = new WeakMap<FastifyRequest, string>();

export function runWithRequestChecks<T>(
  fn: () => T,
  options?: { deferSessionGeo?: boolean },
): T {
  return checkStore.run({ deferSessionGeo: options?.deferSessionGeo }, fn);
}

export function isSessionGeoDeferred(): boolean {
  return Boolean(checkStore.getStore()?.deferSessionGeo);
}

export function setPendingSessionGeoSave(fn: () => Promise<void>) {
  const store = checkStore.getStore();
  if (store) store.pendingSessionGeoSave = fn;
}

export async function flushPendingSessionGeoSave() {
  const store = checkStore.getStore();
  if (!store) return;
  store.deferSessionGeo = false;
  const pending = store.pendingSessionGeoSave;
  store.pendingSessionGeoSave = undefined;
  if (pending) await pending();
}

export function setRequestAgentId(agentId: string) {
  const store = checkStore.getStore();
  if (store) store.agentId = agentId;
}

export function getRequestAgentId(): string | undefined {
  return checkStore.getStore()?.agentId;
}

export function setRequestIntegrity(record: IntegrityAuditRecord) {
  const store = checkStore.getStore();
  if (store) store.integrity = record;
}

export function getRequestIntegrity(): IntegrityAuditRecord | undefined {
  return checkStore.getStore()?.integrity;
}

export function setRequestLocationCheck(summary: LocationCheckSummary) {
  const store = checkStore.getStore();
  if (store) store.locationCheck = summary;
}

export function getRequestLocationCheck(): LocationCheckSummary | undefined {
  return checkStore.getStore()?.locationCheck;
}

export function setRawBodySha256(request: FastifyRequest, hex: string) {
  rawBodyHashes.set(request, hex);
}

export function getRawBodySha256(request: FastifyRequest): string | undefined {
  return rawBodyHashes.get(request);
}
