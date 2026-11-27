import { useState } from "react";
import { DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "@rd/api-client";
import { TodayHistory } from "@rd/history";
import {
  Box,
  Button,
  Dialog,
  EmptyState,
  formatIst,
  KeyValueList,
  Paper,
  Typography,
  ServiceIcon,
  ServicePaymentHeader,
  SegmentedTabs,
  Skeleton,
  Stack,
} from "@rd/ui";
import { RequestForm } from "./RequestForm";
import { requestStatus, supportHref } from "./credit";

function CreditToday() {
  const [selectedId, setSelectedId] = useState<string>();
  const [cancel, { isLoading }] = api.endpoints.cancelCreditRequest.useMutation();

  async function confirmCancellation() {
    if (!selectedId || isLoading) return;
    const result = await cancel({ id: selectedId });
    if ("data" in result) setSelectedId(undefined);
  }

  return (
    <>
      <TodayHistory
        service="credit"
        renderActions={(row) =>
          row.state === "pending" && (
            <Button size="small" color="error" onClick={() => setSelectedId(row.id)}>
              Cancel
            </Button>
          )
        }
      />
      <Dialog
        open={selectedId !== undefined}
        onClose={() => !isLoading && setSelectedId(undefined)}
        aria-labelledby="credit-cancel-title"
      >
        <DialogTitle id="credit-cancel-title">Cancel this request?</DialogTitle>
        <DialogContent>
          Your deposit request will be withdrawn if it is still pending.
        </DialogContent>
        <DialogActions>
          <Button autoFocus disabled={isLoading} onClick={() => setSelectedId(undefined)}>
            Keep request
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={isLoading}
            onClick={() => void confirmCancellation()}
          >
            Confirm cancellation
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function Component() {
  const [params, setParams] = useSearchParams();
  const today = params.get("tab") === "today";
  const requestId = today ? params.get("requestId") : null;
  const request = api.endpoints.getCreditRequest.useQuery(
    { id: requestId ?? "" },
    { skip: !requestId, refetchOnMountOrArgChange: true },
  );
  const accounts = api.endpoints.getCreditAccounts.useQuery(undefined, { skip: today });

  function selectTab(next: "request" | "today") {
    const search = new URLSearchParams(params);
    search.delete("requestId");
    if (next === "today") search.set("tab", "today");
    else search.delete("tab");
    setParams(search);
  }

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <ServicePaymentHeader
        wrapNavigation
        icon={<ServiceIcon name="wallet" />}
        title="Load wallet"
        description="Tell us about your deposit and we'll credit your wallet after checking it."
        navigation={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            gap={1}
            alignItems={{ xs: "flex-start", sm: "center" }}
          >
            <Button component={Link} to="/credit/deposit-banks" variant="outlined">
              Where to deposit
            </Button>
            <SegmentedTabs
              revealOptions
              label="Load wallet"
              value={today ? "today" : "request"}
              onChange={selectTab}
              tabs={[
                {
                  value: "request",
                  label: "New request",
                  id: "credit-request-tab",
                  panelId: "credit-request-panel",
                },
                {
                  value: "today",
                  label: "Today",
                  id: "credit-today-tab",
                  panelId: "credit-today-panel",
                },
              ]}
            />
          </Stack>
        }
      />
      <Box
        id="credit-request-panel"
        role="tabpanel"
        aria-labelledby="credit-request-tab"
        hidden={today}
      >
        {accounts.data?.accounts.length ? (
          <RequestForm
            {...accounts.data}
            visible={!today}
            onViewRequests={(id) => setParams({ tab: "today", requestId: id })}
          />
        ) : (
          !today &&
          (accounts.isError ? (
            <Stack alignItems="center">
              <EmptyState title="Company accounts unavailable" />
              <Button size="small" variant="outlined" onClick={() => void accounts.refetch()}>
                Retry
              </Button>
            </Stack>
          ) : accounts.data ? (
            <EmptyState title="No company accounts available">
              Check back later to load your wallet.
            </EmptyState>
          ) : (
            <Box role="status" aria-label="Loading company accounts">
              <Skeleton sx={{ height: 240 }} />
            </Box>
          ))
        )}
      </Box>
      <Box
        id="credit-today-panel"
        role="tabpanel"
        aria-labelledby="credit-today-tab"
        hidden={!today}
      >
        {today && (
          <>
            {requestId && (
              <Paper sx={{ p: 2, mb: 2 }}>
                {request.currentData ? (
                  <Stack spacing={1}>
                    <Typography variant="h6">
                      Request status: {requestStatus(request.currentData).label}
                    </Typography>
                    <KeyValueList
                      rows={[
                        { label: "Request ID", value: request.currentData.id },
                        {
                          label: "UTR / reference",
                          value: request.currentData.utrLast4
                            ? `•••• ${request.currentData.utrLast4}`
                            : "Not provided",
                        },
                        { label: "Last update", value: formatIst(request.currentData.updatedAt) },
                      ]}
                    />
                    {supportHref(request.currentData.id) && (
                      <Button component={Link} to={supportHref(request.currentData.id)!}>
                        Get help with this request
                      </Button>
                    )}
                    {request.currentData.state === "failed" && (
                      <Typography>
                        {requestStatus(request.currentData).reason} Check the deposit details and
                        contact support before submitting another request.
                      </Typography>
                    )}
                  </Stack>
                ) : request.isError ? (
                  <Typography>Could not load this request. Try again.</Typography>
                ) : (
                  <Typography role="status">Loading request…</Typography>
                )}
              </Paper>
            )}
            <CreditToday />
          </>
        )}
      </Box>
    </Stack>
  );
}
