import type { CaptureError, CaptureOptions } from "./rd-service";
import type { BiometricCapture } from "./useBiometricCapture";

const errorText: Record<CaptureError["code"], string> = {
  DEVICE_NOT_FOUND: "Connect your biometric device and start its RD service.",
  RD_NOT_READY: "The RD service is busy or unavailable. Check the device and try again.",
  CAPTURE_TIMEOUT: "Capture timed out. Try again when you are ready.",
  CAPTURE_FAILED: "Capture failed. Check the device and try again.",
  POOR_QUALITY: "Capture quality is too low. Reposition and try again.",
};

const panelStyles = `
  .rd-biometric-panel {
    --rd-biometric-primary: var(--rd-primary, color-mix(in srgb, var(--rd-primary-dark, Highlight) 84%, var(--rd-primary-tint, Highlight)));
    --rd-biometric-contrast: var(--rd-text-inverse, HighlightText);
    --rd-biometric-border: var(--rd-border, color-mix(in srgb, currentColor 18%, transparent));
    --rd-biometric-outline: var(--rd-control-border, color-mix(in srgb, currentColor 65%, transparent));
    --rd-biometric-disabled: var(--rd-neutral-900-a125, rgb(0 0 0 / 12%));
    --rd-biometric-disabled-text: color-mix(in srgb, currentColor 38%, transparent);
    --rd-biometric-error: var(--rd-danger, MarkText);
    --rd-biometric-error-bg: var(--rd-danger-wash, color-mix(in srgb, var(--rd-biometric-error) 10%, transparent));
    display: grid;
    padding: var(--rd-space-4, 16px);
    border: 1px solid var(--rd-biometric-border);
    border-radius: var(--rd-radius-lg, 12px);
  }

  :root[data-rd-dark] .rd-biometric-panel,
  :root[data-rd-theme="dark"] .rd-biometric-panel {
    --rd-biometric-primary: var(--rd-primary-dark-mode, color-mix(in srgb, var(--rd-primary-tint, Highlight) 30%, white));
    --rd-biometric-contrast: var(--rd-canvas-dark, Canvas);
    --rd-biometric-border: var(--rd-line-dark, color-mix(in srgb, currentColor 18%, transparent));
    --rd-biometric-outline: var(--rd-control-border-dark, color-mix(in srgb, currentColor 65%, transparent));
    --rd-biometric-disabled: rgb(255 255 255 / 12%);
    --rd-biometric-disabled-text: color-mix(in srgb, currentColor 50%, transparent);
    --rd-biometric-error: var(--rd-danger-dark-mode, CanvasText);
  }

  .rd-biometric-panel > strong,
  .rd-biometric-panel > [role="status"]:not(:empty),
  .rd-biometric-panel > [role="alert"] {
    margin-block-end: var(--rd-space-3, 12px);
  }

  .rd-biometric-panel > [role="alert"] {
    padding: var(--rd-space-2, 8px) var(--rd-space-4, 16px);
    border-radius: var(--rd-radius-md, 8px);
    background: var(--rd-biometric-error-bg);
  }

  .rd-biometric-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--rd-space-3, 12px);
  }

  .rd-biometric-actions > :is(button, a) {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: var(--rd-space-1-5, 6px) var(--rd-space-4, 16px);
    border: 1px solid transparent;
    border-radius: var(--rd-radius-md, 8px);
    font: inherit;
    font-size: var(--rd-font-size-sm, 0.875rem);
    font-weight: var(--rd-font-weight-bold, 700);
    line-height: var(--rd-leading-relaxed, 1.75);
    text-align: center;
    text-decoration: none;
    cursor: pointer;
  }

  .rd-biometric-actions > button {
    background: var(--rd-biometric-primary);
    color: var(--rd-biometric-contrast);
  }

  .rd-biometric-actions > a {
    border-color: var(--rd-biometric-outline);
    color: var(--rd-fx-brand-text, var(--rd-biometric-primary));
  }

  .rd-biometric-actions > button:enabled:hover {
    background: color-mix(in srgb, var(--rd-biometric-primary) 88%, CanvasText);
  }

  .rd-biometric-actions > a:hover {
    background: var(--rd-primary-tint, color-mix(in srgb, var(--rd-biometric-primary) 8%, transparent));
  }

  .rd-biometric-actions > :is(button, a):focus-visible {
    outline: 3px solid var(--rd-biometric-primary);
    outline-offset: 2px;
  }

  .rd-biometric-actions > button:disabled {
    background: var(--rd-biometric-disabled);
    color: var(--rd-biometric-disabled-text);
    cursor: default;
  }
`;

export type BiometricCapturePanelProps = {
  biometric: BiometricCapture;
  options: CaptureOptions;
  installHref: string;
};

export function BiometricCapturePanel({
  biometric,
  options,
  installHref,
}: BiometricCapturePanelProps) {
  const { status, device, qScore, error } = biometric;
  const busy = status === "detecting" || status === "capturing";
  const prompt =
    device?.id === "mantra-iris" ? "Look into the iris scanner." : "Place finger on the scanner.";
  let statusText = "Stage: Detect scanner.";
  if (status === "detecting") statusText = "Stage: Detecting scanner…";
  if (status === "ready") statusText = `Stage: Ready to capture. ${prompt}`;
  if (status === "capturing") statusText = `Stage: Capturing. ${prompt}`;
  if (status === "error")
    statusText = device
      ? "Stage: Capture needs attention."
      : "Stage: Scanner detection needs attention.";
  if (status === "captured") {
    statusText =
      qScore == null ? "Biometric captured." : `Biometric captured. Quality ${qScore}/100.`;
  }

  return (
    <section aria-label="Biometric capture" className="rd-biometric-panel">
      <style>{panelStyles}</style>
      {device && <strong>{device.name}</strong>}
      <div role="status">{statusText}</div>
      {error && (
        <div role="alert">
          {errorText[error.code]}
          {(error.code === "DEVICE_NOT_FOUND" || error.code === "RD_NOT_READY") && (
            <>
              {" "}
              <a href={installHref}>RD service installation help</a>
            </>
          )}
          {error.code === "POOR_QUALITY" && ` Quality ${error.qScore}/100.`}
        </div>
      )}
      <div className="rd-biometric-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => void (device ? biometric.capture(options) : biometric.detect())}
        >
          {error
            ? device
              ? "Capture again"
              : "Detect scanner again"
            : device
              ? status === "captured"
                ? "Capture again"
                : "Capture"
              : "Detect device"}
        </button>
        {!error && <a href={installHref}>How to install the RD service</a>}
      </div>
    </section>
  );
}
