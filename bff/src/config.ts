import { z } from "zod";
import { ConfigurationError } from "./platform/config.js";

const paise = z.coerce.number().int().positive();
export const settlementWaitHoursSchema = z.coerce.number().int().min(0).max(1_000_000).default(24);
const settlementLimitSchema = z
  .object({
    SETTLEMENT_PAYOUT_WAIT_HOURS: settlementWaitHoursSchema,
    SETTLEMENT_MIN_PAISE: paise.default(10_000),
    SETTLEMENT_IMPS_MAX_PAISE: paise.default(50_000_000),
    SETTLEMENT_NEFT_MAX_PAISE: paise.default(100_000_000),
    SETTLEMENT_DAILY_MAX_PAISE: paise.default(100_000_000),
  })
  .refine(
    (limits) =>
      limits.SETTLEMENT_MIN_PAISE <= limits.SETTLEMENT_IMPS_MAX_PAISE &&
      limits.SETTLEMENT_MIN_PAISE <= limits.SETTLEMENT_NEFT_MAX_PAISE,
    { path: ["SETTLEMENT_MIN_PAISE"], message: "Minimum must fit both mode limits" },
  );

export function loadSettlementLimits(env: NodeJS.ProcessEnv = process.env) {
  const result = settlementLimitSchema.safeParse(env);
  if (!result.success)
    throw new ConfigurationError(result.error.issues.map((issue) => issue.path.join(".")));
  const {
    SETTLEMENT_PAYOUT_WAIT_HOURS: payoutWaitHours,
    SETTLEMENT_MIN_PAISE: minPaise,
    SETTLEMENT_IMPS_MAX_PAISE: impsMaxPaise,
    SETTLEMENT_NEFT_MAX_PAISE: neftMaxPaise,
    SETTLEMENT_DAILY_MAX_PAISE: dailyMaxPaise,
  } = result.data;
  return { minPaise, impsMaxPaise, neftMaxPaise, dailyMaxPaise, payoutWaitHours };
}

export type SettlementLimits = ReturnType<typeof loadSettlementLimits>;
