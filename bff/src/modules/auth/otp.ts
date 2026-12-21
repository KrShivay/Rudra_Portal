import { createHash, createHmac, hkdfSync, randomInt, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import { SmsDeliveryError } from "../notifications/sms-delivery.js";

export interface SmsSender {
  available(): boolean;
  // challengeId lets the test-server inbox key a code without exposing it.
  send(mobile: string, code: string, challengeId: string): Promise<void>;
  sendPasswordReset?(mobile: string): Promise<void>;
}
export function fakeSmsSender(config: Config, log: (masked: string) => void): SmsSender {
  const available = () =>
    config.SMS_TRANSPORT === "fake" &&
    config.DEPLOY_ENV !== "production" &&
    config.NODE_ENV !== "production";
  async function send(mobile: string) {
    if (!available())
      throw new SmsDeliveryError("PROVIDER_UNAVAILABLE", "AUTH_OTP_FALLBACK_SMS_UNAVAILABLE");
    log(`******${mobile.slice(-4)}`);
  }
  return { available, send, sendPasswordReset: send };
}
// Flow state `otp:flow:<binding hash>` = {sends, wrong}; created with the first send and never
// extended, so OTP_FLOW_TTL_SECONDS bounds the whole flow.
const consumeScript = `-- otp-consume
local raw = redis.call('GET', KEYS[1])
if not raw then return {'OTP_EXPIRED'} end
local c = cjson.decode(raw)
if c.binding ~= ARGV[1] then return {'OTP_INVALID', -1} end
local flowRaw = redis.call('GET', KEYS[2])
if not flowRaw then return {'OTP_EXPIRED'} end
local f = cjson.decode(flowRaw)
if f.wrong >= tonumber(ARGV[4]) then return {'OTP_LIMIT_REACHED'} end
if c.digest == ARGV[2] then
  redis.call('DEL', KEYS[1])
  return {'OK', c.payload}
end
c.attempts = c.attempts + 1
f.wrong = f.wrong + 1
redis.call('SET', KEYS[2], cjson.encode(f), 'KEEPTTL')
if f.wrong >= tonumber(ARGV[4]) then redis.call('DEL', KEYS[1]); return {'OTP_LIMIT_REACHED'} end
if c.attempts >= tonumber(ARGV[3]) then
  redis.call('DEL', KEYS[1])
else
  redis.call('SET', KEYS[1], cjson.encode(c), 'KEEPTTL')
end
return {'OTP_INVALID', math.max(0, tonumber(ARGV[3]) - c.attempts)}`;

export class OtpRetryError extends ApplicationError {
  constructor(
    code: string,
    public readonly retryAfter: number,
    reason: string,
  ) {
    super(429, code, "OTP resend cooldown", { reason, messageParams: { seconds: retryAfter } });
  }
}

export function createOtpStore(redis: Redis, config: Config) {
  const dataKey = config.DATA_KEY_CURRENT_VERSION === "1" ? config.DATA_KEY_V1 : config.DATA_KEY_V2;
  // OTP digest key is domain-separated from the data key.
  const otpKey = Buffer.from(hkdfSync("sha256", dataKey, Buffer.alloc(0), "rd-otp-digest-v1", 32));
  const digest = (id: string, code: string) =>
    createHmac("sha256", otpKey).update(`${id}:${code}`).digest("hex");
  const scopeOf = (binding: string) => createHash("sha256").update(binding).digest("hex");
  const flowKey = (binding: string) => `otp:flow:${scopeOf(binding)}`;
  return {
    async storeReset(binding: string, key: string, payload: string) {
      return Number(
        await redis.eval(
          `-- otp-store-reset
local remaining = redis.call('PTTL', KEYS[1])
if remaining <= 0 then return 0 end
local raw = redis.call('GET', KEYS[1])
if cjson.decode(raw).wrong >= tonumber(ARGV[1]) then return -1 end
local ttl = math.min(remaining, tonumber(ARGV[2]))
redis.call('SET', KEYS[2], ARGV[3], 'PX', ttl)
return math.ceil(ttl / 1000)`,
          2,
          flowKey(binding),
          key,
          config.OTP_FLOW_MAX_WRONG,
          config.RECOVERY_TTL_SECONDS * 1000,
          payload,
        ),
      );
    },
    async recordWrong(binding: string, resetKey: string) {
      const result = await redis.eval(
        `-- otp-record-wrong
if redis.call('EXISTS', KEYS[2]) == 0 then return -1 end
local raw = redis.call('GET', KEYS[1])
if not raw then redis.call('DEL', KEYS[2]); return -1 end
local f = cjson.decode(raw)
local max = tonumber(ARGV[1])
f.wrong = math.min(f.wrong + 1, max)
redis.call('SET', KEYS[1], cjson.encode(f), 'KEEPTTL')
if f.wrong >= max then redis.call('DEL', KEYS[2]) end
return max - f.wrong`,
        2,
        flowKey(binding),
        resetKey,
        config.OTP_FLOW_MAX_WRONG,
      );
      return Number(result);
    },
    async claimReset(binding: string, resetKey: string) {
      return redis.eval(
        `-- otp-claim-reset
local token = redis.call('GETDEL', KEYS[2])
if not token then return 'OTP_EXPIRED' end
local raw = redis.call('GET', KEYS[1])
if not raw then return 'OTP_EXPIRED' end
if cjson.decode(raw).wrong >= tonumber(ARGV[1]) then return 'OTP_LIMIT_REACHED' end
return 'OK'`,
        2,
        flowKey(binding),
        resetKey,
        config.OTP_FLOW_MAX_WRONG,
      );
    },
    async issue(binding: string, payload: string) {
      const id = randomUUID(),
        code = String(randomInt(1_000_000)).padStart(6, "0");
      const scope = scopeOf(binding);
      const stored = JSON.stringify({ binding, payload, digest: digest(id, code), attempts: 0 });
      const accepted = (await redis.eval(
        `-- otp-issue
local flowRaw = redis.call('GET', KEYS[4])
local f = {sends = 0, wrong = 0}
if flowRaw then f = cjson.decode(flowRaw) end
if f.sends >= tonumber(ARGV[4]) or f.wrong >= tonumber(ARGV[5]) then return {'exhausted', 0} end
local cooldown = redis.call('TTL', KEYS[1])
if cooldown > 0 then return {'cooldown', cooldown} end
f.sends = f.sends + 1
if flowRaw then redis.call('SET', KEYS[4], cjson.encode(f), 'KEEPTTL')
else redis.call('SET', KEYS[4], cjson.encode(f), 'EX', ARGV[6]) end
redis.call('SET', KEYS[1], '1', 'EX', ARGV[1])
local old = redis.call('GET', KEYS[2])
if old then redis.call('DEL', old) end
local ttl = math.max(1, math.min(redis.call('PTTL', KEYS[4]), tonumber(ARGV[2]) * 1000))
redis.call('SET', KEYS[2], KEYS[3], 'PX', ttl)
redis.call('SET', KEYS[3], ARGV[3], 'PX', ttl)
return {'ok', f.sends, math.ceil(ttl / 1000)}`,
        4,
        `otp:cooldown:${scope}`,
        `otp:current:${scope}`,
        `otp:${id}`,
        `otp:flow:${scope}`,
        config.OTP_RESEND_SECONDS,
        config.OTP_TTL_SECONDS,
        stored,
        config.OTP_FLOW_MAX_SENDS,
        config.OTP_FLOW_MAX_WRONG,
        config.OTP_FLOW_TTL_SECONDS,
      )) as [string, number, number?];
      const [status, value, expiresIn] = accepted;
      if (status === "exhausted")
        throw new ApplicationError(429, "OTP_LIMIT_REACHED", "OTP limit reached", {
          reason: "AUTH_OTP_ISSUE_LIMIT_EXHAUSTED",
        });
      if (status !== "ok")
        throw new OtpRetryError(
          "OTP_RESEND_COOLDOWN",
          Math.max(1, value),
          "AUTH_OTP_RESEND_COOLDOWN_ACTIVE",
        );
      const sendsLeft = config.OTP_FLOW_MAX_SENDS - value;
      return {
        id,
        code,
        expiresIn: expiresIn!,
        resendIn: sendsLeft ? config.OTP_RESEND_SECONDS : null,
        sendsLeft,
      };
    },
    async consume(id: string, code: string, binding: string) {
      const [status, value] = (await redis.eval(
        consumeScript,
        2,
        `otp:${id}`,
        `otp:flow:${scopeOf(binding)}`,
        binding,
        digest(id, code),
        config.OTP_ATTEMPTS,
        config.OTP_FLOW_MAX_WRONG,
      )) as [string, string | number | undefined];
      if (status === "OK") return String(value);
      if (status === "OTP_LIMIT_REACHED")
        throw new ApplicationError(429, "OTP_LIMIT_REACHED", "OTP limit reached", {
          reason: "AUTH_OTP_CONSUME_LIMIT_EXHAUSTED",
        });
      throw new ApplicationError(422, status, "Invalid or expired OTP", {
        ...(typeof value === "number" && value >= 0 ? { attemptsLeft: value } : {}),
        reason: "AUTH_OTP_CONSUME_REJECTED",
      });
    },
  };
}
