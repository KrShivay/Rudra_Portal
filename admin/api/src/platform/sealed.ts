import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Config } from "./config.js";
import { ApplicationError } from "./errors.js";

export class SealedIntegrityError extends Error {}

// Same "<key version>.<base64 iv|tag|ciphertext>" envelope as the BFF `*_enc` columns.
export function createSealer(config: Config) {
  const keys: Record<string, string> = {};
  if (config.DATA_KEY_V1) keys["1"] = config.DATA_KEY_V1;
  if (config.DATA_KEY_V2) keys["2"] = config.DATA_KEY_V2;
  const key = (version: string) => {
    const value = keys[version];
    if (!value)
      throw new ApplicationError(503, "KEY_UNAVAILABLE", "Data key is not configured", undefined, {
        reason: "STAFF_SEALED_DATA_KEY_VERSION_UNCONFIGURED",
      });
    return Buffer.from(value, "hex");
  };
  return {
    seal(plaintext: string) {
      const version = config.DATA_KEY_CURRENT_VERSION;
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key(version), iv);
      cipher.setAAD(Buffer.from(version));
      const text = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return `${version}.${Buffer.concat([iv, cipher.getAuthTag(), text]).toString("base64")}`;
    },
    unseal(envelope: string) {
      const separator = envelope.indexOf(".");
      const version = envelope.slice(0, separator);
      const bytes = Buffer.from(envelope.slice(separator + 1), "base64");
      const dataKey = key(version);
      try {
        const cipher = createDecipheriv("aes-256-gcm", dataKey, bytes.subarray(0, 12));
        cipher.setAAD(Buffer.from(version));
        cipher.setAuthTag(bytes.subarray(12, 28));
        return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
      } catch (cause) {
        throw new SealedIntegrityError("Sealed data could not be read", { cause });
      }
    },
  };
}
export type Sealer = ReturnType<typeof createSealer>;
