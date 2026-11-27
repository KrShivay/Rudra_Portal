import { randomBytes } from "node:crypto";
import { Algorithm, hash, verify } from "@node-rs/argon2";

/** @param {string} password */
export const hashPassword = (password) =>
  hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
/**
 * @param {string} encoded
 * @param {string} password
 */
export const verifyPassword = (encoded, password) => verify(encoded, password);

// One dummy hash per process, with identical work parameters to real credentials.
export const dummyPasswordHash = hashPassword("fictional-non-account-password");

/** @param {number} ttlHours */
export async function createTemporaryCredential(ttlHours) {
  const temporaryPassword = randomBytes(24).toString("base64url");
  const passwordHash = await hashPassword(temporaryPassword);
  const temporaryExpiresAt = new Date(Date.now() + ttlHours * 3_600_000);
  return { temporaryPassword, passwordHash, temporaryExpiresAt };
}
