import { z } from "zod";
import { logFileConfig } from "../../platform/config.js";

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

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
  SIM_AUTO_WALLETS: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  SIM_RESOLVE_INTERVAL_MS: positiveInt(500),
  SHUTDOWN_TIMEOUT_MS: positiveInt(10_000),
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
