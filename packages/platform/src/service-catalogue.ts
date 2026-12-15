import type { GetHomeApiResponse } from "@rd/api-client";
import type { ServiceIconName } from "./index";

type ServiceCode = GetHomeApiResponse["tiles"][number]["code"];

export const serviceLabels = {
  recharge: "Recharge",
  bbps: "Bill payments",
  bc: "Money transfer",
  settlement: "Settlement",
  aeps: "AePS",
  upi: "UPI cash withdrawal",
  pg: "Card payments",
  insurance: "Insurance & LIC",
  cms: "Cash collection",
  network: "Network transfers",
} satisfies Record<ServiceCode, string>;

export const serviceIcons = {
  recharge: "smartphone",
  bbps: "receipt",
  bc: "transfer",
  settlement: "settlement",
  aeps: "fingerprint",
  upi: "qr",
  pg: "card",
  insurance: "shield",
  cms: "payments",
  network: "hub",
  credit: "wallet",
} satisfies Record<ServiceCode | "credit", ServiceIconName>;

const titles = new Map(
  Object.entries(serviceLabels).map(([code, label]) => [`services.${code}`, label]),
);

export function serviceLabel(code: string, titleKey = `services.${code}`) {
  return titles.get(titleKey) ?? titles.get(`services.${code}`) ?? code;
}
