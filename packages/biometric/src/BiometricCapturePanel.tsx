import type { CaptureError, CaptureOptions } from "./rd-service";
import type { BiometricCapture } from "./useBiometricCapture";

export type BiometricPanelMessages = {
  connectDevice: string;
  rdNotReady: string;
  captureTimeout: string;
  captureFailed: string;
  poorQuality: string;
  irisPrompt: string;
  fingerPrompt: string;
  detectStage: string;
  detectingStage: string;
  captureAttention: string;
  detectAttention: string;
  biometricCapture: string;
  installationHelp: string;
  captureAgain: string;
  detectAgain: string;
  capture: string;
  detectDevice: string;
  howToInstall: string;
  captured: string;
  quality: (qScore: number) => string;
  readyToCapture: (prompt: string) => string;
  capturing: (prompt: string) => string;
};

export const defaultBiometricMessages: BiometricPanelMessages = {
  connectDevice: "Connect your biometric device and start its RD service.",
  rdNotReady: "The RD service is busy or unavailable. Check the device and try again.",
  captureTimeout: "Capture timed out. Try again when you are ready.",
  captureFailed: "Capture failed. Check the device and try again.",
  poorQuality: "Capture quality is too low. Reposition and try again.",
  irisPrompt: "Look into the iris scanner.",
  fingerPrompt: "Place finger on the scanner.",
  detectStage: "Stage: Detect scanner.",
  detectingStage: "Stage: Detecting scanner…",
  captureAttention: "Stage: Capture needs attention.",
  detectAttention: "Stage: Scanner detection needs attention.",
  biometricCapture: "Biometric capture",
  installationHelp: "RD service installation help",
  captureAgain: "Capture again",
  detectAgain: "Detect scanner again",
  capture: "Capture",
  detectDevice: "Detect device",
  howToInstall: "How to install the RD service",
  captured: "Biometric captured.",
  quality: (qScore: number) => `Quality ${qScore}/100.`,
  readyToCapture: (prompt: string) => `Stage: Ready to capture. ${prompt}`,
  capturing: (prompt: string) => `Stage: Capturing. ${prompt}`,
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
  testId?: string;
  messages?: Partial<BiometricPanelMessages>;
};

export function BiometricCapturePanel({
  biometric,
  options,
  installHref,
  testId,
  messages,
}: BiometricCapturePanelProps) {
  const msg = { ...defaultBiometricMessages, ...messages };
  const errorText: Record<CaptureError["code"], string> = {
    DEVICE_NOT_FOUND: msg.connectDevice,
    RD_NOT_READY: msg.rdNotReady,
    CAPTURE_TIMEOUT: msg.captureTimeout,
    CAPTURE_FAILED: msg.captureFailed,
    POOR_QUALITY: msg.poorQuality,
  };
  const { status, device, qScore, error } = biometric;
  const busy = status === "detecting" || status === "capturing";
  const prompt = device?.id === "mantra-iris" ? msg.irisPrompt : msg.fingerPrompt;
  let statusText = msg.detectStage;
  if (status === "detecting") statusText = msg.detectingStage;
  if (status === "ready") statusText = msg.readyToCapture(prompt);
  if (status === "capturing") statusText = msg.capturing(prompt);
  if (status === "error") statusText = device ? msg.captureAttention : msg.detectAttention;
  if (status === "captured") {
    statusText = qScore == null ? msg.captured : `${msg.captured} ${msg.quality(qScore)}`;
  }

  return (
    <section aria-label={msg.biometricCapture} className="rd-biometric-panel" data-testid={testId}>
      <style>{panelStyles}</style>
      {device && <strong>{device.name}</strong>}
      <div role="status" data-testid={testId && `${testId}-status`}>
        {statusText}
      </div>
      {error && (
        <div role="alert" data-testid={testId && `${testId}-error`}>
          {errorText[error.code]}
          {(error.code === "DEVICE_NOT_FOUND" || error.code === "RD_NOT_READY") && (
            <>
              {" "}
              <a href={installHref} data-testid={testId && `${testId}-install`}>
                {msg.installationHelp}
              </a>
            </>
          )}
          {error.code === "POOR_QUALITY" && ` ${msg.quality(error.qScore)}`}
        </div>
      )}
      <div className="rd-biometric-actions">
        <button
          type="button"
          data-testid={testId && `${testId}-${device ? "capture" : "detect"}`}
          disabled={busy}
          onClick={() => void (device ? biometric.capture(options) : biometric.detect())}
        >
          {error
            ? device
              ? msg.captureAgain
              : msg.detectAgain
            : device
              ? status === "captured"
                ? msg.captureAgain
                : msg.capture
              : msg.detectDevice}
        </button>
        {!error && (
          <a href={installHref} data-testid={testId && `${testId}-install`}>
            {msg.howToInstall}
          </a>
        )}
      </div>
    </section>
  );
}
