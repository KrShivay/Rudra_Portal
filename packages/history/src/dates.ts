import { useEffect, useState } from "react";

const istOffset = 330 * 60_000;
const dayMs = 86_400_000;

export type IstPeriod = "today" | "yesterday" | "last7" | "thisMonth";

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export function istTimestamp(timestamp: string) {
  return new Date(Date.parse(timestamp) + istOffset).toISOString().replace("Z", "+05:30");
}

export function istToday() {
  return isoDay(Date.now() + istOffset);
}

export function istRange(period: IstPeriod): { from: string; to: string } {
  const time = Date.now() + istOffset;
  const today = isoDay(time);

  switch (period) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const yesterday = isoDay(time - dayMs);
      return { from: yesterday, to: yesterday };
    }
    case "last7":
      return { from: isoDay(time - 6 * dayMs), to: today };
    case "thisMonth":
      return { from: today.slice(0, 8) + "01", to: today };
  }
}

export function useIstToday() {
  const [today, setToday] = useState(istToday);

  useEffect(() => {
    const nextMidnight = Date.parse(today + "T00:00:00+05:30") + dayMs;
    const timer = setTimeout(() => setToday(istToday()), Math.max(0, nextMidnight - Date.now()));
    return () => clearTimeout(timer);
  }, [today]);

  return today;
}
