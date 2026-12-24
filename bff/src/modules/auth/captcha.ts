import { randomInt, randomUUID, timingSafeEqual, createHash } from "node:crypto";
import type { Redis } from "ioredis";
import { renderCaptchaDataUri } from "./captcha-image.js";

export const CAPTCHA_LENGTH = 5;

interface CaptchaChallenge {
  id: string;
  image: string;
  length: number;
  expiresIn: number;
}

export interface CaptchaProvider {
  issue(): Promise<CaptchaChallenge>;
  consume(id: string, answer: string): Promise<boolean>;
}

const digest = (answer: string) => createHash("sha256").update(answer).digest();

export function createCaptchaProvider(
  redis: Redis,
  ttlSeconds: number,
  onIssue?: (id: string, answer: string) => Promise<void>,
): CaptchaProvider {
  return {
    async issue() {
      const answer = randomInt(0, 10 ** CAPTCHA_LENGTH)
        .toString()
        .padStart(CAPTCHA_LENGTH, "0");
      const id = randomUUID();
      await redis.set(`captcha:${id}`, digest(answer).toString("hex"), "EX", ttlSeconds);
      if (onIssue) await onIssue(id, answer);
      return {
        id,
        image: renderCaptchaDataUri(answer),
        length: CAPTCHA_LENGTH,
        expiresIn: ttlSeconds,
      };
    },
    async consume(id, answer) {
      const expected = await redis.getdel(`captcha:${id}`);
      const normalized = answer.replace(/\s+/g, "");
      if (!expected || normalized.length === 0) return false;
      const expectedBuf = Buffer.from(expected, "hex");
      const actualBuf = digest(normalized);
      return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
    },
  };
}
