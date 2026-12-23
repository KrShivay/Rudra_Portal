import type { IntegrityMode, IntegrityVerdict } from "./types.js";

export class IntegrityUnavailableError extends Error {
  constructor(public readonly reason: string) {
    super(`Integrity verification unavailable: ${reason}`);
    this.name = "IntegrityUnavailableError";
  }
}

export class IntegrityTokenInvalidError extends Error {
  constructor(message = "Invalid integrity token.") {
    super(message);
    this.name = "IntegrityTokenInvalidError";
  }
}

export interface IntegrityVerifier {
  readonly mode: IntegrityMode;
  verify(input: { token: string; expectedRequestHash: string }): Promise<IntegrityVerdict>;
}
