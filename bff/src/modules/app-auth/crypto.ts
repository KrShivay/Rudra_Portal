import {
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify,
} from "node:crypto";
import { ApplicationError, type ErrorExtras } from "../../platform/errors.js";

export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const opaque = () => randomBytes(32).toString("base64url");

export const sessionExpired = (reason: string, session?: ErrorExtras["session"]) =>
  new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", { reason, session });
export const proofInvalid = (reason: string, session: ErrorExtras["session"]) =>
  new ApplicationError(401, "APP_DEVICE_PROOF_INVALID", "APP_DEVICE_PROOF_INVALID", {
    reason,
    session,
  });

function decodeBase64(value: string) {
  const buffer = Buffer.from(value, "base64");
  if (buffer.toString("base64") !== value) throw new Error("Invalid base64");
  return buffer;
}

function publicKey(value: string) {
  const spec = { key: decodeBase64(value), format: "der", type: "spki" } as const;
  const key = createPublicKey(spec);
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1")
    throw new Error("Invalid curve");
  // Normalize the curve point so an alternate SPKI encoding cannot register the same key twice.
  return createPublicKey({ key: key.export({ format: "jwk" }), format: "jwk" })
    .export({ format: "der", type: "spki" })
    .toString("base64");
}

export function requirePublicKey(value: string) {
  try {
    return publicKey(value);
  } catch {
    throw new ApplicationError(422, "APP_KEY_INVALID", "APP_KEY_INVALID", {
      reason: "APP_AUTH_PUBLIC_KEY_INVALID",
    });
  }
}

export function verifyDevice(key: string, data: string, signature: string) {
  try {
    return verify(
      "sha256",
      Buffer.from(data),
      { key: decodeBase64(key), format: "der", type: "spki" },
      decodeBase64(signature),
    );
  } catch {
    return false;
  }
}

export function verifyWebhook(secret: string, body: Buffer, signature: string | undefined) {
  if (!secret || !signature || !/^[\da-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
