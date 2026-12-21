import { useBiometricCapture } from "@rd/platform";
import { biometricProof, FingerprintCapture } from "./biometric";
import type { BiometricProof } from "./api";

export default function CustomerFingerprint({
  onCapture,
  testId,
}: {
  testId: string;
  onCapture: (proof: BiometricProof) => void;
}) {
  const biometric = useBiometricCapture();

  return (
    <FingerprintCapture
      testId={testId}
      biometric={{
        ...biometric,
        capture: async (options) => {
          const result = await biometric.capture(options);
          if (result?.ok) {
            const proof = biometricProof({
              ...biometric,
              status: "captured",
              device: result.device,
              pidData: result.pidData,
            });
            biometric.reset();
            if (proof) onCapture(proof);
          }
          return result;
        },
      }}
    />
  );
}
