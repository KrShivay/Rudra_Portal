import { lazy, Suspense, useEffect, useId, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Chip } from "@mui/material";
import {
  Button,
  EmptyState,
  ServiceIcon,
  ServicePaymentHeader,
  SegmentedTabs,
  Stack,
  Typography,
} from "@rd/ui";
import { useGetAepsAuthenticationQuery } from "@rd/api-client";
import { AepsAccess } from "./AepsAccess";
import { AgentAuthentication } from "./AgentAuthentication";
import { AepsTransactionForm } from "./AepsTransactionForm";
import { kindLabel, kinds } from "./aeps";
import type { AepsKind } from "./api";

const TodayHistory = lazy(() =>
  import("@rd/history").then(({ TodayHistory }) => ({ default: TodayHistory })),
);
const InvoiceDialog = lazy(() =>
  import("@rd/history").then(({ InvoiceDialog }) => ({ default: InvoiceDialog })),
);
const tabs = [...kinds, "today"] as const;

function Aeps() {
  const query = useGetAepsAuthenticationQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((value) => value === params.get("tab")) ?? "withdrawal";
  const transactionId = tab === "today" ? params.get("transactionId") : null;
  const id = useId();
  const [required, setRequired] = useState(false);
  const [expired, setExpired] = useState<string>();
  const [busy, setBusy] = useState(false);
  const status = query.currentData;
  const validUntil = status?.validUntil;
  const authenticated =
    !required &&
    status?.authenticated &&
    validUntil &&
    validUntil !== expired &&
    Date.parse(validUntil) > Date.now();

  useEffect(() => {
    if (!validUntil || !authenticated) return;
    const timer = setTimeout(() => setExpired(validUntil), Date.parse(validUntil) - Date.now());
    return () => clearTimeout(timer);
  }, [authenticated, validUntil]);

  function selectTab(value: AepsKind | "today") {
    const next = new URLSearchParams(params);
    next.delete("transactionId");
    if (value === "withdrawal") next.delete("tab");
    else next.set("tab", value);
    setParams(next);
  }

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <ServicePaymentHeader
        wrapNavigation
        icon={<ServiceIcon name="fingerprint" />}
        title="AePS"
        description="Offer Aadhaar-enabled banking services."
        navigation={
          authenticated && (
            <Stack
              spacing={1}
              sx={{
                minWidth: 0,
                maxWidth: "100%",
                "& .MuiTabs-flexContainer": { flexWrap: "wrap" },
                "& .MuiTab-root": { whiteSpace: "normal", overflow: "visible" },
              }}
            >
              <Chip
                label="Authenticated until 11:59 pm IST"
                color="success"
                variant="outlined"
                size="small"
                sx={{ alignSelf: "flex-start" }}
              />
              <SegmentedTabs
                revealOptions
                label="AePS services"
                value={tab}
                onChange={selectTab}
                tabs={tabs.map((value) => ({
                  value,
                  label: value === "today" ? "Today" : kindLabel[value],
                  id: id + value,
                  panelId: id + "-panel",
                  disabled: busy && value !== tab,
                }))}
              />
            </Stack>
          )
        }
      />
      {transactionId && (
        <Suspense fallback={<Typography role="status">Loading transaction…</Typography>}>
          <InvoiceDialog
            service="aeps"
            id={transactionId}
            onClose={() => setParams({ tab: "today" }, { replace: true })}
          />
        </Suspense>
      )}
      {query.isLoading ? (
        <Typography role="status">Checking AePS authentication…</Typography>
      ) : query.isError && !required && !status ? (
        <Stack alignItems="center">
          <EmptyState title="AePS authentication unavailable" />
          <Button size="small" variant="outlined" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </Stack>
      ) : authenticated ? (
        <Stack id={id + "-panel"} role="tabpanel" aria-labelledby={id + tab} sx={{ minWidth: 0 }}>
          {tab === "today" ? (
            <Suspense fallback={<Typography role="status">Loading history…</Typography>}>
              <TodayHistory service="aeps" />
            </Suspense>
          ) : (
            <AepsTransactionForm
              key={tab}
              kind={tab}
              validUntil={validUntil}
              onBusyChange={setBusy}
              onAuthenticationRequired={() => setRequired(true)}
            />
          )}
        </Stack>
      ) : (
        <AgentAuthentication
          onAuthenticated={() => {
            setExpired(undefined);
            setRequired(false);
          }}
        />
      )}
    </Stack>
  );
}

export function Component() {
  return (
    <AepsAccess>
      <Aeps />
    </AepsAccess>
  );
}
