import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useGetBbpsConsentQuery } from "@rd/api-client";
import { TodayHistory } from "@rd/history";
import {
  Alert,
  Box,
  Button,
  EmptyState,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Stack,
  Typography,
} from "@rd/ui";
import { BbpsAccess } from "./BbpsAccess";
import { ComplaintsPanel, RaiseComplaintDialog } from "./Complaints";
import { ConsentDialog } from "./ConsentDialog";
import { PaymentForm } from "./PaymentForm";

function BillPayments() {
  const [params, setParams] = useSearchParams();
  const rawTab = params.get("tab");
  const tab = rawTab === "today" ? "today" : rawTab === "complaints" ? "complaints" : "pay";
  const consent = useGetBbpsConsentQuery();
  const [complaintTxnId, setComplaintTxnId] = useState<string>();
  const consented = consent.currentData?.status === "accepted";
  const consentPending = consent.currentData?.status === "pending";

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }} data-testid="bbps-page">
      <ServicePaymentHeader
        testId="bbps-header"
        icon={<ServiceIcon name="receipt" />}
        title="Bill payments"
        description="Pay electricity, water, gas and broadband bills."
        navigation={
          <SegmentedTabs
            revealOptions
            testId="bbps-tabs"
            label="Bill payments"
            value={tab}
            onChange={(nextTab) => {
              const next = new URLSearchParams(params);
              if (nextTab === "pay") next.delete("tab");
              else next.set("tab", nextTab);
              setParams(next);
            }}
            tabs={[
              { value: "pay", label: "Pay bill", id: "bbps-pay", panelId: "bbps-pay-panel" },
              { value: "today", label: "Today", id: "bbps-today", panelId: "bbps-today-panel" },
              {
                value: "complaints",
                label: "Complaints",
                id: "bbps-complaints",
                panelId: "bbps-complaints-panel",
              },
            ]}
          />
        }
      />
      {consent.isError ? (
        <EmptyState
          testId="bbps-consent-status-error"
          title="BBPS unavailable"
          description="Could not verify BBPS consent status."
          actionLabel="Retry"
          onAction={() => void consent.refetch()}
        />
      ) : (
        <>
          {consentPending && consent.currentData && (
            <ConsentDialog
              open
              message={consent.currentData.message}
              onAccepted={() => void consent.refetch()}
            />
          )}
          <Box
            hidden={tab !== "pay"}
            id="bbps-pay-panel"
            data-testid="bbps-pay-panel"
            role="tabpanel"
            aria-labelledby="bbps-pay"
          >
            {consent.isLoading && !consent.currentData ? (
              <Typography role="status" data-testid="bbps-consent-loading">
                Checking BBPS consent…
              </Typography>
            ) : !consented ? (
              <Alert severity="info" data-testid="bbps-consent-required">
                Accept BBPS terms to make bill payments.
              </Alert>
            ) : (
              <PaymentForm active={tab === "pay" && consented} />
            )}
          </Box>
          <Box
            hidden={tab !== "today"}
            id="bbps-today-panel"
            data-testid="bbps-today-panel"
            role="tabpanel"
            aria-labelledby="bbps-today"
          >
            {tab === "today" && (
              <TodayHistory
                service="bbps"
                testId="bbps-today"
                renderActions={({ id, account }) => (
                  <>
                    {account && (
                      <Typography
                        variant="caption"
                        data-testid={`bbps-today-account-${id}`}
                        sx={{
                          display: { sm: "none" },
                          order: -1,
                          width: "100%",
                          overflowWrap: "anywhere",
                        }}
                      >
                        Account/consumer no. {account}
                      </Typography>
                    )}
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => setComplaintTxnId(id)}
                      testId={`bbps-raise-complaint-${id}`}
                    >
                      Raise complaint
                    </Button>
                  </>
                )}
              />
            )}
          </Box>
          <Box
            hidden={tab !== "complaints"}
            id="bbps-complaints-panel"
            data-testid="bbps-complaints-panel"
            role="tabpanel"
            aria-labelledby="bbps-complaints"
          >
            {tab === "complaints" && <ComplaintsPanel />}
          </Box>
        </>
      )}
      {complaintTxnId && (
        <RaiseComplaintDialog
          transactionId={complaintTxnId}
          onClose={() => setComplaintTxnId(undefined)}
          onRaised={() => {
            const next = new URLSearchParams(params);
            next.set("tab", "complaints");
            setParams(next);
          }}
        />
      )}
    </Stack>
  );
}

export function Component() {
  return (
    <BbpsAccess>
      <BillPayments />
    </BbpsAccess>
  );
}
