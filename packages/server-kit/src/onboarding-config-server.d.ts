/** @param {OnboardingConfig} config */
export function onboardingConfigChecksum(config: OnboardingConfig): string;
/** @param {string} deployEnv */
export function onboardingConfigChannel(deployEnv: string): string;
/** @typedef {import("./onboarding-config.js").OnboardingConfig} OnboardingConfig */
export const SEED_ONBOARDING_CONFIG_VERSION: 1;
/** @type {OnboardingConfig} */
export const defaultOnboardingConfig: OnboardingConfig;
export const defaultOnboardingConfigChecksum: string;
export const ONBOARDING_CONFIG_WRITE_LOCK: "onboarding_configs";
export type OnboardingConfig = import("./onboarding-config.js").OnboardingConfig;
