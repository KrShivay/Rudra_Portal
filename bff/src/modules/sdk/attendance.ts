const EARTH_RADIUS_M = 6_371_000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function istDateString(nowMs: number): string {
  return new Date(nowMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface GeofenceSettingsConfig {
  enabled: boolean;
  outsideAction: "flag" | "reject";
  defaultRadiusM: number;
}

export interface GeofencePointCandidate {
  id: string;
  name: string;
  pointType: "office" | "beat";
  scopeType: "global" | "team" | "user";
  scopeValue: string | null;
  lat: number;
  lon: number;
  radiusM: number;
}

export interface GeofenceEvaluation {
  geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
  pointId: string | null;
  pointName: string | null;
  distanceM: number | null;
}

export function evaluateAttendanceGeofence(params: {
  settings: GeofenceSettingsConfig;
  points: GeofencePointCandidate[];
  lat: number;
  lon: number;
}): GeofenceEvaluation {
  const { settings, points, lat, lon } = params;
  if (!settings.enabled) {
    return {
      geofenceStatus: "not_checked",
      pointId: null,
      pointName: null,
      distanceM: null,
    };
  }

  let bestInside: { point: GeofencePointCandidate; distanceM: number } | null = null;
  let nearest: { point: GeofencePointCandidate; distanceM: number } | null = null;

  for (const point of points) {
    const distanceM = haversineDistanceMeters(lat, lon, point.lat, point.lon);
    if (!nearest || distanceM < nearest.distanceM) {
      nearest = { point, distanceM };
    }
    if (distanceM <= point.radiusM) {
      if (!bestInside || distanceM < bestInside.distanceM) {
        bestInside = { point, distanceM };
      }
    }
  }

  if (bestInside) {
    return {
      geofenceStatus: "inside",
      pointId: bestInside.point.id,
      pointName: bestInside.point.name,
      distanceM: Math.round(bestInside.distanceM),
    };
  }

  return {
    geofenceStatus: settings.outsideAction === "reject" ? "outside_rejected" : "outside_flagged",
    pointId: nearest?.point.id ?? null,
    pointName: nearest?.point.name ?? null,
    distanceM: nearest ? Math.round(nearest.distanceM) : null,
  };
}

export const DEFAULT_TRACKING_INTERVAL_MINUTES = 5;
export const DEFAULT_TRACKING_END_TIME = "20:00";
export const TRAIL_CLOCK_SKEW_MS = 2 * 60 * 1000;
export const TRAIL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface TrackingPeriod {
  startedAtMs: number;
  endedAtMs: number;
  open: boolean;
}

export interface TrailGap {
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
}

export function trackingWindow(
  eventDate: string,
  open: boolean,
  nowMs: number,
  endTime = DEFAULT_TRACKING_END_TIME,
) {
  const end = Date.parse(`${eventDate}T${endTime}:00+05:30`);
  return {
    serverTime: new Date(nowMs).toISOString(),
    trackingEndsAt: new Date(end).toISOString(),
    shouldTrack: open && istDateString(nowMs) === eventDate && nowMs < end,
  };
}

export function buildEmployeeTrackingPeriods(
  punches: Array<{ eventType: "check_in" | "check_out"; createdAt: Date }>,
  eventDate: string,
  endTime: string,
  capNowMs?: number,
): TrackingPeriod[] {
  const endTimeMs = Date.parse(`${eventDate}T${endTime}:00+05:30`);
  const sorted = [...punches].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const periods: TrackingPeriod[] = [];
  let openStartMs: number | null = null;

  for (const punch of sorted) {
    const t = punch.createdAt.getTime();
    if (punch.eventType === "check_in") {
      if (openStartMs === null) openStartMs = t;
    } else if (openStartMs !== null) {
      if (openStartMs < endTimeMs) {
        const endedAtMs = Math.min(t, endTimeMs);
        if (endedAtMs >= openStartMs) {
          periods.push({ startedAtMs: openStartMs, endedAtMs, open: false });
        }
      }
      openStartMs = null;
    }
  }

  if (openStartMs !== null && openStartMs < endTimeMs) {
    const capMs = capNowMs !== undefined ? Math.min(capNowMs, endTimeMs) : endTimeMs;
    const endedAtMs = Math.max(openStartMs, capMs);
    periods.push({ startedAtMs: openStartMs, endedAtMs, open: true });
  }

  return periods;
}

/**
 * A gap is a stretch inside a tracking period without points for strictly longer
 * than twice the configured tracking interval (e.g. > 10 minutes for a 5-minute interval).
 */
export function detectTrailGaps(
  periods: TrackingPeriod[],
  pointFixTimesMs: number[],
  intervalMinutes: number,
): TrailGap[] {
  const gapThresholdMs = 2 * intervalMinutes * 60 * 1000;
  const gaps: TrailGap[] = [];

  for (const period of periods) {
    const times = pointFixTimesMs
      .filter(
        (t) =>
          t >= period.startedAtMs - TRAIL_CLOCK_SKEW_MS &&
          t <= period.endedAtMs + TRAIL_CLOCK_SKEW_MS,
      )
      .map((t) => Math.min(period.endedAtMs, Math.max(period.startedAtMs, t)))
      .sort((a, b) => a - b);

    if (times.length === 0) {
      if (period.endedAtMs - period.startedAtMs > gapThresholdMs) {
        gaps.push({
          startedAt: new Date(period.startedAtMs).toISOString(),
          endedAt: new Date(period.endedAtMs).toISOString(),
          durationMinutes: Math.round((period.endedAtMs - period.startedAtMs) / 60_000),
        });
      }
      continue;
    }

    if (times[0]! - period.startedAtMs > gapThresholdMs) {
      gaps.push({
        startedAt: new Date(period.startedAtMs).toISOString(),
        endedAt: new Date(times[0]!).toISOString(),
        durationMinutes: Math.round((times[0]! - period.startedAtMs) / 60_000),
      });
    }

    for (let i = 0; i < times.length - 1; i++) {
      const diff = times[i + 1]! - times[i]!;
      if (diff > gapThresholdMs) {
        gaps.push({
          startedAt: new Date(times[i]!).toISOString(),
          endedAt: new Date(times[i + 1]!).toISOString(),
          durationMinutes: Math.round(diff / 60_000),
        });
      }
    }

    const last = times[times.length - 1]!;
    if (period.endedAtMs - last > gapThresholdMs) {
      gaps.push({
        startedAt: new Date(last).toISOString(),
        endedAt: new Date(period.endedAtMs).toISOString(),
        durationMinutes: Math.round((period.endedAtMs - last) / 60_000),
      });
    }
  }

  return gaps;
}
