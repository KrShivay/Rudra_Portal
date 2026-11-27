import type { PropsWithChildren } from "react";
import { useSession } from "@rd/platform";
import { Alert, PageHeader } from "@rd/ui";

export function BbpsAccess({ children }: PropsWithChildren) {
  const session = useSession();
  if (session.status === "loading") return <p role="status">Loading bill payments…</p>;
  if (
    session.status !== "active" ||
    !session.agent.entitlements.some(
      ({ serviceCode, enabled }) => enabled && serviceCode === "bbps",
    )
  )
    return (
      <>
        <PageHeader
          title="Bill payments"
          description="Pay electricity, water, gas and broadband bills."
        />
        <Alert severity="info">Bill payments are unavailable for this account.</Alert>
      </>
    );
  return <>{children}</>;
}
