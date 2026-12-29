const IST_TIMEZONE = "Asia/Kolkata";

const istDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const istTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const istDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const istDateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

export function todayIst(nowMs: number = Date.now()): string {
  const parts = istDateKeyFormatter.formatToParts(new Date(nowMs));
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

export function isValidDateString(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function formatIstTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return istTimeFormatter.format(new Date(ms));
}

export function formatIstDate(value: string): string {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Date.parse(`${value}T00:00:00+05:30`)
    : Date.parse(value);
  if (Number.isNaN(ms)) return value;
  return istDateFormatter.format(new Date(ms));
}

export function formatIstDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return istDateTimeFormatter.format(new Date(ms));
}

/** Converts an `<input type="datetime-local">` value treated as IST to an ISO UTC string. */
export function istLocalInputToIso(value: string): string | null {
  if (!value) return null;
  const normalized = value.length === 16 ? `${value}:00` : value;
  const ms = Date.parse(`${normalized}+05:30`);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

export interface TrailPointItem {
  id: string;
  deviceId: string;
  seq: number;
  lat: number;
  lon: number;
  accuracyM: number;
  fixTime: string;
  provider: string;
  isMock: boolean;
  address: string | null;
}

export interface TrailGapItem {
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
}

export type TrailTimelineEntry =
  | { kind: "point"; key: string; sortMs: number; point: TrailPointItem }
  | { kind: "gap"; key: string; sortMs: number; gap: TrailGapItem };

/**
 * Merges trail points and detected gaps into a single time-ordered list so gaps appear
 * in place between the points surrounding them. When paginated, pass `hasMore = true` so
 * gaps that belong on later pages are held back until their surrounding points are loaded.
 */
export function buildTrailTimeline(
  points: TrailPointItem[],
  gaps: TrailGapItem[],
  hasMore = false,
): TrailTimelineEntry[] {
  const entries: TrailTimelineEntry[] = [];
  let maxPointMs = -Infinity;

  for (const point of points) {
    const sortMs = Date.parse(point.fixTime);
    if (!Number.isNaN(sortMs) && sortMs > maxPointMs) maxPointMs = sortMs;
    entries.push({
      kind: "point",
      key: `p-${point.id}`,
      sortMs: Number.isNaN(sortMs) ? 0 : sortMs,
      point,
    });
  }

  for (let i = 0; i < gaps.length; i++) {
    const gap = gaps[i];
    const startMs = Date.parse(gap.startedAt);
    const sortMs = Number.isNaN(startMs) ? 0 : startMs;
    if (hasMore && points.length > 0 && sortMs > maxPointMs) continue;
    entries.push({ kind: "gap", key: `g-${gap.startedAt}-${gap.endedAt}-${i}`, sortMs, gap });
  }

  entries.sort((a, b) => {
    if (a.sortMs !== b.sortMs) return a.sortMs - b.sortMs;
    // A point at the exact gap start should precede the gap that starts after it.
    if (a.kind !== b.kind) return a.kind === "point" ? -1 : 1;
    return 0;
  });

  return entries;
}
