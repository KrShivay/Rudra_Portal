import type { GetUpiCollectionApiResponse, GetUpiLimitsApiResponse } from "@rd/api-client";
import type { StatusBadgeProps } from "@rd/ui";
import { formColumnSx, formatInr } from "@rd/ui";

export type Collection = GetUpiCollectionApiResponse;
export type Limits = GetUpiLimitsApiResponse;
export type Status = Collection["status"];

export const amountLabel = (paise: number) => formatInr(paise / 100);
export const maskMobile = (mobile: string) => `XXXXXX${mobile.slice(-4)}`;

export const statuses = {
  pending: { label: "Waiting for payment", badge: "pending" },
  success: { label: "Paid", badge: "success" },
  failed: { label: "Failed", badge: "failed" },
  expired: { label: "QR expired", badge: "neutral" },
  cancelled: { label: "Cancelled", badge: "neutral" },
  late_refunded: { label: "Paid late, refunded", badge: "info" },
  late_credited: { label: "Paid late, credited", badge: "info" },
} as const satisfies Record<Status, { label: string; badge: StatusBadgeProps["status"] }>;

// Monitor pending and expired collections through the late-payment window.
export function pollInterval(collection: Collection | undefined, now = Date.now()) {
  if (!collection || now >= Date.parse(collection.expiresAt) + 60_000) return 0;
  if (collection.status === "pending") return 3000;
  if (collection.status === "expired") return 5000;
  return 0;
}

export const newest = (...items: (Collection | undefined)[]) =>
  items
    .filter((item): item is Collection => Boolean(item))
    .reduce<Collection | undefined>(
      (best, item) =>
        !best || Date.parse(item.updatedAt) >= Date.parse(best.updatedAt) ? item : best,
      undefined,
    );

export function parseRupees(input: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(input)) return undefined;
  const [whole, fraction = ""] = input.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : undefined;
}

export const validMobile = (mobile: string) => /^[6-9]\d{9}$/.test(mobile);

export const formColumns = formColumnSx;
