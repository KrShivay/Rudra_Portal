import type { Language } from "@rd/ui";
import { platformMessages } from "./i18n";
import type { GetHomeApiResponse } from "@rd/api-client";
import type { ServiceIconName } from "./index";

type ServiceCode = GetHomeApiResponse["tiles"][number]["code"];

export const serviceLabelsFor = (language: Language) => {
  const msg = platformMessages.get(language);
  return {
    recharge: msg.recharge,
    bbps: msg.billPayments,
    bc: msg.moneyTransfer,
    settlement: msg.settlement,
    aeps: msg.aeps,
    upi: msg.upiWithdrawal,
    pg: msg.cardPayments,
    insurance: msg.insurance,
    cms: msg.cashCollection,
    network: msg.networkTransfers,
  } satisfies Record<ServiceCode, string>;
};

export const serviceLabels = serviceLabelsFor("en");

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

export function serviceLabel(
  code: string,
  titleKey = `services.${code}`,
  language: Language = "en",
) {
  const titles = new Map(
    Object.entries(serviceLabelsFor(language)).map(([key, label]) => [`services.${key}`, label]),
  );
  return titles.get(titleKey) ?? titles.get(`services.${code}`) ?? code;
}
