import { createContext, useContext } from "react";
import { Link } from "react-router-dom";
import { Button, EmptyState, ServiceIcon, ServicePaymentHeader, Stack } from "@rd/ui";
import { usePlatformMessages } from "./i18n";
import { serviceLabels } from "./service-catalogue";
import type { ServiceIconName } from "./index";

/** Services that stay visible without an entitlement, with a Register button. */
export function isRegistrableService(code: string) {
  return code === "bc" || code === "aeps";
}

/**
 * How a service is offered for new business. The server is the judge; this only explains.
 * A catalogue code that has no home tile is switched off for everyone.
 */
export function serviceAccess(
  service: { code: string; entitlement?: string },
  entitlements: readonly { serviceCode: string; enabled: boolean }[],
  tiles: readonly { code: string; available: boolean }[] = [],
): "on" | "register" | "off" {
  const { entitlement } = service;
  if (!entitlement) return "on";
  const tile = tiles.find(({ code }) => code === entitlement);
  if (!tile && tiles.length && Object.hasOwn(serviceLabels, entitlement)) return "off";
  const entitled = entitlements.some(
    ({ serviceCode, enabled }) => enabled && serviceCode === entitlement,
  );
  if (entitled && tile?.available !== false) return "on";
  return isRegistrableService(service.code) ? "register" : "off";
}

// Views the server still serves for a switched-off service: earlier payments and their follow-up.
const earlierPaymentViews: Record<string, string> = {
  "/pg": "tab=today",
  "/cms": "tab=today",
  "/insurance": "tab=today",
  "/upi": "tab=history",
  "/bbps": "tab=complaints",
  "/network": "view=history",
  "/devices": "view=history",
};

export function earlierPaymentsPath(path: string) {
  return Object.hasOwn(earlierPaymentViews, path)
    ? `${path}?${earlierPaymentViews[path]}`
    : undefined;
}

export function isEarlierPaymentsView(pathname: string, search: URLSearchParams) {
  // The card gateway returns here to show the outcome of a payment already made.
  if (pathname === "/pg/return") return true;
  if (pathname === "/pg" && search.get("tab") === "reports") return true;
  const view = Object.hasOwn(earlierPaymentViews, pathname) && earlierPaymentViews[pathname];
  if (!view) return false;
  const [key, value] = view.split("=") as [string, string];
  return search.get(key) === value;
}

const ServiceOffContext = createContext(false);
/** The shell sets this when it lets an earlier-payments view of a switched-off service through. */
export const ServiceOffProvider = ServiceOffContext.Provider;
export const useServiceOff = () => useContext(ServiceOffContext);

export function ServiceUnavailable({
  name,
  icon,
  historyPath,
  reportsPath,
}: {
  name: string;
  icon: ServiceIconName;
  historyPath?: string;
  reportsPath?: string;
}) {
  const msg = usePlatformMessages();
  return (
    <Stack spacing={2} data-testid="service-unavailable">
      <ServicePaymentHeader
        testId="service-unavailable-header"
        icon={<ServiceIcon name={icon} />}
        title={name}
        description=""
        navigation={null}
      />
      <EmptyState
        testId="service-unavailable-message"
        title={msg.serviceUnavailable}
        action={
          <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1}>
            <Button testId="service-unavailable-support" component={Link} to="/support">
              {msg.contactSupport}
            </Button>
            {historyPath ? (
              <Button testId="service-unavailable-history" component={Link} to={historyPath}>
                {msg.viewEarlierPayments}
              </Button>
            ) : (
              reportsPath && (
                <Button testId="service-unavailable-reports" component={Link} to={reportsPath}>
                  {msg.viewReports}
                </Button>
              )
            )}
          </Stack>
        }
      />
    </Stack>
  );
}

/** Shown on DMT and AePS until the agent registers. */
export function ServiceRegister({ testId }: { testId: string }) {
  const msg = usePlatformMessages();
  return (
    <EmptyState
      testId={testId}
      title={msg.serviceRegisterMessage}
      action={
        <Button
          testId={`${testId}-register`}
          variant="contained"
          component={Link}
          to="/registration"
        >
          {msg.serviceRegister}
        </Button>
      }
    />
  );
}
