export const onboardingConfigPath = "/onboarding-config";

export function canViewOnboardingConfig(role: string | false | undefined) {
  return role === "admin" || role === "manager" || role === "kyc_manager";
}
