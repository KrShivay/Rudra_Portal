import type { GetLicPaymentApiResponse } from "@rd/api-client";
import { formatInr, statusLabel } from "@rd/ui";

export type Payment = GetLicPaymentApiResponse;
export const money = (paise: number) => formatInr(paise / 100);
export const statusLabels = {
  pending: statusLabel("pending"),
  success: statusLabel("success"),
  failed: statusLabel("failed"),
} as const;
