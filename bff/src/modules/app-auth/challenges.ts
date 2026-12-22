import { randomInt } from "node:crypto";
import type { Redis } from "ioredis";
import { hash } from "./crypto.js";

type ChallengeBase = {
  agentId: string;
  generation: number;
  installId: string;
  mobile: string;
};
export type Challenge = ChallengeBase &
  (
    | { method: "sms_otp"; otpId?: string; status: "pending" | "verified" }
    | { method: "sim_binding"; status: "pending" | "verified" | "mismatch" }
    | { method: "pin_setup"; status: "bound"; deviceId: string }
  );
const challengeKey = (id: string) => `app:challenge:${id}`;
export const simKey = (code: string) => `app:sim:${hash(code)}`;
const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const simCode = () =>
  Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join("");

export function createChallenges(redis: Redis) {
  return {
    async read(id: string) {
      const raw = await redis.get(challengeKey(id));
      return raw ? { raw, challenge: JSON.parse(raw) as Challenge } : null;
    },
    async create(id: string, challenge: Challenge, ttl: number) {
      await redis.set(challengeKey(id), JSON.stringify(challenge), "EX", ttl);
    },
    async replace(id: string, raw: string, next?: Challenge, ttl?: number) {
      return (
        Number(
          await redis.eval(
            `-- app-challenge-compare
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[2] == '' then redis.call('DEL', KEYS[1])
elseif ARGV[3] ~= '' then redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3]))
else redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL') end
return 1`,
            1,
            challengeKey(id),
            raw,
            next ? JSON.stringify(next) : "",
            ttl ? String(ttl) : "",
          ),
        ) === 1
      );
    },
  };
}
