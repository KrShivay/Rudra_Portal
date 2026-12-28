import type { PropsWithChildren } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { isEarlierPaymentsView, useServiceOff, useSession } from "@rd/platform";
import { Alert, PageHeader } from "@rd/ui";
import { ComplaintsPanel } from "./Complaints";

export function BbpsAccess({ children }: PropsWithChildren) {
  const session = useSession();
  const off = useServiceOff();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  if (session.status === "loading")
    return (
      <p role="status" data-testid="bbps-loading">
        Loading bill payments…
      </p>
    );
  if (
    off ||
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
        {isEarlierPaymentsView(pathname, params) ? (
          <ComplaintsPanel />
        ) : (
          <Alert severity="info" data-testid="bbps-unavailable">
            Bill payments are unavailable for this account.
          </Alert>
        )}
      </>
    );
  return <>{children}</>;
}
