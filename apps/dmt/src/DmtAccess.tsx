import type { PropsWithChildren } from "react";
import { ServiceRegister, useSession } from "@rd/platform";
import { PageHeader } from "@rd/ui";

export function DmtAccess({ children }: PropsWithChildren) {
  const session = useSession();
  if (session.status === "loading")
    return (
      <p role="status" data-testid="dmt-access-loading">
        Loading money transfer…
      </p>
    );
  if (
    session.status !== "active" ||
    !session.agent.entitlements.some(({ serviceCode, enabled }) => enabled && serviceCode === "bc")
  )
    return (
      <>
        <PageHeader
          title="Money transfer"
          description="Send money to a bank account for your customers."
        />
        <ServiceRegister testId="dmt-access-unavailable" />
      </>
    );
  return <>{children}</>;
}
