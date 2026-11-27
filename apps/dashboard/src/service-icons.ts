import type { ServiceIconName } from "@rd/platform";
import type { services } from "./service-labels";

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
} satisfies Record<keyof typeof services | "credit", ServiceIconName>;
