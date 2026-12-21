import { useEffect, useRef, useState } from "react";
import { ApiOutcomeDialog, type OutcomeSupport } from "@rd/ui";
import pkg from "../package.json";
import { subscribeOutcomes, type OutcomeEvent } from "./outcome";

type QueuedOutcome = OutcomeEvent & {
  id: number;
  occurredAt: number;
  identityId?: string;
};

export default function OutcomeHost({
  staffId,
  releaseId,
}: {
  staffId?: string;
  releaseId?: string;
}) {
  const build = releaseId ?? (process.env.NODE_ENV === "development" ? "local" : "unavailable");
  const nextId = useRef(0);
  const [queue, setQueue] = useState<QueuedOutcome[]>([]);

  useEffect(
    () =>
      subscribeOutcomes((event) => {
        setQueue((current) => [
          ...current.slice(0, 1),
          {
            ...event,
            id: ++nextId.current,
            occurredAt: Date.now(),
            identityId: staffId,
          },
        ]);
      }),
    [staffId],
  );

  const active = queue[0];
  if (!active) return null;

  const support: OutcomeSupport = {
    occurredAt: active.occurredAt,
    version: pkg.version,
    build,
    requestId: active.requestId,
    identity:
      active.identityId && active.identityId === staffId
        ? { label: "Staff", agentCode: active.identityId }
        : undefined,
  };

  return (
    <ApiOutcomeDialog
      key={active.id}
      open
      testId="kyc-outcome"
      severity={active.severity}
      title={active.title}
      message={active.message}
      support={support}
      retryAt={active.retryAt}
      onClose={() => setQueue((current) => current.slice(1))}
    />
  );
}
