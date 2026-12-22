export const sdkConfigPath = "/sdk-config";

export function canViewSdkConfig(role: string | false | undefined) {
  return role === "admin" || role === "manager" || role === "kyc_manager";
}
