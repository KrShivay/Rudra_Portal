import { isAbsolute } from "node:path";
import { z } from "zod";

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);
const logFileConfig = {
  LOG_FILE: z
    .string()
    .refine((path) => isAbsolute(path) && !path.includes("\0"))
    .optional(),
  LOG_FILE_MAX_BYTES: positiveInt(50 * 1024 * 1024).pipe(z.number().max(1024 ** 3)),
  LOG_FILE_KEEP: positiveInt(5).pipe(z.number().max(100)),
};
const urlWithProtocol = (protocols: string[]) =>
  z.url().refine((value) => protocols.includes(URL.parse(value)?.protocol ?? ""));
const identityPepper = z.union([z.literal(""), z.string().min(32)]).default("");

const dataKey = z.union([z.literal(""), z.string().regex(/^[a-fA-F0-9]{64}$/)]).default("");

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Deployment target, separate from NODE_ENV (as in the BFF): the test server runs production code.
  DEPLOY_ENV: z.enum(["local", "test", "production"]).default("local"),
  SESSION_COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  ADMIN_HOST: z.enum(["127.0.0.1", "::1"]).default("127.0.0.1"),
  ADMIN_PORT: positiveInt(3301).pipe(z.number().max(65535)),
  ADMIN_WEB_ORIGIN: urlWithProtocol(["http:", "https:"]).refine(
    (value) => URL.parse(value)?.origin === value,
  ),
  KYC_WEB_ORIGIN: z.preprocess(
    (value) => (value === "" ? undefined : value),
    urlWithProtocol(["http:", "https:"])
      .refine((value) => URL.parse(value)?.origin === value)
      .optional(),
  ),
  DATABASE_URL: urlWithProtocol(["postgres:", "postgresql:"]),
  REDIS_URL: urlWithProtocol(["redis:", "rediss:"]),
  ADMIN_SESSION_PEPPER: z.string().min(32),
  ADMIN_BOOTSTRAP_TOKEN: z.union([z.literal(""), z.string().min(32)]).default(""),
  ADMIN_SESSION_IDLE_SECONDS: positiveInt(900),
  ADMIN_SESSION_ABSOLUTE_SECONDS: positiveInt(28800),
  TEMP_CREDENTIAL_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  IDENTITY_PEPPER_V1: identityPepper,
  IDENTITY_PEPPER_V2: identityPepper,
  IDENTITY_PEPPER_CURRENT_VERSION: z.enum(["1", "2"]).default("1"),
  // Same data keys as the BFF; support tickets are sealed with them. Optional: support routes fail without them.
  DATA_KEY_V1: dataKey,
  DATA_KEY_V2: dataKey,
  DATA_KEY_CURRENT_VERSION: z.enum(["1", "2"]).default("1"),
  // Core base URL for the KYC record view. Empty: those routes answer 503.
  CORE_BASE_URL: z.union([z.literal(""), urlWithProtocol(["http:", "https:"])]).default(""),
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
  KYC_SYNC_INTERVAL_MS: z.preprocess(
    (value) =>
      value === "" ? undefined : typeof value === "string" && !value.trim() ? NaN : value,
    z.coerce.number().int().min(0).max(3_600_000).default(15_000),
  ),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  ...logFileConfig,
  SENTRY_DSN: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    urlWithProtocol(["http:", "https:"]).optional(),
  ),
  SENTRY_ENVIRONMENT: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).max(64).optional(),
  ),
  SENTRY_TRACES_SAMPLE_RATE: z.preprocess(
    (value) =>
      value === "" ? undefined : typeof value === "string" && !value.trim() ? NaN : value,
    z.coerce.number().min(0).max(1).default(0),
  ),
});
export type Config = z.infer<typeof configSchema>;

export class ConfigurationError extends Error {
  constructor(keys: string[], reason?: string) {
    super(`Invalid configuration: ${keys.join(", ")}${reason ? ` (${reason})` : ""}`);
    this.name = "ConfigurationError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success)
    throw new ConfigurationError(result.error.issues.map((issue) => issue.path.join(".")));
  const config = result.data;
  if (config.DEPLOY_ENV === "production") {
    if (!config.SESSION_COOKIE_SECURE)
      throw new ConfigurationError(["SESSION_COOKIE_SECURE"], "must be true in production");
    if (!config.CORE_BASE_URL || URL.parse(config.CORE_BASE_URL)?.protocol !== "https:")
      throw new ConfigurationError(["CORE_BASE_URL"], "HTTPS required in production");
    const tlsFiles = ["CORE_TLS_CA_FILE", "CORE_TLS_CERT_FILE", "CORE_TLS_KEY_FILE"] as const;
    const missingTlsFiles = tlsFiles.filter((key) => !config[key]);
    if (missingTlsFiles.length)
      throw new ConfigurationError(missingTlsFiles, "mTLS files required in production");
    const activeDataKey = `DATA_KEY_V${config.DATA_KEY_CURRENT_VERSION}` as const;
    if (!config[activeDataKey])
      throw new ConfigurationError([activeDataKey], "required in production");
    if (config.NODE_ENV !== "production")
      throw new ConfigurationError(["NODE_ENV"], "must be production in production");
  }
  if (config.KYC_WEB_ORIGIN === config.ADMIN_WEB_ORIGIN)
    throw new ConfigurationError(["KYC_WEB_ORIGIN"], "must differ from ADMIN_WEB_ORIGIN");
  if (config.KYC_WEB_ORIGIN) {
    const kycUrl = URL.parse(config.KYC_WEB_ORIGIN);
    const isLocalHttp =
      config.DEPLOY_ENV !== "production" &&
      kycUrl?.protocol === "http:" &&
      (kycUrl.hostname === "localhost" || kycUrl.hostname === "127.0.0.1");
    if (kycUrl?.protocol !== "https:" && !isLocalHttp)
      throw new ConfigurationError(["KYC_WEB_ORIGIN"]);
  }
  const key = `IDENTITY_PEPPER_V${config.IDENTITY_PEPPER_CURRENT_VERSION}` as const;
  if (!config[key]) throw new ConfigurationError([key]);
  return config;
}
