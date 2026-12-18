import type { PropsWithChildren } from "react";
import { useSession } from "@rd/platform";
import { Alert, PageHeader } from "@rd/ui";

export function RechargeAccess({ children }: PropsWithChildren) {
  const session = useSession();
  if (session.status === "loading")
    return (
      <p role="status" data-testid="recharge-loading">
        Loading recharge…
      </p>
    );
  if (
    session.status !== "active" ||
    !session.agent.entitlements.some(
      ({ serviceCode, enabled }) => enabled && serviceCode === "recharge",
    )
  )
    return (
      <>
        <PageHeader title="Recharge" testId="recharge-unavailable-header" />
        <Alert severity="info" data-testid="recharge-unavailable">
          Recharge is unavailable for this account.
        </Alert>
      </>
    );
  return <>{children}</>;
}
