export const kycCaptureOptions = { fType: 2, fCount: 1, env: "P", timeoutMs: 15_000 } as const;

export const rdServiceGuide =
  "https://www.uidai.gov.in/en/ecosystem/authentication-devices-documents/biometric-devices.html";

export function kycDeviceInfo(device: unknown) {
  const source = (device ?? {}) as Record<string, unknown>;
  const read = (key: string) => (typeof source[key] === "string" ? (source[key] as string) : "");
  const info = { dpId: read("dpId"), rdsId: read("rdsId"), mi: read("mi"), dc: read("dc") };
  return Object.values(info).every(Boolean) ? info : undefined;
}
