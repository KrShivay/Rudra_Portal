import type { Redis } from "ioredis";
import type { Config } from "../../platform/config.js";

export const securityEvents = [
  "new_device_login",
  "wrong_password",
  "wrong_pin",
  "wrong_tpin",
  "wrong_otp",
  "factor_locked",
  "tpin_changed",
  "password_reset",
  "session_replaced",
] as const;
type SecurityEvent = (typeof securityEvents)[number];

export interface SecurityAlertChannel {
  send(agentId: string, event: SecurityEvent): Promise<void>;
}

export function createSecurityAlerts(
  channel: SecurityAlertChannel,
  redis: Pick<Redis, "set">,
  config: Config,
  log: () => void = () => {},
): SecurityAlertChannel {
  return {
    async send(agentId, event) {
      try {
        if (
          event.startsWith("wrong_") &&
          !(await redis.set(
            `alert:${agentId}:${event}`,
            "1",
            "EX",
            config.ALERT_COALESCE_SECONDS,
            "NX",
          ))
        )
          return;
        await channel.send(agentId, event);
      } catch {
        log();
      }
    },
  };
}

export const silentAlerts: SecurityAlertChannel = { async send() {} };
