const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

/** Format an ISO timestamp in IST (`11 Dec 2026, 11:04 am IST`). */
export function formatDateTime(iso: string): string {
  return `${dateTimeFormatter.format(new Date(iso))} IST`;
}

/** Format an ISO timestamp as a date in IST (`11 Dec 2026`). */
export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

/** Alias for `formatDateTime`. */
export const formatIst = formatDateTime;
