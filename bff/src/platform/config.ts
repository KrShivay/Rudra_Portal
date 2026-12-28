import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { z } from "zod";

const defaultOnboardingHostedOrigin = "https://onboarding.example";

type HostedProviderId = "aadhaarWallet" | "esign" | "pg";

interface HostedProviderConfig {
  allowedOrigins: string[];
  openInBrowser: boolean;
  returnPath: string;
}

export type HostedProvidersRegistry = Record<HostedProviderId, HostedProviderConfig>;

const exactOriginSchema = (protocols: readonly string[]) =>
  z.url().refine((value) => {
    const parsed = URL.parse(value);
    return (
      !!parsed &&
      protocols.includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      parsed.origin === value
    );
  });

const returnPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .refine(
    (value) =>
      value.startsWith("/") &&
      !value.startsWith("//") &&
      !value.includes("?") &&
      !value.includes("#") &&
      !value.includes("\\"),
    "Return path must be an absolute path without query or fragment",
  );

const providerOverrideSchema = z.strictObject({
  allowedOrigins: z.array(exactOriginSchema(["https:"])).optional(),
  openInBrowser: z.boolean().optional(),
  returnPath: returnPathSchema.optional(),
});

const hostedProvidersEnvSchema = z.strictObject({
  aadhaarWallet: providerOverrideSchema.optional(),
  esign: providerOverrideSchema.optional(),
  pg: providerOverrideSchema.optional(),
});

const legacyOriginListSchema = (protocols: readonly string[]) =>
  z
    .string()
    .transform((value) =>
      value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    )
    .pipe(z.array(exactOriginSchema(protocols)));

export function defaultHostedProviders(
  deployEnv: "local" | "test" | "production",
): HostedProvidersRegistry {
  const onboardingOrigins = deployEnv === "production" ? [] : [defaultOnboardingHostedOrigin];
  return {
    aadhaarWallet: {
      allowedOrigins: [...onboardingOrigins],
      openInBrowser: false,
      returnPath: "/onboarding/return/wallet",
    },
    esign: {
      allowedOrigins: [...onboardingOrigins],
      openInBrowser: false,
      returnPath: "/onboarding/return/esign",
    },
    pg: {
      allowedOrigins: [],
      openInBrowser: false,
      returnPath: "/pg/return",
    },
  };
}

export interface HostedProvidersResult {
  providers: HostedProvidersRegistry;
  warnings: string[];
}

export function resolveHostedProviders(
  env: {
    DEPLOY_ENV: "local" | "test" | "production";
    HOSTED_PROVIDERS?: string | undefined;
    ONBOARDING_REDIRECT_ORIGINS?: string | undefined;
    PG_REDIRECT_ORIGINS?: string | undefined;
  },
  warn: (message: string) => void = (message) => console.warn(message),
): HostedProvidersResult {
  const defaults = defaultHostedProviders(env.DEPLOY_ENV);
  const warnings: string[] = [];

  let parsedJson: z.infer<typeof hostedProvidersEnvSchema> | undefined;
  const rawJson = env.HOSTED_PROVIDERS?.trim();
  if (rawJson) {
    let rawValue: unknown;
    try {
      rawValue = JSON.parse(rawJson);
    } catch {
      throw new Error("HOSTED_PROVIDERS");
    }
    const result = hostedProvidersEnvSchema.safeParse(rawValue);
    if (!result.success) {
      throw new Error("HOSTED_PROVIDERS");
    }
    parsedJson = result.data;
  }

  let legacyOnboardingOrigins: string[] | undefined;
  const rawOnboarding = env.ONBOARDING_REDIRECT_ORIGINS?.trim();
  if (rawOnboarding) {
    const result = legacyOriginListSchema(["https:"]).safeParse(rawOnboarding);
    if (!result.success) throw new Error("ONBOARDING_REDIRECT_ORIGINS");
    legacyOnboardingOrigins = result.data;
    const message =
      "ONBOARDING_REDIRECT_ORIGINS is deprecated and will be removed in a future release; migrate to HOSTED_PROVIDERS.";
    warnings.push(message);
    warn(message);
  }

  let legacyPgOrigins: string[] | undefined;
  const rawPg = env.PG_REDIRECT_ORIGINS?.trim();
  if (rawPg) {
    const pgProtocols = env.DEPLOY_ENV === "production" ? ["https:"] : ["http:", "https:"];
    const result = legacyOriginListSchema(pgProtocols).safeParse(rawPg);
    if (!result.success) throw new Error("PG_REDIRECT_ORIGINS");
    legacyPgOrigins = result.data;
    const message =
      "PG_REDIRECT_ORIGINS is deprecated and will be removed in a future release; migrate to HOSTED_PROVIDERS.";
    warnings.push(message);
    warn(message);
  }

  const merge = (id: HostedProviderId, legacyOrigins?: string[]): HostedProviderConfig => {
    const base = defaults[id];
    const override = parsedJson?.[id];
    const allowedOrigins = override?.allowedOrigins ?? legacyOrigins ?? base.allowedOrigins;
    if (env.DEPLOY_ENV === "production") {
      if (!allowedOrigins.length) {
        throw new Error("HOSTED_PROVIDERS");
      }
      for (const origin of allowedOrigins) {
        if (URL.parse(origin)?.protocol !== "https:") {
          throw new Error("HOSTED_PROVIDERS");
        }
      }
    }
    return {
      allowedOrigins: [...allowedOrigins],
      openInBrowser: override?.openInBrowser ?? base.openInBrowser,
      returnPath: override?.returnPath ?? base.returnPath,
    };
  };

  return {
    providers: {
      aadhaarWallet: merge("aadhaarWallet", legacyOnboardingOrigins),
      esign: merge("esign", legacyOnboardingOrigins),
      pg: merge("pg", legacyPgOrigins),
    },
    warnings,
  };
}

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
const optionalTrimmed = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    schema,
  );
export const sentryConfig = {
  SENTRY_DSN: optionalTrimmed(urlWithProtocol(["http:", "https:"]).optional()),
  SENTRY_ENVIRONMENT: optionalTrimmed(z.string().trim().min(1).max(64).optional()),
  SENTRY_TRACES_SAMPLE_RATE: z.preprocess(
    (value) =>
      value === "" ? undefined : typeof value === "string" && !value.trim() ? NaN : value,
    z.coerce.number().min(0).max(1).default(0),
  ),
};

export const CORE_CREATE_DEADLINE_MAX_SECONDS = 300;

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Deployment target, separate from NODE_ENV: the test server runs production code.
  DEPLOY_ENV: z.enum(["local", "test", "production"]).default("local"),
  SESSION_COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  TEST_AUTH_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  INTEGRITY_MODE: z.enum(["google", "simulated", "off"]).default("simulated"),
  INTEGRITY_PACKAGE_NAME: z.string().trim().min(1).default("com.application.rdagent"),
  INTEGRITY_CERT_SHA256: z.string().trim().default(""),
  INTEGRITY_GOOGLE_SA_JSON: optionalTrimmed(z.string().optional()),
  INTEGRITY_REQUIRE_STRONG: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  INTEGRITY_MAX_AGE_SECONDS: positiveInt(120).pipe(z.number().max(600)),
  INTEGRITY_SIM_KEY: z.string().trim().default(""),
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
  SALES_ORIGIN: optionalTrimmed(
    urlWithProtocol(["http:", "https:"])
      .refine((value) => URL.parse(value)?.origin === value)
      .optional(),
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
  PASSWORD_RESET_COOL_OFF_MINUTES: z.coerce.number().int().min(0).max(4320).default(1440),
  MONEY_COOLDOWN_SECONDS: positiveInt(21_600),
  CAPTCHA_TTL_SECONDS: positiveInt(300).pipe(z.number().max(600)),
  TEMP_CREDENTIAL_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  OTP_TTL_SECONDS: positiveInt(300).pipe(z.number().max(300)),
  APP_SIM_BINDING_NUMBER: z.union([z.literal(""), z.string().regex(/^\+?\d{10,15}$/)]).default(""),
  APP_SMS_INBOUND_SECRET: z.union([z.literal(""), z.string().min(32)]).default(""),
  APP_MIN_VERSION_CODE: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().min(0).default(0),
  ),
  SMS_TRANSPORT: z.enum(["fake", "gateway"]).default("fake"),
  PUSH_TRANSPORT: z.enum(["fake", "fcm"]).default("fake"),
  FCM_PROJECT_ID: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().regex(/^\S+$/).optional(),
  ),
  FCM_SERVICE_ACCOUNT_FILE: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z
      .string()
      .regex(/\S/)
      .refine((path) => !path.includes("\0"))
      .optional(),
  ),
  EMAIL_TRANSPORT: z.enum(["fake", "smtp"]).default("fake"),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: positiveInt(587).pipe(z.number().max(65535)),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  TERMS_ENFORCED: z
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
  LOCATION_MAX_AGE_SECONDS: positiveInt(300),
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
  HOSTED_PROVIDERS: z.string().optional(),
  ONBOARDING_BLOCK_MOCK_LOCATION: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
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
  CREDIT_DEPOSIT_DATE_WINDOW_DAYS: z.coerce.number().int().min(0).max(36500).default(30),
  CREDIT_MIN_PAISE: positiveInt(10_000),
  CREDIT_MAX_PAISE: positiveInt(50_000_000).pipe(z.number().max(100_000_000)),
  SSE_HEARTBEAT_SECONDS: positiveInt(15).pipe(z.number().max(60)),
  SSE_MAX_PER_AGENT: positiveInt(5).pipe(z.number().max(20)),
  ...sentryConfig,
});

export const configSchema = envSchema.refine(
  (config) => config.CREDIT_MIN_PAISE <= config.CREDIT_MAX_PAISE,
  { path: ["CREDIT_MIN_PAISE"] },
);

export type Config = Omit<z.infer<typeof configSchema>, "HOSTED_PROVIDERS"> & {
  HOSTED_PROVIDERS: HostedProvidersRegistry;
};

export class ConfigurationError extends Error {
  constructor(keys: string[], reason?: string) {
    super(`Invalid configuration: ${keys.join(", ")}${reason ? ` (${reason})` : ""}`);
    this.name = "ConfigurationError";
  }
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  options?: { warn?: (message: string) => void },
): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    // Report key names only: validation inputs may contain credentials.
    throw new ConfigurationError(result.error.issues.map((issue) => issue.path.join(".")));
  }
  if (result.data.TEST_AUTH_ENABLED && result.data.DEPLOY_ENV !== "test")
    throw new ConfigurationError(["TEST_AUTH_ENABLED"]);
  let hostedProviders: HostedProvidersRegistry;
  try {
    hostedProviders = resolveHostedProviders(
      {
        DEPLOY_ENV: result.data.DEPLOY_ENV,
        HOSTED_PROVIDERS: result.data.HOSTED_PROVIDERS,
        ONBOARDING_REDIRECT_ORIGINS: env.ONBOARDING_REDIRECT_ORIGINS,
        PG_REDIRECT_ORIGINS: env.PG_REDIRECT_ORIGINS,
      },
      options?.warn,
    ).providers;
  } catch (error) {
    const key = error instanceof Error ? error.message : "HOSTED_PROVIDERS";
    throw new ConfigurationError([key]);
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
  if (
    (result.data.DEPLOY_ENV === "production" ||
      (result.data.NODE_ENV === "production" && !result.data.TEST_AUTH_ENABLED)) &&
    result.data.EMAIL_TRANSPORT !== "smtp"
  )
    throw new ConfigurationError(["EMAIL_TRANSPORT"], "SMTP required in production");
  if (result.data.EMAIL_TRANSPORT === "smtp") {
    const missingSmtp = (["SMTP_HOST", "EMAIL_FROM"] as const).filter((key) => !result.data[key]);
    if (missingSmtp.length) throw new ConfigurationError(missingSmtp, "required for SMTP");
  }
  if (Boolean(result.data.SMTP_USER) !== Boolean(result.data.SMTP_PASSWORD))
    throw new ConfigurationError(["SMTP_USER", "SMTP_PASSWORD"], "configure both or neither");
  if (result.data.PUSH_TRANSPORT === "fcm") {
    const missingFcm = (["FCM_PROJECT_ID", "FCM_SERVICE_ACCOUNT_FILE"] as const).filter(
      (key) => !result.data[key],
    );
    if (missingFcm.length) throw new ConfigurationError(missingFcm, "required for FCM");
    let rawJson: string;
    try {
      rawJson = readFileSync(result.data.FCM_SERVICE_ACCOUNT_FILE!, "utf8");
    } catch {
      throw new ConfigurationError(
        ["FCM_SERVICE_ACCOUNT_FILE"],
        "service account file is not readable",
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new ConfigurationError(["FCM_SERVICE_ACCOUNT_FILE"], "invalid service account JSON");
    }
    const sa = parsed as Record<string, unknown> | null;
    if (
      !sa ||
      typeof sa !== "object" ||
      typeof sa.client_email !== "string" ||
      !sa.client_email.trim() ||
      typeof sa.private_key !== "string" ||
      !sa.private_key.trim()
    ) {
      throw new ConfigurationError(
        ["FCM_SERVICE_ACCOUNT_FILE"],
        "service account JSON must include client_email and private_key",
      );
    }
  }
  if (result.data.DEPLOY_ENV === "production") {
    if (result.data.NODE_ENV !== "production")
      throw new ConfigurationError(["NODE_ENV"], "must be production in production");
    if (URL.parse(result.data.PORTAL_ORIGIN)?.protocol !== "https:")
      throw new ConfigurationError(["PORTAL_ORIGIN"], "HTTPS required in production");
    if (result.data.SMS_TRANSPORT === "fake")
      throw new ConfigurationError(
        ["SMS_TRANSPORT"],
        "non-fake SMS_TRANSPORT required in production",
      );
    if (result.data.PUSH_TRANSPORT === "fake")
      throw new ConfigurationError(
        ["PUSH_TRANSPORT"],
        "non-fake PUSH_TRANSPORT required in production",
      );
    if (result.data.INTEGRITY_MODE === "simulated" || result.data.INTEGRITY_MODE === "off")
      throw new ConfigurationError(
        ["INTEGRITY_MODE"],
        "google INTEGRITY_MODE required in production",
      );
    if (!result.data.SESSION_COOKIE_SECURE)
      throw new ConfigurationError(["SESSION_COOKIE_SECURE"], "must be true in production");
    if (URL.parse(result.data.CORE_BASE_URL)?.protocol !== "https:")
      throw new ConfigurationError(["CORE_BASE_URL"], "HTTPS required in production");
    const tlsFiles = ["CORE_TLS_CA_FILE", "CORE_TLS_CERT_FILE", "CORE_TLS_KEY_FILE"] as const;
    const missingTlsFiles = tlsFiles.filter((key) => !result.data[key]);
    if (missingTlsFiles.length)
      throw new ConfigurationError(missingTlsFiles, "mTLS files required in production");
  }
  let integritySimKey = result.data.INTEGRITY_SIM_KEY;
  if (result.data.INTEGRITY_MODE === "simulated" && !integritySimKey) {
    if (result.data.DEPLOY_ENV === "local" || result.data.NODE_ENV === "test") {
      integritySimKey = "dev-integrity-sim-key-change-me";
    } else {
      throw new ConfigurationError(
        ["INTEGRITY_SIM_KEY"],
        "INTEGRITY_SIM_KEY required when INTEGRITY_MODE=simulated outside local/test",
      );
    }
  }
  return { ...result.data, INTEGRITY_SIM_KEY: integritySimKey, HOSTED_PROVIDERS: hostedProviders };
}
