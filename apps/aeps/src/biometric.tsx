import { BiometricCapturePanel, type useBiometricCapture } from "@rd/platform";
import { Alert, Button } from "@rd/ui";
import type { BiometricProof } from "./api";

const captureOptions = { fType: 2, fCount: 1, env: "P", timeoutMs: 15_000 } as const;
const rdServiceGuide =
  "https://www.uidai.gov.in/en/ecosystem/authentication-devices-documents/biometric-devices.html";

export function biometricProof(
  biometric: ReturnType<typeof useBiometricCapture>,
): BiometricProof | undefined {
  if (
    biometric.status !== "captured" ||
    !biometric.pidData ||
    !biometric.device ||
    biometric.device.id === "mantra-iris"
  )
    return undefined;
  const { dpId, rdsId, mi, dc } = biometric.device as Partial<BiometricProof["deviceInfo"]>;
  if (!dpId || !rdsId || !mi || !dc) return undefined;
  const deviceId: string = biometric.device.id;
  const profile = deviceId === "mantra-l1" || deviceId === "startek-l1" ? deviceId : undefined;
  return {
    pidData: biometric.pidData,
    deviceInfo: { dpId, rdsId, mi, dc, ...(profile && { profile }) },
  };
}

export function FingerprintCapture({
  biometric,
  testId,
}: {
  testId: string;
  biometric: ReturnType<typeof useBiometricCapture>;
}) {
  if (biometric.device?.id === "mantra-iris") {
    return (
      <Alert
        severity="warning"
        data-testid="aeps-fingerprint-unsupported"
        action={
          <Button testId="aeps-fingerprint-reset" onClick={biometric.reset}>
            Reset
          </Button>
        }
      >
        AePS requires a fingerprint scanner. Disconnect the iris scanner and detect your fingerprint
        device.
      </Alert>
    );
  }
  return (
    <BiometricCapturePanel
      testId={testId}
      biometric={biometric}
      options={captureOptions}
      installHref={rdServiceGuide}
    />
  );
}
