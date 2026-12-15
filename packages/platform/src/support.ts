import { useCallback } from "react";
import type { OutcomeSupport, SupportIdentity } from "@rd/ui";
import { version } from "../../../package.json";
import { useAppConfig } from "./index";
import { useSession } from "./session";

export function useSupportIdentity(): SupportIdentity | undefined {
  const session = useSession();
  if (session.status !== "active") return undefined;

  const mobile = session.agent.mobile;
  const lastFour = typeof mobile === "string" ? mobile.match(/\d(\d{4})$/)?.[1] : undefined;
  return {
    agentCode: session.agent.agentCode,
    ...(lastFour ? { maskedMobile: `••••${lastFour}` } : {}),
  };
}

export function useSupportBuild() {
  const { releaseId } = useAppConfig();
  return {
    version,
    build: releaseId ?? (process.env.NODE_ENV === "development" ? "local" : "unavailable"),
  };
}

export function useOutcomeSupport() {
  const identity = useSupportIdentity();
  const build = useSupportBuild();
  const agentCode = identity?.agentCode;
  const maskedMobile = identity?.maskedMobile;
  return useCallback(
    (occurredAt?: number | string | null, requestId?: string): OutcomeSupport => {
      const parsed =
        typeof occurredAt === "number" ? occurredAt : occurredAt ? Date.parse(occurredAt) : NaN;
      return {
        version: build.version,
        build: build.build,
        identity: agentCode ? { agentCode, maskedMobile } : undefined,
        occurredAt: Number.isFinite(parsed) ? parsed : Date.now(),
        ...(requestId ? { requestId } : {}),
      };
    },
    [build.version, build.build, agentCode, maskedMobile],
  );
}
