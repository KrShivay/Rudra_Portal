import { isAbsolute } from "node:path";
import { z } from "zod";

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);
export const logFileConfig = {
  LOG_FILE: z
    .string()
    .refine((path) => isAbsolute(path) && !path.includes("\0"))
    .optional(),
  LOG_FILE_MAX_BYTES: positiveInt(50 * 1024 * 1024).pipe(z.number().max(1024 ** 3)),
  LOG_FILE_KEEP: positiveInt(5).pipe(z.number().max(100)),
};
const urlWithProtocol = (protocols: string[]) =>
  z.url().refine((value) => protocols.includes(URL.parse(value)?.protocol ?? ""));

export const CORE_CREATE_DEADLINE_MAX_SECONDS = 300;

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Deployment target, separate from NODE_ENV: the test server runs production code.
  DEPLOY_ENV: z.enum(["local", "test", "production"]).default("local"),
  TEST_AUTH_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  HOST: z.enum(["127.0.0.1", "::1"]).default("127.0.0.1"),
  PORT: positiveInt(3001).pipe(z.number().max(65535)),
  WORKER_METRICS_PORT: positiveInt(9401).pipe(z.number().max(65535)),
  OTEL_EXPORTER_OTLP_ENDPOINT: z
    .union([z.literal(""), urlWithProtocol(["http:", "https:"])])
    .default(""),
  TRUST_PROXY: z
    .union([
      z.boolean(),
      z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      z.enum(["true", "false"]).transform((value) => value === "true"),
      z
        .string()
        .regex(/^\d+$/)
        .transform(Number)
        .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)),
    ])
    .default(false),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  ...logFileConfig,
  PORTAL_ORIGIN: urlWithProtocol(["http:", "https:"]).refine(
    (value) => URL.parse(value)?.origin === value,
  ),
  DATABASE_URL: urlWithProtocol(["postgres:", "postgresql:"]),
  DB_POOL_MAX: positiveInt(10),
  DB_STATEMENT_TIMEOUT_MS: positiveInt(5000),
  DB_CONNECT_TIMEOUT_SECONDS: positiveInt(2),
  REDIS_URL: urlWithProtocol(["redis:", "rediss:"]),
  REDIS_COMMAND_TIMEOUT_MS: positiveInt(1000),
  SESSION_PEPPER: z.union([z.literal(""), z.string().min(32)]),
  SESSION_PEPPER_V2: z.union([z.literal(""), z.string().min(32)]).default(""),
  SESSION_PEPPER_CURRENT_VERSION: z.enum(["1", "2"]).default("1"),
  IDENTITY_PEPPER_V1: z.union([z.literal(""), z.string().min(32)]).default(""),
  IDENTITY_PEPPER_V2: z.union([z.literal(""), z.string().min(32)]).default(""),
  IDENTITY_PEPPER_CURRENT_VERSION: z.enum(["1", "2"]).default("1"),
  ALERT_COALESCE_SECONDS: positiveInt(900),
  DATA_KEY_V1: z.union([z.literal(""), z.string().regex(/^[a-fA-F0-9]{64}$/)]),
  DATA_KEY_V2: z.union([z.literal(""), z.string().regex(/^[a-fA-F0-9]{64}$/)]).default(""),
  DATA_KEY_CURRENT_VERSION: z.enum(["1", "2"]).default("1"),
  SESSION_IDLE_SECONDS: positiveInt(900).pipe(z.number().max(900)),
  SESSION_ABSOLUTE_SECONDS: positiveInt(36_000).pipe(z.number().min(28_800).max(43_200)),
  AUTH_IP_LIMIT: positiveInt(600),
  AUTH_MOBILE_LIMIT: positiveInt(10),
  FACTOR_IP_LIMIT: positiveInt(600),
  FACTOR_AGENT_LIMIT: positiveInt(10),
  AUTH_WINDOW_SECONDS: positiveInt(900),
  AUTH_LOCK_THRESHOLD: positiveInt(5),
  AUTH_LOCK_SECONDS: positiveInt(3600),
  FACTOR_DAILY_LOCK_THRESHOLD: positiveInt(3),
  MONEY_COOLDOWN_SECONDS: positiveInt(21_600),
  CAPTCHA_TTL_SECONDS: positiveInt(300).pipe(z.number().max(600)),
  TEMP_CREDENTIAL_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  OTP_TTL_SECONDS: positiveInt(300).pipe(z.number().max(300)),
  EMAIL_TRANSPORT: z.enum(["fake", "smtp"]).default("fake"),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: positiveInt(587).pipe(z.number().max(65535)),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  EMAIL_FROM: z.string().trim().optional(),
  OTP_ATTEMPTS: positiveInt(3).pipe(z.number().max(10)),
  OTP_RESEND_SECONDS: positiveInt(30),
  OTP_FLOW_MAX_SENDS: positiveInt(3).pipe(z.number().max(10)),
  OTP_FLOW_MAX_WRONG: positiveInt(6).pipe(z.number().max(30)),
  OTP_FLOW_TTL_SECONDS: positiveInt(900),
  RECOVERY_SMS_DAILY_LIMIT: positiveInt(5),
  RECOVERY_TTL_SECONDS: positiveInt(300).pipe(z.number().max(600)),
  AUDIT_DENIED_MAX: positiveInt(100),
  RATE_LIMIT_MAX: positiveInt(3000),
  RATE_LIMIT_WINDOW_MS: positiveInt(60_000),
  MAX_EVENT_LOOP_DELAY_MS: positiveInt(1000),
  MAX_HEAP_USED_BYTES: positiveInt(536_870_912),
  MAX_RSS_BYTES: positiveInt(1_073_741_824),
  SHUTDOWN_TIMEOUT_MS: positiveInt(10_000),
  // Core (simulator process or Java) on a private network or loopback.
  CORE_BASE_URL: urlWithProtocol(["http:", "https:"]).default("http://127.0.0.1:3201"),
  CORE_TLS_CA_FILE: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().regex(/\S/).optional(),
  ),
  CORE_TLS_CERT_FILE: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().regex(/\S/).optional(),
  ),
  CORE_TLS_KEY_FILE: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().regex(/\S/).optional(),
  ),
  CORE_TIMEOUT_MS: positiveInt(8000).pipe(z.number().max(30_000)),
  CORE_READ_TIMEOUT_MS: positiveInt(3000).pipe(z.number().max(30_000)),
  CORE_BULKHEAD_LIMIT: positiveInt(20),
  CORE_BREAKER_ERROR_PERCENT: positiveInt(50).pipe(z.number().max(100)),
  CORE_BREAKER_VOLUME: positiveInt(10),
  CORE_BREAKER_RESET_MS: positiveInt(30_000),
  CORE_CREATE_DEADLINE_SECONDS: positiveInt(60).pipe(
    z.number().max(CORE_CREATE_DEADLINE_MAX_SECONDS),
  ),
  TXN_STATUS_DELAYS_MS: z
    .string()
    .regex(/^\d+(,\d+)*$/)
    .default("2000,5000,15000,30000,60000,300000")
    .transform((value) => value.split(",").map(Number))
    .pipe(z.array(z.number().int().positive()).min(1).max(20)),
  TXN_STATUS_MAX_AGE_SECONDS: positiveInt(86_400),
  TXN_FEED_INTERVAL_MS: positiveInt(5000).pipe(z.number().min(500)),
  IDEMPOTENCY_TTL_SECONDS: positiveInt(86_400),
  // Allowed origins for Core's hosted payment redirectUrl; empty = no origin check.
  PG_REDIRECT_ORIGINS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    )
    .pipe(z.array(urlWithProtocol(["http:", "https:"]).refine((v) => URL.parse(v)?.origin === v))),
  ONBOARDING_REDIRECT_ORIGINS: z
    .string()
    .transform((value) =>
      value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    )
    .pipe(
      z.array(urlWithProtocol(["https:"]).refine((value) => URL.parse(value)?.origin === value)),
    )
    .optional(),
  ONBOARDING_SUPPORT_PHONE: z
    .string()
    .trim()
    .transform((value) => value || undefined)
    .pipe(z.string().min(5).max(32).optional())
    .optional(),
  ONBOARDING_SUPPORT_EMAIL: z
    .string()
    .trim()
    .transform((value) => value || undefined)
    .pipe(z.email().max(254).optional())
    .optional(),
  IDEMPOTENCY_LOCK_MS: positiveInt(30_000),
  MONEY_AGENT_LIMIT: positiveInt(30),
  MONEY_WINDOW_SECONDS: positiveInt(60),
  CREDIT_MIN_PAISE: positiveInt(10_000),
  CREDIT_MAX_PAISE: positiveInt(50_000_000).pipe(z.number().max(100_000_000)),
  SSE_HEARTBEAT_SECONDS: positiveInt(15).pipe(z.number().max(60)),
  SSE_MAX_PER_AGENT: positiveInt(5).pipe(z.number().max(20)),
});

export const configSchema = envSchema.refine(
  (config) => config.CREDIT_MIN_PAISE <= config.CREDIT_MAX_PAISE,
  { path: ["CREDIT_MIN_PAISE"] },
);

export type Config = z.infer<typeof configSchema>;

export class ConfigurationError extends Error {
  constructor(keys: string[], reason?: string) {
    super(`Invalid configuration: ${keys.join(", ")}${reason ? ` (${reason})` : ""}`);
    this.name = "ConfigurationError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    // Report key names only: validation inputs may contain credentials.
    throw new ConfigurationError(result.error.issues.map((issue) => issue.path.join(".")));
  }
  const missing = [];
  if (result.data.SESSION_PEPPER_CURRENT_VERSION === "1" && !result.data.SESSION_PEPPER)
    missing.push("SESSION_PEPPER");
  if (result.data.DATA_KEY_CURRENT_VERSION === "1" && !result.data.DATA_KEY_V1)
    missing.push("DATA_KEY_V1");
  if (result.data.SESSION_PEPPER_CURRENT_VERSION === "2" && !result.data.SESSION_PEPPER_V2)
    missing.push("SESSION_PEPPER_V2");
  if (result.data.DATA_KEY_CURRENT_VERSION === "2" && !result.data.DATA_KEY_V2)
    missing.push("DATA_KEY_V2");
  const identityKey = `IDENTITY_PEPPER_V${result.data.IDENTITY_PEPPER_CURRENT_VERSION}` as const;
  if (!result.data[identityKey]) missing.push(identityKey);
  if (missing.length) throw new ConfigurationError(missing);
  if (result.data.TEST_AUTH_ENABLED && result.data.DEPLOY_ENV !== "test")
    throw new ConfigurationError(["TEST_AUTH_ENABLED"]);
  if (
    result.data.NODE_ENV === "production" &&
    !result.data.TEST_AUTH_ENABLED &&
    result.data.EMAIL_TRANSPORT !== "smtp"
  )
    throw new ConfigurationError(["EMAIL_TRANSPORT"], "SMTP required in production");
  if (result.data.EMAIL_TRANSPORT === "smtp") {
    const missingSmtp = (["SMTP_HOST", "EMAIL_FROM"] as const).filter((key) => !result.data[key]);
    if (missingSmtp.length) throw new ConfigurationError(missingSmtp, "required for SMTP");
  }
  if (Boolean(result.data.SMTP_USER) !== Boolean(result.data.SMTP_PASSWORD))
    throw new ConfigurationError(["SMTP_USER", "SMTP_PASSWORD"], "configure both or neither");
  if (result.data.DEPLOY_ENV === "production") {
    if (URL.parse(result.data.CORE_BASE_URL)?.protocol !== "https:")
      throw new ConfigurationError(["CORE_BASE_URL"], "HTTPS required in production");
    const tlsFiles = ["CORE_TLS_CA_FILE", "CORE_TLS_CERT_FILE", "CORE_TLS_KEY_FILE"] as const;
    const missingTlsFiles = tlsFiles.filter((key) => !result.data[key]);
    if (missingTlsFiles.length)
      throw new ConfigurationError(missingTlsFiles, "mTLS files required in production");
  }
  return result.data;
}
