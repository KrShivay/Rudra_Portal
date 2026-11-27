export function hashPassword(password: string): Promise<string>;
export function verifyPassword(encoded: string, password: string): Promise<boolean>;
export const dummyPasswordHash: Promise<string>;
export function createTemporaryCredential(ttlHours: number): Promise<{
  temporaryPassword: string;
  passwordHash: string;
  temporaryExpiresAt: Date;
}>;
