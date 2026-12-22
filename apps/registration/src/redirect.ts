import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export const REGISTRATION_OPTION_RE = /^[a-z][a-z0-9_-]{0,63}$/;
export const REGISTRATION_TARGET_RE = /^\/registration(?:\/[a-z][a-z0-9_-]{0,63})?$/;

export type RegistrationRedirect = {
  target: string;
  reason: string;
};

/**
 * Validates that a server-supplied redirect target is an exact, case-sensitive
 * in-app registration route (`/registration` or `/registration/<option>`).
 */
export function isAllowedRegistrationTarget(target: unknown): target is string {
  return typeof target === "string" && REGISTRATION_TARGET_RE.test(target);
}

/** Validates a single registration option slug. */
export function isAllowedRegistrationOption(option: unknown): option is string {
  return typeof option === "string" && REGISTRATION_OPTION_RE.test(option);
}

/**
 * Navigates to a server-controlled registration redirect target when it passes
 * the allowlist and has not already been handled in this mount.
 */
export function useRegistrationRedirect(redirect?: RegistrationRedirect | null): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    const target = redirect?.target;
    if (!target || !isAllowedRegistrationTarget(target)) return;
    if (pathname === target || handled.current === target) return;
    handled.current = target;
    navigate(target, { replace: true });
  }, [navigate, pathname, redirect?.target]);
}
