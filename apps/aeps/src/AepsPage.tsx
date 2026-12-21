import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Chip } from "@mui/material";
import {
  Button,
  EmptyState,
  formatDateTime,
  ServiceIcon,
  ServicePaymentHeader,
  SegmentedTabs,
  Stack,
  Typography,
} from "@rd/ui";
import { useLanguage } from "@rd/platform";
import { useGetAepsAuthenticationQuery } from "@rd/api-client";
import { AepsAccess } from "./AepsAccess";
import { AgentAuthenticationDialog } from "./AgentAuthentication";
import { AepsTransactionForm } from "./AepsTransactionForm";
import { kindLabel, kinds } from "./aeps";
import { aepsMessages } from "./messages";
import type { AepsKind } from "./api";

const TodayHistory = lazy(() =>
  import("@rd/history").then(({ TodayHistory }) => ({ default: TodayHistory })),
);
const InvoiceDialog = lazy(() =>
  import("@rd/history").then(({ InvoiceDialog }) => ({ default: InvoiceDialog })),
);
const tabs = [...kinds, "today"] as const;

function Aeps() {
  const { language } = useLanguage();
  const msg = aepsMessages[language];
  const query = useGetAepsAuthenticationQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((value) => value === params.get("tab")) ?? "withdrawal";
  const transactionId = tab === "today" ? params.get("transactionId") : null;
  const id = useId();
  const [reauthOpen, setReauthOpen] = useState(false);
  const [expired, setExpired] = useState<string>();
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasReauthOpen = useRef(false);
  const autoOpened = useRef(false);
  const status = query.currentData;
  const validUntil = status?.validUntil;
  const authenticated = Boolean(
    status?.authenticated &&
    validUntil &&
    validUntil !== expired &&
    Date.parse(validUntil) > Date.now(),
  );

  useEffect(() => {
    if (query.isLoading || (query.isError && !status)) return;
    if (authenticated) {
      autoOpened.current = false;
      return;
    }
    if (!autoOpened.current) {
      autoOpened.current = true;
      setReauthOpen(true);
    }
  }, [authenticated, query.isError, query.isLoading, status]);

  useEffect(() => {
    if (wasReauthOpen.current && !reauthOpen && document.activeElement === document.body) {
      panelRef.current?.focus();
    }
    wasReauthOpen.current = reauthOpen;
  }, [reauthOpen]);

  useEffect(() => {
    if (!validUntil || !authenticated) return;
    const timer = setTimeout(
      () => {
        setExpired(validUntil);
        setReauthOpen(true);
      },
      Date.parse(validUntil) - Date.now(),
    );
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
    <Stack spacing={2} data-testid="aeps-screen" sx={{ minWidth: 0 }}>
      <ServicePaymentHeader
        testId="aeps-header"
        icon={<ServiceIcon name="fingerprint" />}
        title="AePS"
        description="Offer Aadhaar-enabled banking services."
        navigation={
          !(query.isLoading && !status) &&
          !(query.isError && !status) && (
            <Stack
              spacing={1}
              sx={{
                minWidth: 0,
                maxWidth: "100%",
                "& .MuiTab-root": { whiteSpace: "nowrap", overflowWrap: "normal" },
              }}
            >
              {authenticated && validUntil && (
                <Chip
                  data-testid="aeps-authenticated"
                  label={`Authenticated until ${formatDateTime(validUntil)}`}
                  color="success"
                  variant="outlined"
                  size="small"
                  sx={{ alignSelf: "flex-start" }}
                />
              )}
              <SegmentedTabs
                testId="aeps-navigation"
                revealOptions
                label="AePS services"
                value={tab}
                onChange={selectTab}
                tabs={tabs.map((value) => ({
                  value,
                  label:
                    value === "today"
                      ? "Today"
                      : value === "cash_deposit"
                        ? msg.cashDeposit
                        : kindLabel[value],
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
        <Suspense
          fallback={
            <Typography role="status" data-testid="aeps-invoice-loading">
              Loading transaction…
            </Typography>
          }
        >
          <InvoiceDialog
            service="aeps"
            id={transactionId}
            onClose={() => setParams({ tab: "today" }, { replace: true, preventScrollReset: true })}
          />
        </Suspense>
      )}
      {query.isLoading && !status ? (
        <Typography role="status" data-testid="aeps-auth-loading">
          Checking AePS authentication…
        </Typography>
      ) : query.isError && !status ? (
        <EmptyState
          testId="aeps-auth-error"
          title="AePS authentication unavailable"
          description="Could not verify your daily AePS authentication status."
          action={
            <Button
              testId="aeps-auth-retry"
              size="small"
              variant="outlined"
              onClick={() => void query.refetch()}
            >
              Retry
            </Button>
          }
        />
      ) : (
        <Stack
          ref={panelRef}
          data-testid="aeps-panel"
          tabIndex={-1}
          id={id + "-panel"}
          role="tabpanel"
          aria-labelledby={id + tab}
          sx={{ minWidth: 0, outline: "none" }}
        >
          {tab === "today" ? (
            <Suspense
              fallback={
                <Typography role="status" data-testid="aeps-history-loading">
                  {msg.historyLoading}
                </Typography>
              }
            >
              <TodayHistory
                testId="aeps-today"
                service="aeps"
                transactionHref={({ id: rowId }) =>
                  `/aeps?tab=today&transactionId=${encodeURIComponent(rowId)}`
                }
              />
            </Suspense>
          ) : (
            <AepsTransactionForm
              key={tab}
              kind={tab}
              authenticated={authenticated}
              validUntil={validUntil ?? undefined}
              onBusyChange={setBusy}
              onAuthenticationRequired={() => setReauthOpen(true)}
            />
          )}
        </Stack>
      )}
      <AgentAuthenticationDialog
        open={reauthOpen}
        onAuthenticated={() => {
          setExpired(undefined);
          setReauthOpen(false);
        }}
        onCancel={() => setReauthOpen(false)}
      />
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
