import fintech from "../fintech.json";

export { fintech };

export type FintechToken = `fx-${keyof typeof fintech.shared | keyof typeof fintech.light}`;

/** Custom-property declarations for hosts that mount the theme without portal.css. */
export function fintechCssVariables(mode: "light" | "dark") {
  return Object.fromEntries(
    Object.entries({ ...fintech.shared, ...fintech[mode] }).map(([key, value]) => [
      `--rd-fx-${key}`,
      value,
    ]),
  );
}
