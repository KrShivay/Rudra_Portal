import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import { standaloneTransactions } from "../modules/bill-collect/reconcile-schema.js";
import type { Database } from "./db.js";
import { moneySubmissions, sessionLocations } from "./db-schema.js";
import { ApplicationError } from "./errors.js";
import { mockLocationError } from "./location.js";
import {
  flushPendingSessionGeoSave,
  getRequestAgentId,
  setRequestLocationCheck,
} from "./integrity/request-checks.js";
import type { SecuritySettingsStore } from "./integrity/settings.js";
import type { LocationCheckSummary, SecuritySettings } from "./integrity/types.js";
import { getReceivedGeo, type RequestGeo } from "./request-geo.js";

const INDIA_LAT_MIN = 6.0;
const INDIA_LAT_MAX = 37.5;
const INDIA_LON_MIN = 68.0;
const INDIA_LON_MAX = 98.0;

function isInIndiaBounds(lat: number, lon: number): boolean {
  return (
    lat >= INDIA_LAT_MIN && lat <= INDIA_LAT_MAX && lon >= INDIA_LON_MIN && lon <= INDIA_LON_MAX
  );
}

function haversineKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface LocationBaseline {
  geo: RequestGeo;
  at: Date;
  source: "session" | "submission";
}

export function evaluateMoneyLocation(input: {
  geo: RequestGeo;
  flagPresent: boolean;
  isAppRoute: boolean;
  settings: SecuritySettings;
  baseline?: LocationBaseline | null;
  nowMs?: number;
}): { summary: LocationCheckSummary; error?: ApplicationError } {
  const nowMs = input.nowMs ?? Date.now();
  const { geo, flagPresent, isAppRoute, settings, baseline } = input;
  const ageMs = Math.max(0, nowMs - Date.parse(geo.fixAt));
  const inIndia = isInIndiaBounds(geo.latitude, geo.longitude);
  const reasons: string[] = [];
  let firstError: ApplicationError | undefined;

  if (geo.mock) {
    reasons.push("REQUEST_LOCATION_MOCK_ON_MONEY_WRITE");
    firstError ??= mockLocationError(geo);
  }
  if (isAppRoute && !flagPresent) {
    reasons.push("REQUEST_LOCATION_FLAG_MISSING");
    firstError ??= new ApplicationError(
      403,
      "LOCATION_UNTRUSTED",
      "We could not confirm your location.",
      { reason: "REQUEST_LOCATION_FLAG_MISSING" },
    );
  }
  if (!settings.locationMoneyAllowApproximate && geo.precision === "approximate") {
    reasons.push("REQUEST_LOCATION_APPROXIMATE_NOT_ALLOWED");
    firstError ??= new ApplicationError(
      403,
      "LOCATION_UNTRUSTED",
      "We could not confirm your location.",
      { reason: "REQUEST_LOCATION_APPROXIMATE_NOT_ALLOWED" },
    );
  }
  if (geo.accuracyM > settings.locationMoneyMaxAccuracyM) {
    reasons.push("REQUEST_LOCATION_ACCURACY_TOO_HIGH");
    firstError ??= new ApplicationError(
      403,
      "LOCATION_UNTRUSTED",
      "We could not confirm your location.",
      { reason: "REQUEST_LOCATION_ACCURACY_TOO_HIGH" },
    );
  }
  if (ageMs > settings.locationMoneyMaxAgeS * 1000) {
    reasons.push("REQUEST_LOCATION_MONEY_FIX_EXPIRED");
    firstError ??= new ApplicationError(
      403,
      "LOCATION_UNTRUSTED",
      "We could not confirm your location.",
      { reason: "REQUEST_LOCATION_MONEY_FIX_EXPIRED" },
    );
  }
  if (settings.locationMoneyIndiaBounds && !inIndia) {
    reasons.push("REQUEST_LOCATION_OUTSIDE_INDIA");
    firstError ??= new ApplicationError(
      403,
      "LOCATION_UNTRUSTED",
      "We could not confirm your location.",
      { reason: "REQUEST_LOCATION_OUTSIDE_INDIA" },
    );
  }

  let travelKmh: number | undefined;
  let baselineAt: string | undefined;
  let baselineSource: "none" | "session" | "submission" = "none";

  if (baseline) {
    const baselineAgeMs = nowMs - baseline.at.getTime();
    if (baselineAgeMs >= 0 && baselineAgeMs <= settings.locationMoneyBaselineResetH * 3600_000) {
      baselineSource = baseline.source;
      baselineAt = baseline.at.toISOString();
      const distanceKm = haversineKm(baseline.geo, geo);
      const fixTimeDiffMs = Date.parse(geo.fixAt) - Date.parse(baseline.geo.fixAt);
      const elapsedHours = Math.max(fixTimeDiffMs / 3600_000, 1 / 3600);
      travelKmh = Math.round((distanceKm / elapsedHours) * 10) / 10;
      if (
        distanceKm > settings.locationMoneyMinTravelKm &&
        travelKmh > settings.locationMoneyMaxSpeedKmh
      ) {
        reasons.push("REQUEST_LOCATION_IMPOSSIBLE_TRAVEL");
        firstError ??= new ApplicationError(
          403,
          "LOCATION_UNTRUSTED",
          "We could not confirm your location.",
          { reason: "REQUEST_LOCATION_IMPOSSIBLE_TRAVEL" },
        );
      }
    }
  }

  const summary: LocationCheckSummary = {
    result: reasons.length === 0 ? "pass" : "fail",
    reasons,
    accuracyM: geo.accuracyM,
    ageMs,
    precision: geo.precision,
    mock: geo.mock,
    flagPresent,
    inIndia,
    ...(travelKmh !== undefined ? { travelKmh } : {}),
    ...(baselineAt !== undefined ? { baselineAt } : {}),
    baseline: baselineSource,
  };

  return { summary, error: firstError };
}

async function loadAgentBaseline(
  db: Database["db"],
  agentId: string,
): Promise<LocationBaseline | null> {
  const [[sessionFix], [submissionFix], [standaloneFix]] = await Promise.all([
    db
      .select({ geo: sessionLocations.geo, receivedAt: sessionLocations.receivedAt })
      .from(sessionLocations)
      .where(and(eq(sessionLocations.agentId, agentId), isNotNull(sessionLocations.geo)))
      .orderBy(desc(sessionLocations.receivedAt))
      .limit(1),
    db
      .select({ geo: moneySubmissions.geo, createdAt: moneySubmissions.createdAt })
      .from(moneySubmissions)
      .where(and(eq(moneySubmissions.agentId, agentId), isNotNull(moneySubmissions.geo)))
      .orderBy(desc(moneySubmissions.createdAt))
      .limit(1),
    db
      .select({ geo: standaloneTransactions.geo, createdAt: standaloneTransactions.createdAt })
      .from(standaloneTransactions)
      .where(
        and(eq(standaloneTransactions.agentId, agentId), isNotNull(standaloneTransactions.geo)),
      )
      .orderBy(desc(standaloneTransactions.createdAt))
      .limit(1),
  ]);

  const candidates: LocationBaseline[] = [];
  if (sessionFix?.geo) {
    candidates.push({
      geo: sessionFix.geo,
      at: new Date(sessionFix.geo.fixAt),
      source: "session",
    });
  }
  if (submissionFix?.geo) {
    candidates.push({
      geo: submissionFix.geo,
      at: new Date(submissionFix.geo.fixAt),
      source: "submission",
    });
  }
  if (standaloneFix?.geo) {
    candidates.push({
      geo: standaloneFix.geo,
      at: new Date(standaloneFix.geo.fixAt),
      source: "submission",
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.at.getTime() - a.at.getTime());
  return candidates[0] ?? null;
}

export function createMoneyLocationEnforcer(deps: {
  db: Database["db"] | undefined;
  settingsStore: SecuritySettingsStore;
}): preHandlerHookHandler {
  return async (request) => {
    const received = getReceivedGeo();
    if (!received) return;

    const agentId =
      (request as FastifyRequest & { appSession?: { agentId: string } }).appSession?.agentId ??
      getRequestAgentId();
    const [settings, baseline] = await Promise.all([
      deps.settingsStore.get(),
      agentId && deps.db ? loadAgentBaseline(deps.db, agentId) : Promise.resolve(null),
    ]);

    const isAppRoute = (request.routeOptions.url ?? request.url).startsWith("/app/");
    const { summary } = evaluateMoneyLocation({
      geo: received.geo,
      flagPresent: received.flagPresent,
      isAppRoute,
      settings,
      baseline,
      nowMs: received.receivedAt.getTime(),
    });
    // Owner, 23 Dec 2026: record only. Mock fixes are still refused by enforceLocation (CORE-6d).
    setRequestLocationCheck(summary);
    await flushPendingSessionGeoSave();
  };
}
