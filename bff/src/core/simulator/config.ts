import { aepsLimitsSchema, dmtConfigSchema } from "../contract/schemas.js";
import { dynamicQrLimitsSchema } from "../contract/upi.js";
import { z } from "zod";
import { settlementWaitHoursSchema } from "../../config.js";
import { logFileConfig, sentryConfig } from "../../platform/config.js";
import { pgTransferConfigSchema } from "../contract/pg-transfers.js";
import { pgConfigSchema } from "../contract/pg.js";
import { onboardingHostedOrigin } from "../contract/onboarding.js";

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const aepsConfigSchema = z.object({
  limits: aepsLimitsSchema,
  otpBanks: z.array(z.string().regex(/^\d{6}$/)),
  agentCaptureBanks: z.array(z.string().regex(/^\d{6}$/)),
  ekycBanks: z.array(z.string().regex(/^\d{6}$/)),
});
export type AepsConfig = z.infer<typeof aepsConfigSchema>;
const optionalJson = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  }, schema.optional());

const cmsDepositionConfigSchema = z
  .object({
    minRupees: z.number().int().min(1).max(99_999_999),
    maxRupees: z.number().int().min(1).max(99_999_999),
    feePaise: z.number().int().min(0).max(100_000_000),
  })
  .refine(({ minRupees, maxRupees }) => minRupees <= maxRupees);

export type CmsDepositionConfig = z.infer<typeof cmsDepositionConfigSchema>;
export const defaultCmsDepositionConfig: CmsDepositionConfig = {
  minRupees: 1,
  maxRupees: 5000,
  feePaise: 0,
};

export const simulatorConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DEPLOY_ENV: z.enum(["local", "test", "production"]).default("local"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  ...logFileConfig,
  SIM_HOST: z.enum(["127.0.0.1", "::1"]).default("127.0.0.1"),
  SIM_PORT: positiveInt(3201).pipe(z.number().max(65535)),
  SIM_DATABASE_URL: z
    .url()
    .refine((value) => ["postgres:", "postgresql:"].includes(URL.parse(value)?.protocol ?? "")),
  SIM_DB_POOL_MAX: positiveInt(5),
  SIM_OPENING_BALANCE: z.coerce
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .default(1_000_000),
  SIM_CMS_DEPOSITION_CONFIG: optionalJson(cmsDepositionConfigSchema),
  SIM_DMT_CONFIG: optionalJson(dmtConfigSchema),
  SIM_AEPS_CONFIG: optionalJson(aepsConfigSchema),
  SIM_DYNAMIC_QR_CONFIG: optionalJson(dynamicQrLimitsSchema),
  SIM_PG_TRANSFER_CONFIG: z.preprocess((value) => {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  }, pgTransferConfigSchema.optional()),
  SIM_PG_CONFIG: z.preprocess((value) => {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  }, pgConfigSchema.optional()),
  SIM_AUTO_WALLETS: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  SETTLEMENT_PAYOUT_WAIT_HOURS: settlementWaitHoursSchema,
  SIM_RESOLVE_INTERVAL_MS: positiveInt(500),
  SIM_ONBOARDING_HOSTED_ORIGIN: z
    .url()
    .refine(
      (value) => URL.parse(value)?.protocol === "https:" && URL.parse(value)?.origin === value,
    )
    .default(onboardingHostedOrigin),
  SIM_PUBLIC_ORIGIN: z
    .url()
    .refine(
      (value) => URL.parse(value)?.protocol === "https:" && URL.parse(value)?.origin === value,
    )
    .optional(),
  SHUTDOWN_TIMEOUT_MS: positiveInt(10_000),
  ...sentryConfig,
});

export type SimulatorConfig = z.infer<typeof simulatorConfigSchema>;

export function loadSimulatorConfig(env: NodeJS.ProcessEnv = process.env): SimulatorConfig {
  const result = simulatorConfigSchema.safeParse(env);
  if (!result.success)
    throw new Error(
      `Invalid configuration: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  if (result.data.DEPLOY_ENV === "production") throw new Error("Invalid configuration: DEPLOY_ENV");
  return result.data;
}
