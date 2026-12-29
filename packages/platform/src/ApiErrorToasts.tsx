import { usePlatformMessages } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { getGeoFix, subscribeApiErrors } from "@rd/api-client";
import { ApiOutcomeDialog, useLanguage, type OutcomeSupport } from "@rd/ui";
import { describeApiError, isInlineApiError } from "./errors";
import { isLocationError } from "./session";
import { useSupportBuild, useSupportIdentity } from "./support";

type Outcome = {
  id: number;
  message: string;
  retryAt?: number;
  support: OutcomeSupport;
};

/** Shows non-inline API failures one at a time. */
export function ApiErrorToasts() {
  const { language } = useLanguage();
  const msg = usePlatformMessages();
  const { version, build } = useSupportBuild();
  const identity = useSupportIdentity();
  const agentCode = identity?.agentCode;
  const maskedMobile = identity?.maskedMobile;
  const mobile = identity?.mobile;
  const nextId = useRef(0);
  const [queue, setQueue] = useState<Outcome[]>([]);

  useEffect(
    () =>
      subscribeApiErrors((error, context) => {
        if (isInlineApiError(error, context)) return;
        // Without a fix the location gate is on screen and already asks for it.
        if (isLocationError(error) && !getGeoFix()) return;
        const occurredAt = Date.now();
        const { message, retryAfter, requestId } = describeApiError(error, language);
        const outcome = {
          id: ++nextId.current,
          message,
          retryAt: retryAfter === undefined ? undefined : occurredAt + retryAfter * 1000,
          support: {
            occurredAt,
            version,
            build,
            requestId,
            identity: agentCode ? { agentCode, maskedMobile, mobile } : undefined,
          },
        };
        // Keep the open dialog and the latest waiting failure.
        setQueue((current) => [...current.slice(0, 1), outcome]);
      }),
    [agentCode, maskedMobile, mobile, version, build, language],
  );

  const active = queue[0];
  if (!active) return null;
  return (
    <ApiOutcomeDialog
      key={active.id}
      open
      severity="error"
      title={msg.requestFailed}
      message={active.message}
      support={{
        ...active.support,
        identity:
          active.support.identity?.agentCode === agentCode ? active.support.identity : undefined,
      }}
      retryAt={active.retryAt}
      onClose={() => setQueue((current) => current.slice(1))}
    />
  );
}
