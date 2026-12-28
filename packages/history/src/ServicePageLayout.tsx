import { useHistoryMessages } from "./i18n";
import type { ReactNode } from "react";
import { Box, Skeleton } from "@mui/material";
import { useGetWalletQuery } from "@rd/api-client";
import { ServicePaymentLayout } from "@rd/ui";
import { ServiceContextPanel, type ServiceContextPanelProps } from "./ServiceContextPanel";

export type ServicePageLayoutProps = {
  service?: ServiceContextPanelProps["service"];
  activity?: ServiceContextPanelProps["activity"];
  form: ReactNode;
  rules?: ServiceContextPanelProps["rules"];
  /** Defaults to true. When false the context panel is not rendered or fetched. */
  showContext?: boolean;
  /** Keeps the 7/5 split while the context panel is hidden (form stays at 7/12). */
  reserveContext?: boolean;
  recentLimit?: number;
  payment?: ServiceContextPanelProps["payment"];
};

/** Form on the left (7/12) and service context on the right (5/12) from 1024 px. */
export function ServicePageLayout({
  service,
  activity,
  form,
  rules,
  showContext = true,
  reserveContext = false,
  recentLimit,
  payment,
}: ServicePageLayoutProps) {
  const split = showContext || reserveContext;
  const context = showContext && (
    <Context
      service={service}
      activity={activity}
      rules={rules}
      recentLimit={recentLimit}
      payment={payment}
    />
  );
  if (payment && split)
    return <ServicePaymentLayout form={form} context={context} preserveSplit={reserveContext} />;
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          lg: split ? "minmax(0, 7fr) minmax(0, 5fr)" : "minmax(0, 1fr)",
        },
        gap: 2,
        alignItems: "start",
      }}
    >
      <Box sx={{ minWidth: 0 }}>{form}</Box>
      {context && <Box sx={{ minWidth: 0 }}>{context}</Box>}
    </Box>
  );
}

function Context({
  service,
  activity,
  rules,
  recentLimit,
  payment,
}: Pick<ServicePageLayoutProps, "service" | "activity" | "rules" | "recentLimit" | "payment">) {
  const msg = useHistoryMessages();
  const wallet = useGetWalletQuery(undefined, { skip: !payment?.preview });
  if (payment?.preview && wallet.isLoading)
    return (
      <Box role="status" aria-label={msg.loadingServiceOverview}>
        <Skeleton variant="rounded" sx={{ height: 240 }} />
      </Box>
    );
  const { available, held } = wallet.currentData ?? {};
  return (
    <ServiceContextPanel
      service={service}
      activity={activity}
      balance={available === undefined || held === undefined ? undefined : { available, held }}
      rules={rules}
      recentLimit={recentLimit}
      payment={payment}
    />
  );
}
