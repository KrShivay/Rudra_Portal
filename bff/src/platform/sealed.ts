import type { createKeyring } from "./keyring.js";

type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

export class SealedIntegrityError extends Error {}

// Text envelope "<key version>.<base64 ciphertext>" for `*_enc` columns.
export function seal(keyring: Keyring, plaintext: string) {
  const { version, value } = keyring.encrypt(plaintext);
  return `${version}.${value}`;
}

export function unseal(keyring: Keyring, envelope: string) {
  const separator = envelope.indexOf(".");
  try {
    return keyring.decrypt(envelope.slice(0, separator), envelope.slice(separator + 1));
  } catch (cause) {
    throw new SealedIntegrityError("Sealed data could not be read", { cause });
  }
}
