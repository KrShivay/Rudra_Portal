import type { PropsWithChildren } from "react";
import { useSession } from "@rd/platform";
import { Alert, PageHeader } from "@rd/ui";

export function BbpsAccess({ children }: PropsWithChildren) {
  const session = useSession();
  if (session.status === "loading")
    return (
      <p role="status" data-testid="bbps-loading">
        Loading bill payments…
      </p>
    );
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
          testId="bbps-unavailable-header"
        />
        <Alert severity="info" data-testid="bbps-unavailable">
          Bill payments are unavailable for this account.
        </Alert>
      </>
    );
  return <>{children}</>;
}
