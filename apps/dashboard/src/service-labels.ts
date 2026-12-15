export { serviceLabel, serviceLabels as services } from "@rd/platform";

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
