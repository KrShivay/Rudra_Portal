import type { IntegrityVerdict } from "./types.js";
import type { IntegrityVerifier } from "./verifier.js";

export class OffIntegrityVerifier implements IntegrityVerifier {
  readonly mode = "off" as const;

  async verify(): Promise<IntegrityVerdict> {
    throw new Error("OffIntegrityVerifier should not be called");
  }
}
