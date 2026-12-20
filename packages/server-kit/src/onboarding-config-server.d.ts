/** @param {OnboardingConfig} config */
export function onboardingConfigChecksum(config: OnboardingConfig): string;
/** Config for a field key a stored version predates: the default, optional unless Core-required. */
export function missingFieldDefault(
  key: import("./onboarding-config.js").OnboardingFieldKey,
): import("./onboarding-config.js").OnboardingFieldConfig;
/** Fills field keys and sections added after a config was saved. */
export function withDefaultFields<T>(body: T): T;
/** @param {string} deployEnv */
export function onboardingConfigChannel(deployEnv: string): string;
/** @typedef {import("./onboarding-config.js").OnboardingConfig} OnboardingConfig */
export const SEED_ONBOARDING_CONFIG_VERSION: 1;
/** @type {OnboardingConfig} */
export const defaultOnboardingConfig: OnboardingConfig;
export const defaultOnboardingConfigChecksum: string;
export const ONBOARDING_CONFIG_WRITE_LOCK: "onboarding_configs";
export type OnboardingConfig = import("./onboarding-config.js").OnboardingConfig;
