import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

// Server redirects may open only the Registration screen (CORE-6f owner rule); anything else is ignored.
const registrationTarget = /^\/registration(?:\/[a-z][a-z0-9_-]{0,63})?$/;

export function isAllowedRegistrationTarget(target: unknown): target is string {
  return typeof target === "string" && registrationTarget.test(target);
}

/** Opens a server-sent registration target once per target. */
export function useRegistrationRedirect(redirect?: { target: string } | null): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const handled = useRef<string | null>(null);
  const target = redirect?.target;
  useEffect(() => {
    if (!isAllowedRegistrationTarget(target)) return;
    if (pathname === target || handled.current === target) return;
    handled.current = target;
    navigate(target, { replace: true });
  }, [navigate, pathname, target]);
}
