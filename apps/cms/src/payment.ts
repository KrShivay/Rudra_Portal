import type { GetCmsPaymentApiResponse } from "@rd/api-client";
import { formatInr } from "@rd/ui";

export type Payment = GetCmsPaymentApiResponse;
export const money = (paise: number) => formatInr(paise / 100);
export const statusLabels = {
  pending: "Pending",
  success: "Successful",
  failed: "Failed",
} as const;
