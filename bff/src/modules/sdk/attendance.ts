const EARTH_RADIUS_M = 6_371_000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function istDateString(nowMs: number): string {
  return new Date(nowMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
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
