import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { Config } from "./config.js";

export function createKeyring(config: Config) {
  const peppers: Record<string, string> = {};
  const dataKeys: Record<string, string> = {};
  if (config.SESSION_PEPPER) peppers["1"] = config.SESSION_PEPPER;
  if (config.DATA_KEY_V1) dataKeys["1"] = config.DATA_KEY_V1;
  if (config.SESSION_PEPPER_V2) peppers["2"] = config.SESSION_PEPPER_V2;
  if (config.DATA_KEY_V2) dataKeys["2"] = config.DATA_KEY_V2;
  const sessionHash = (id: string, version: string) =>
    createHash("sha256").update(id).update(peppers[version]!).digest("hex");
  // Lookup-hash key is domain-separated from the AES data key.
  const referenceKey = (version: string) =>
    Buffer.from(
      hkdfSync("sha256", dataKeys[version]!, Buffer.alloc(0), "rd-report-reference-v1", 32),
    );
  const referenceHash = (agentId: string, reference: string, version: string) =>
    createHmac("sha256", referenceKey(version))
      .update(
        JSON.stringify(["report-verification-reference", agentId, reference.trim().toLowerCase()]),
      )
      .digest("hex");
  return {
    reportReferenceHash(agentId: string, reference: string) {
      return referenceHash(agentId, reference, config.DATA_KEY_CURRENT_VERSION);
    },
    reportReferenceHashes(agentId: string, reference: string) {
      return Object.keys(dataKeys).map((version) => referenceHash(agentId, reference, version));
    },
    sessionKeys(id: string) {
      const current = config.SESSION_PEPPER_CURRENT_VERSION;
      return [current, ...Object.keys(peppers).filter((v) => v !== current)].map(
        (version) => `sess:${version}:${sessionHash(id, version)}`,
      );
    },
    encrypt(plaintext: string) {
      const version = config.DATA_KEY_CURRENT_VERSION;
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", Buffer.from(dataKeys[version]!, "hex"), iv);
      cipher.setAAD(Buffer.from(version));
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return {
        version,
        value: Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64"),
      };
    },
    decrypt(version: string, value: string) {
      if (!dataKeys[version]) throw new Error("Unknown data key version");
      const bytes = Buffer.from(value, "base64");
      const cipher = createDecipheriv(
        "aes-256-gcm",
        Buffer.from(dataKeys[version], "hex"),
        bytes.subarray(0, 12),
      );
      cipher.setAAD(Buffer.from(version));
      cipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
    },
  };
}
