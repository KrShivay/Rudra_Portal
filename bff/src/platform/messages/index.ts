import { reasonCodes } from "../../core/contract/schemas.js";
import { messages, type MessageLanguage } from "./catalogue.js";

type MessageParams = Readonly<Record<string, number>>;
type FieldMessageKey = Extract<keyof typeof messages, `FIELD_${string}`>;
export type FieldMessage = FieldMessageKey | { key: FieldMessageKey; params: MessageParams };

export function selectMessageLanguage(header: string | undefined): MessageLanguage {
  for (const entry of header?.split(",") ?? []) {
    const language = entry.trim().toLowerCase().split(/[-;]/, 1)[0]?.trim();
    if (language === "hi" || language === "en") return language;
  }
  return "en";
}

export function userMessage(
  code: string,
  language: MessageLanguage,
  params?: Readonly<Record<string, number | string>>,
): string {
  const entry = Object.hasOwn(messages, code) ? messages[code as keyof typeof messages] : undefined;
  const template = (entry ?? messages.INTERNAL_ERROR)[language];
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params?.[name];
    return typeof value === "string" || (typeof value === "number" && Number.isFinite(value))
      ? String(value)
      : "";
  });
}

export function fieldMessage(message: FieldMessage, language: MessageLanguage): string {
  return typeof message === "string"
    ? userMessage(message, language)
    : userMessage(message.key, language, message.params);
}

const servicePrefixes = {
  recharge: "RECHARGE",
  bbps: "BBPS",
  bc: "DMT",
  aeps: "AEPS",
  settlement: "SETTLEMENT",
  credit: "CREDIT",
  upi: "UPI",
  pg: "PG",
  insurance: "INSURANCE",
  cms: "CMS",
  cms_deposition: "CMS_DEPOSITION",
  network: "NETWORK",
  network_reversal: "NETWORK_REVERSAL",
  device_booking: "DEVICE_BOOKING",
} as const;

const outcomeReasonKeys: ReadonlySet<string> = new Set(reasonCodes);

export function outcomeMessage(
  service: keyof typeof servicePrefixes,
  status: string,
  languageHeader: string | undefined,
  reasonCode?: string | null,
): string | undefined {
  const language = selectMessageLanguage(languageHeader);
  if (
    (status === "failed" || status === "reversed") &&
    reasonCode &&
    outcomeReasonKeys.has(reasonCode) &&
    Object.hasOwn(messages, reasonCode)
  ) {
    return userMessage(reasonCode, language);
  }
  const key = `${servicePrefixes[service]}_${status.toUpperCase()}`;
  // An unknown state gets no message rather than the generic error text.
  if (!Object.hasOwn(messages, key)) return undefined;
  return userMessage(key, language);
}
