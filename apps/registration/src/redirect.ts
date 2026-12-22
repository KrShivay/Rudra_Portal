const REGISTRATION_OPTION_RE = /^[a-z][a-z0-9_-]{0,63}$/;

// The target allowlist and redirect hook are shared with the shell.
export { isAllowedRegistrationTarget, useRegistrationRedirect } from "@rd/platform";

/** Validates a single registration option slug. */
export function isAllowedRegistrationOption(option: unknown): option is string {
  return typeof option === "string" && REGISTRATION_OPTION_RE.test(option);
}
