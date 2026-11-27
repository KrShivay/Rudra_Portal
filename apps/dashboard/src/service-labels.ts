import type { GetHomeApiResponse } from "@rd/api-client";

export const services = {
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
} satisfies Record<GetHomeApiResponse["tiles"][number]["code"], string>;

const titles = new Map(
  Object.entries(services).map(([code, label]) => [`services.${code}`, label]),
);

export function serviceLabel(code: string, titleKey = `services.${code}`) {
  return titles.get(titleKey) ?? titles.get(`services.${code}`) ?? code;
}

const shortLabels: Record<string, string> = {
  bc: "Transfer",
  bbps: "Bills",
  pg: "Card pay",
  upi: "UPI cash",
  insurance: "LIC",
  cms: "Collect",
  network: "Network",
  credit: "Add money",
};

export function shortServiceLabel(code: string, fullLabel: string) {
  return shortLabels[code] ?? fullLabel;
}
