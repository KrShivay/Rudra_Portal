import { randomInt, randomUUID, timingSafeEqual, createHash } from "node:crypto";
import type { Redis } from "ioredis";

export interface CaptchaProvider {
  issue(): Promise<{ id: string; challenge: string; expiresIn: number }>;
  consume(id: string, answer: string): Promise<boolean>;
}
const digest = (answer: string) => createHash("sha256").update(answer).digest();
export function createCaptchaProvider(redis: Redis, ttlSeconds: number): CaptchaProvider {
  return {
    async issue() {
      const left = randomInt(1, 50),
        right = randomInt(1, 50),
        id = randomUUID();
      await redis.set(
        `captcha:${id}`,
        digest(String(left + right)).toString("hex"),
        "EX",
        ttlSeconds,
      );
      return { id, challenge: `${left} + ${right}`, expiresIn: ttlSeconds };
    },
    async consume(id, answer) {
      const expected = await redis.getdel(`captcha:${id}`);
      return !!expected && timingSafeEqual(Buffer.from(expected, "hex"), digest(answer.trim()));
    },
  };
}
