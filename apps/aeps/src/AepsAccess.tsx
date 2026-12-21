import type { PropsWithChildren } from "react";
import { useSession } from "@rd/platform";
import { Alert, PageHeader } from "@rd/ui";

export function AepsAccess({ children }: PropsWithChildren) {
  const session = useSession();
  if (session.status === "loading")
    return (
      <p role="status" data-testid="aeps-access-loading">
        Loading AePS…
      </p>
    );
  if (
    session.status !== "active" ||
    !session.agent.entitlements.some(
      ({ serviceCode, enabled }) => enabled && serviceCode === "aeps",
    )
  )
    return (
      <>
        <PageHeader title="AePS" description="Offer Aadhaar-enabled banking services." />
        <Alert severity="info" data-testid="aeps-access-unavailable">
          AePS is unavailable for this account.
        </Alert>
      </>
    );
  return <>{children}</>;
}
