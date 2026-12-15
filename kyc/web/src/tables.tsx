import { useState } from "react";
import { StatusBadge, formatDateTime } from "@rd/ui";
import type { CaseStatus } from "./api";
import { statuses } from "./messages";

const tones = {
  PENDING: "pending",
  ASSIGNED: "info",
  APPROVED: "success",
  REJECTED: "failed",
} as const;

export function CaseBadge({ status }: { status: CaseStatus }) {
  return <StatusBadge status={tones[status]} label={statuses[status]} />;
}

export const dateTime = formatDateTime;

export function caseAge(date: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(date)) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

export function useCursor() {
  const [pages, setPages] = useState<string[]>([]);
  return {
    current: pages.at(-1),
    number: pages.length + 1,
    previous: () => setPages(pages.slice(0, -1)),
    next: (cursor: string) => setPages([...pages, cursor]),
    reset: () => setPages([]),
  };
}
