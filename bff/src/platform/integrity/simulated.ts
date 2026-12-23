import { createHmac, timingSafeEqual } from "node:crypto";
import type { IntegrityVerdict } from "./types.js";
import { IntegrityTokenInvalidError, type IntegrityVerifier } from "./verifier.js";

export function signSimulatedIntegrityToken(
  payload: Partial<IntegrityVerdict> & { requestHash: string },
  simKey: string,
): string {
  const full: IntegrityVerdict = {
    requestHash: payload.requestHash,
    timestampMs: payload.timestampMs ?? Date.now(),
    packageName: payload.packageName ?? "com.application.rdagent",
    appRecognition: payload.appRecognition ?? "PLAY_RECOGNIZED",
    certDigests: payload.certDigests ?? ["dev-cert-digest"],
    versionCode: payload.versionCode ?? "1",
    deviceLabels: payload.deviceLabels ?? ["MEETS_DEVICE_INTEGRITY"],
    licensing: payload.licensing ?? "LICENSED",
    deviceActivityLevel: payload.deviceActivityLevel,
    appAccessRisk: payload.appAccessRisk,
    playProtect: payload.playProtect,
    testing: payload.testing ?? false,
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = createHmac("sha256", simKey).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export class SimulatedIntegrityVerifier implements IntegrityVerifier {
  readonly mode = "simulated" as const;

  constructor(private readonly simKey: string) {}

  async verify(input: { token: string }): Promise<IntegrityVerdict> {
    const parts = input.token.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new IntegrityTokenInvalidError();
    }
    const [body, sig] = parts;
    const expected = createHmac("sha256", this.simKey).update(body).digest("base64url");
    const left = Buffer.from(sig, "utf8");
    const right = Buffer.from(expected, "utf8");
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new IntegrityTokenInvalidError();
    }
    try {
      return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as IntegrityVerdict;
    } catch {
      throw new IntegrityTokenInvalidError();
    }
  }
}
