export const languagesPath = "/languages";

export function canViewLanguages(role: string | false | undefined) {
  return role === "admin" || role === "manager" || role === "kyc_manager";
}
