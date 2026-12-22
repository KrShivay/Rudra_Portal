import fintech from "../fintech.json";

export { fintech };

export type FintechToken = `fx-${keyof typeof fintech.shared | keyof typeof fintech.light}`;

const fxColorAliases: Record<string, string> = {
  background: "var(--rd-p-background)",
  surface: "var(--rd-p-surface)",
  "surface-raised": "var(--rd-p-surface-subtle)",
  border: "var(--rd-p-border)",
  "border-strong": "var(--rd-p-border-strong)",
  muted: "var(--rd-p-text-secondary)",
  foreground: "var(--rd-p-text-primary)",
  primary: "var(--rd-p-primary)",
  "primary-foreground": "var(--rd-p-on-primary)",
  "chart-1": "var(--rd-p-primary)",
  "chart-2": "var(--rd-p-accent)",
  "chart-3": "color-mix(in srgb, var(--rd-p-accent) 65%, var(--rd-p-surface))",
  "chart-4": "color-mix(in srgb, var(--rd-p-accent) 35%, var(--rd-p-surface))",
  "chart-5": "var(--rd-p-border-strong)",
  "status-success-fg": "var(--rd-p-success)",
  "status-success-bg": "var(--rd-p-success-bg)",
  "status-success-border": "color-mix(in srgb, var(--rd-p-success) 32%, var(--rd-p-surface))",
  "status-pending-fg": "var(--rd-p-warning)",
  "status-pending-bg": "var(--rd-p-warning-bg)",
  "status-pending-border": "color-mix(in srgb, var(--rd-p-warning) 32%, var(--rd-p-surface))",
  "status-failed-fg": "var(--rd-p-error)",
  "status-failed-bg": "var(--rd-p-error-bg)",
  "status-failed-border": "color-mix(in srgb, var(--rd-p-error) 32%, var(--rd-p-surface))",
  "status-reversed-fg": "var(--rd-p-secondary)",
  "status-reversed-bg": "var(--rd-p-surface-subtle)",
  "status-reversed-border": "var(--rd-p-border-strong)",
  "status-info-fg": "var(--rd-p-info)",
  "status-info-bg": "var(--rd-p-info-bg)",
  "status-info-border": "color-mix(in srgb, var(--rd-p-info) 32%, var(--rd-p-surface))",
  "status-neutral-fg": "var(--rd-p-text-secondary)",
  "status-neutral-bg": "var(--rd-p-surface-subtle)",
  "status-neutral-border": "var(--rd-p-border)",
  "text-tertiary": "var(--rd-p-text-muted)",
  "brand-hover": "var(--rd-p-primary-hover)",
  "brand-soft": "var(--rd-p-primary-subtle)",
  "brand-text": "var(--rd-p-primary)",
  band: "var(--rd-p-navigation)",
  "band-border": "var(--rd-p-navigation)",
  track: "var(--rd-p-surface-subtle)",
  "track-2": "var(--rd-p-border)",
  scrim: "var(--rd-p-overlay)",
  "control-border": "var(--rd-p-border-strong)",
};

/** Custom-property declarations for hosts that mount the theme without portal.css. */
export function fintechCssVariables(mode: "light" | "dark") {
  const ring =
    mode === "dark"
      ? "0 0 0 4px color-mix(in srgb, var(--rd-p-focus-ring) 30%, transparent)"
      : "0 0 0 4px color-mix(in srgb, var(--rd-p-focus-ring) 18%, transparent)";
  return Object.fromEntries(
    Object.entries({ ...fintech.shared, ...fintech[mode], ...fxColorAliases, ring }).map(
      ([key, value]) => [`--rd-fx-${key}`, value],
    ),
  );
}
